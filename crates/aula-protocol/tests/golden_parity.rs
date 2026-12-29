use aula_protocol::*;

fn mock_response(cmd: u8, sub: u8, subtype: u8, total: u8, idx: u8, payload: &[u8]) -> ParsedReport {
    let raw = build_report(cmd, sub, subtype, total, idx, payload).unwrap();
    parse_report_strict(&raw).unwrap()
}

#[test]
fn golden_hero68_uuid_and_firmware() {
    // Live capture: hdr=[9,130,1,0,1,0,6] payload=[17,0,0,0,0,3]
    let uuid_resp = mock_response(130, 1, 0, 1, 0, &[17, 0, 0, 0, 0, 3]);
    assert_eq!(decode_uuid(&uuid_resp).unwrap(), HERO_68_HE_UUID);
    assert_eq!(lookup_model_by_uuid(HERO_68_HE_UUID), Some("AULA HERO 68 HE"));
    assert_eq!(lookup_model_by_uuid(18_691_697_672_212), Some("AULA HERO 68 AIR"));

    // Live capture: hdr=[9,130,2,0,1,0,1] payload=[32,3]
    let fw_resp = mock_response(130, 2, 0, 1, 0, &[32, 3]);
    assert_eq!(decode_firmware(&fw_resp).unwrap(), 800);
    assert_eq!(format_firmware(800), "v8.00");
}

#[test]
fn golden_travel_poll_clamps_and_decodes_live_response() {
    let many: Vec<u16> = (1..=24).collect();
    let tx = encode_travel_poll(&many);
    assert!(verify_checksum(&tx));
    assert_eq!(tx[1], 152);
    assert_eq!(tx[2], 1);
    // Clamped to at most 9 keys (18 bytes)
    assert_eq!(tx[6], 18);

    // Live capture: [9, 152, 1, 0, 1, 0, 24, 0, 30, 0, 0, 42, 23, 0, 43, 0, 1, 40, 7, 0, 44, 0, 1, 38, 63, 0, 45, 0, 1, 42, 149]
    let resp = mock_response(
        152, 1, 0, 1, 0,
        &[
            0, 30, 0, 0, 42, 23,
            0, 43, 0, 1, 40, 7,
            0, 44, 0, 1, 38, 63,
            0, 45, 0, 1, 42, 149,
        ],
    );
    let samples = decode_travel_event(&resp).unwrap();
    assert_eq!(samples.len(), 4);
    assert_eq!(samples[0].pos, 30);
    assert_eq!(samples[0].distance, 0);
    assert!(!samples[0].pressed);
    assert_eq!(samples[1].pos, 43);
    assert_eq!(samples[1].distance, 1);
}

#[test]
fn golden_hero68_switches_and_adv_features() {
    // Live capture: data=[58, 225, 65, 9, 0, ...]
    let sw_resp = mock_response(130, 3, 0, 1, 0, &[58, 225, 65, 9]);
    let ids = decode_supported_switches(&sw_resp).unwrap();
    assert_eq!(ids, vec![1, 3, 4, 5, 8, 13, 14, 15, 16, 22, 24, 27]);
    assert_eq!(lookup_switch(8).unwrap().name_ru, "Black King Magnetic");

    // Live capture: adv_global=1, features=[0,1,2,3,4,5]
    let adv_resp = mock_response(130, 4, 0, 1, 0, &[1, 63]);
    let (global, feats) = decode_supported_adv_keys(&adv_resp).unwrap();
    assert_eq!(global, 1);
    assert_eq!(feats, vec![0, 1, 2, 3, 4, 5]);
}

#[test]
fn golden_main_and_side_lighting() {
    // Live capture main light: [17, 7, 0, 0, 0, 11, 2]
    let main_resp = mock_response(132, 1, 0, 1, 0, &[17, 7, 0, 0, 0, 11, 2]);
    let main = decode_main_light(&main_resp).unwrap();
    assert_eq!(main.mode, 17);
    assert!(main.mix_color);
    assert_eq!(main.brightness, 11);
    assert_eq!(main.speed, 2);

    let main_tx = encode_set_main_light(&main);
    assert!(verify_checksum(&main_tx));
    assert_eq!(&main_tx[1..14], &[4, 1, 0, 1, 0, 7, 17, 7, 0, 0, 0, 11, 2]);

    // Live capture side light: [1, 7, 0, 0, 0, 2, 1]
    let side_resp = mock_response(132, 6, 0, 1, 0, &[1, 7, 0, 0, 0, 2, 1]);
    let side = decode_side_light(&side_resp).unwrap();
    assert_eq!(side.mode, 1);
    assert!(side.mix_color);
    assert_eq!(side.brightness, 2);
    assert_eq!(side.speed, 1);

    let side_tx_mix = encode_set_side_light(&side);
    assert!(verify_checksum(&side_tx_mix));
    // Official Aula Hub (app.asar pHe.setEffect) always sends len=7 so brightness & speed persist in rainbow mode
    assert_eq!(&side_tx_mix[1..14], &[4, 6, 0, 1, 0, 7, 1, 7, 0, 0, 0, 2, 1]);

    let side_single = SideLightConfig {
        mode: 3,
        mix_color: false,
        color: Rgb::new(10, 200, 255),
        brightness: 4,
        speed: 0,
    };
    let side_tx_single = encode_set_side_light(&side_single);
    assert_eq!(&side_tx_single[1..14], &[4, 6, 0, 1, 0, 7, 3, 0, 10, 200, 255, 4, 0]);
}

#[test]
fn golden_polling_rate_roundtrip() {
    for rate in PollingRate::ALL {
        let wire = rate.to_wire();
        assert_eq!(PollingRate::from_wire(wire), Some(rate));
        let resp = mock_response(132, 23, 0, 1, 0, &[wire]);
        assert_eq!(decode_polling_rate(&resp).unwrap(), rate);
        let tx = encode_set_polling_rate(rate);
        assert_eq!(&tx[1..8], &[4, 23, 0, 1, 0, 1, wire]);
        assert!(verify_checksum(&tx));
    }
    // Live capture: polling_level=4 => 8000 Hz
    assert_eq!(PollingRate::from_wire(4), Some(PollingRate::Hz8000));
}

#[test]
fn golden_key_a_he_parameters() {
    // Live capture for Key A (pos=43)
    let dist_resp = mock_response(147, 0, 0, 1, 0, &[0, 43, 0, 20, 1]);
    let dist = decode_distance(&dist_resp, 1).unwrap();
    assert_eq!(dist[0], KeyDistance { pos: 43, distance: 20, is_global: true });

    let rt_resp = mock_response(153, 0, 0, 1, 0, &[0, 43, 1, 0, 20, 0, 20, 1]);
    let rt = decode_rt(&rt_resp, 1).unwrap();
    assert_eq!(rt[0], KeyRapidTrigger { pos: 43, enabled: true, rt_up: 20, rt_down: 20, is_global: true });

    let safe_resp = mock_response(150, 0, 0, 1, 0, &[0, 43, 0, 5, 0, 5, 1, 1]);
    let safe = decode_safe_area(&safe_resp, 1).unwrap();
    assert_eq!(safe[0], KeySafeArea { pos: 43, up: 5, down: 5, is_global: true, enabled: true });

    let sw_resp = mock_response(149, 0, 0, 1, 0, &[0, 43, 8]);
    let sw = decode_key_type(&sw_resp).unwrap();
    assert_eq!(sw[0], KeySwitchType { pos: 43, switch_id: 8 });
}

#[test]
fn golden_socd_and_advanced_keys_roundtrip() {
    // Live capture: hdr=[146, 0, 4, 1, 0, 6] data=[2, 0, 43, 0, 45, 1]
    let socd_resp = mock_response(146, 0, 4, 1, 0, &[2, 0, 43, 0, 45, 1]);
    assert_eq!(
        decode_adv_key(&socd_resp).unwrap(),
        Some(AdvancedKeyConfig::Socd { keys: [43, 45], mode: SocdMode::LastInput })
    );

    let cases = vec![
        AdvancedKeyConfig::Tgl { pos: 30, keycode: 0x0000001a, delay_ms: 100 },
        AdvancedKeyConfig::Mt { pos: 55, hold_keycode: 0x00020000, tap_keycode: 0x00000029, delay_ms: 200 },
        AdvancedKeyConfig::Dks {
            pos: 43,
            distance: [100, 300, 300, 100],
            actions: vec![
                DksAction { keycode: 0x00000004, sets: [8, 0, 0, 1] },
                DksAction { keycode: 0x00020000, sets: [0, 1, 0, 0] },
            ],
        },
        AdvancedKeyConfig::Socd { keys: [43, 45], mode: SocdMode::LastInput },
        AdvancedKeyConfig::Mpt {
            pos: 46,
            points: vec![
                MptPoint { keycode: 0x00000009, distance: 50 },
                MptPoint { keycode: 0x0000000a, distance: 200 },
            ],
        },
        AdvancedKeyConfig::End { pos: 70, keycode: 0x0000002c },
    ];

    for case in cases {
        let tx = encode_set_adv_key(0, &case);
        assert!(verify_checksum(&tx));
        let parsed_tx = parse_report_strict(&tx).unwrap();
        let rx = mock_response(146, 0, parsed_tx.subtype, 1, 0, &parsed_tx.data);
        let decoded = decode_adv_key(&rx).unwrap().unwrap();
        assert_eq!(decoded, case);
    }
}

#[test]
fn layout_has_exactly_68_unique_keys() {
    assert_eq!(ARM32_HID_68_LAYOUT.len(), 68);
    let mut positions = all_positions();
    positions.sort();
    positions.dedup();
    assert_eq!(positions.len(), 68);
}

#[test]
fn macros_and_dynamic_rgb_encode_cleanly() {
    let macros = vec![MacroDef {
        name: "Test".into(),
        steps: vec![
            MacroStep { name: "KeyA".into(), is_up: false, duration_ms: 25 },
            MacroStep { name: "KeyA".into(), is_up: true, duration_ms: 50 },
        ],
    }];
    let pkts = encode_macros(&macros);
    assert_eq!(pkts.len(), 1);
    assert!(verify_checksum(&pkts[0]));
    assert_eq!(pkts[0][1], 5);

    let frames: Vec<(u8, Rgb)> = (0..30).map(|i| (i, Rgb::new(255, 0, 128))).collect();
    let dyn_pkts = encode_dynamic_keys_rgb(&frames);
    assert_eq!(dyn_pkts.len(), 1);
    assert_eq!(dyn_pkts[0][1], 8);
    assert_eq!(dyn_pkts[0][2], 1);
    assert!(verify_checksum(&dyn_pkts[0]));
}
