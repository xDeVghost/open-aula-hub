use std::collections::BTreeMap;

use crate::keycodes::lookup_macro_scancode;
use crate::packet::{
    build_report, build_report_from_prefix, decode_bitmask, ParsedReport, ProtocolError,
    MAX_DATA_LEN, REPORT_LEN,
};
use crate::types::*;

// ---------------- Device Info & Capabilities ----------------

pub fn encode_get_uuid() -> [u8; REPORT_LEN] {
    build_report_from_prefix(&[130, 1, 0, 1, 0, 6]).unwrap()
}

pub fn decode_uuid(r: &ParsedReport) -> Result<u64, ProtocolError> {
    if r.cmd != 130 {
        return Err(ProtocolError::UnexpectedCommand { expected: 130, actual: r.cmd });
    }
    let mut val = 0u64;
    for &b in &r.data[0..6] {
        val = (val << 8) | (b as u64);
    }
    Ok(val)
}

pub fn encode_get_firmware() -> [u8; REPORT_LEN] {
    build_report_from_prefix(&[130, 2, 0, 1, 0, 1, 0]).unwrap()
}

pub fn decode_firmware(r: &ParsedReport) -> Result<u16, ProtocolError> {
    if r.cmd != 130 {
        return Err(ProtocolError::UnexpectedCommand { expected: 130, actual: r.cmd });
    }
    Ok((r.data[1] as u16) * 256 + (r.data[0] as u16))
}

pub fn encode_get_supported_switches() -> [u8; REPORT_LEN] {
    build_report_from_prefix(&[130, 3, 0, 1, 0, 0, 0]).unwrap()
}

pub fn decode_supported_switches(r: &ParsedReport) -> Result<Vec<u8>, ProtocolError> {
    if r.cmd != 130 {
        return Err(ProtocolError::UnexpectedCommand { expected: 130, actual: r.cmd });
    }
    Ok(decode_bitmask(&r.data[0..26]))
}

pub fn encode_get_supported_adv_keys() -> [u8; REPORT_LEN] {
    build_report_from_prefix(&[130, 4, 0, 1, 0, 0, 0]).unwrap()
}

pub fn decode_supported_adv_keys(r: &ParsedReport) -> Result<(u8, Vec<u8>), ProtocolError> {
    if r.cmd != 130 {
        return Err(ProtocolError::UnexpectedCommand { expected: 130, actual: r.cmd });
    }
    Ok((r.data[0], decode_bitmask(&r.data[1..26])))
}

pub fn encode_get_precision_rt() -> [u8; REPORT_LEN] {
    build_report_from_prefix(&[130, 6, 0, 1, 0, 0, 0]).unwrap()
}

pub fn encode_get_precision_distance() -> [u8; REPORT_LEN] {
    build_report_from_prefix(&[130, 8, 0, 1, 0, 0, 0]).unwrap()
}

pub fn decode_precision(r: &ParsedReport) -> Result<u16, ProtocolError> {
    if r.cmd != 130 {
        return Err(ProtocolError::UnexpectedCommand { expected: 130, actual: r.cmd });
    }
    Ok(r.data[0] as u16)
}

pub fn encode_get_rhythm_cap() -> [u8; REPORT_LEN] {
    build_report_from_prefix(&[130, 9, 0, 1]).unwrap()
}

pub fn decode_rhythm_cap(r: &ParsedReport) -> Result<RhythmCap, ProtocolError> {
    if r.cmd != 130 {
        return Err(ProtocolError::UnexpectedCommand { expected: 130, actual: r.cmd });
    }
    Ok(RhythmCap {
        main: r.data[17] >= 1,
        light_box: r.data[17] >= 5,
    })
}

// ---------------- Main Lighting ----------------

pub fn encode_get_main_light() -> [u8; REPORT_LEN] {
    build_report_from_prefix(&[132, 1, 0, 1, 0, 0, 0]).unwrap()
}

pub fn decode_main_light(r: &ParsedReport) -> Result<MainLightConfig, ProtocolError> {
    if r.cmd != 132 {
        return Err(ProtocolError::UnexpectedCommand { expected: 132, actual: r.cmd });
    }
    Ok(MainLightConfig {
        mode: r.data[0],
        mix_color: r.data[1] == 7,
        color: Rgb::new(r.data[2], r.data[3], r.data[4]),
        brightness: r.data[5],
        speed: r.data[6],
    })
}

pub fn encode_set_main_light(cfg: &MainLightConfig) -> [u8; REPORT_LEN] {
    let data = [
        cfg.mode,
        if cfg.mix_color { 7 } else { 0 },
        cfg.color.r,
        cfg.color.g,
        cfg.color.b,
        cfg.brightness.min(20),
        cfg.speed.min(4),
    ];
    build_report(4, 1, 0, 1, 0, &data).unwrap()
}

pub fn encode_get_custom_light_chunks(positions: &[u16]) -> Vec<[u8; REPORT_LEN]> {
    positions
        .chunks(11)
        .map(|chunk| {
            let mut data = Vec::with_capacity(chunk.len() * 2);
            for &pos in chunk {
                data.push((pos >> 8) as u8);
                data.push((pos & 0xFF) as u8);
            }
            build_report(134, 0, 0, 1, 0, &data).unwrap()
        })
        .collect()
}

pub fn decode_custom_light(r: &ParsedReport, expected_count: usize) -> Result<Vec<KeyRgb>, ProtocolError> {
    if r.cmd != 134 {
        return Err(ProtocolError::UnexpectedCommand { expected: 134, actual: r.cmd });
    }
    let mut out = Vec::new();
    let max_bytes = (expected_count * 5).min(MAX_DATA_LEN);
    for chunk in r.data[..max_bytes].chunks_exact(5) {
        out.push(KeyRgb {
            pos: ((chunk[0] as u16) << 8) | (chunk[1] as u16),
            color: Rgb::new(chunk[2], chunk[3], chunk[4]),
        });
    }
    Ok(out)
}

pub fn encode_set_custom_light_chunks(colors: &[KeyRgb]) -> Vec<[u8; REPORT_LEN]> {
    let chunks: Vec<&[KeyRgb]> = colors.chunks(11).collect();
    let total = chunks.len() as u8;
    chunks
        .into_iter()
        .enumerate()
        .map(|(idx, chunk)| {
            let mut data = Vec::with_capacity(chunk.len() * 5);
            for item in chunk {
                data.push((item.pos >> 8) as u8);
                data.push((item.pos & 0xFF) as u8);
                data.push(item.color.r);
                data.push(item.color.g);
                data.push(item.color.b);
            }
            build_report(6, 0, 0, total, idx as u8, &data).unwrap()
        })
        .collect()
}

// ---------------- Side Lighting (Edge Light from hero.aulastar.com) ----------------

pub fn encode_get_side_light() -> [u8; REPORT_LEN] {
    build_report_from_prefix(&[132, 6, 0, 1, 0, 0, 0]).unwrap()
}

pub fn decode_side_light(r: &ParsedReport) -> Result<SideLightConfig, ProtocolError> {
    if r.cmd != 132 {
        return Err(ProtocolError::UnexpectedCommand { expected: 132, actual: r.cmd });
    }
    Ok(SideLightConfig {
        mode: r.data[0],
        mix_color: r.data[1] == 7,
        color: Rgb::new(r.data[2], r.data[3], r.data[4]),
        brightness: r.data[5],
        speed: r.data[6],
    })
}

/// Exact parity with `pHe.setEffect` from official `Aula Hub` (`app.asar`):
/// always sends all 7 bytes `[mode, mix?7:0, r, g, b, bright, speed]` so brightness & speed persist in rainbow mode.
pub fn encode_set_side_light(cfg: &SideLightConfig) -> [u8; REPORT_LEN] {
    let data = [
        cfg.mode,
        if cfg.mix_color { 7 } else { 0 },
        cfg.color.r,
        cfg.color.g,
        cfg.color.b,
        cfg.brightness.min(4),
        cfg.speed.min(4),
    ];
    build_report(4, 6, 0, 1, 0, &data).unwrap()
}

// ---------------- Dynamic / GIF RGB Streaming (cmd = 8) ----------------

pub fn encode_dynamic_full_rgb(color: Rgb) -> [u8; REPORT_LEN] {
    build_report(8, 2, 0, 1, 0, &[color.r, color.g, color.b]).unwrap()
}

/// Groups keys sharing identical RGB into compact `[r, g, b, count, pos...]` blocks
/// and splits across 56-byte packets using `cmd = 8, sub = 1`.
pub fn encode_dynamic_keys_rgb(key_colors: &[(u8, Rgb)]) -> Vec<[u8; REPORT_LEN]> {
    let mut grouped: BTreeMap<(u8, u8, u8), Vec<u8>> = BTreeMap::new();
    for &(pos, c) in key_colors {
        grouped.entry((c.r, c.g, c.b)).or_default().push(pos);
    }
    let mut stream = Vec::new();
    for ((r, g, b), ids) in grouped {
        for chunk in ids.chunks(255) {
            stream.push(r);
            stream.push(g);
            stream.push(b);
            stream.push(chunk.len() as u8);
            stream.extend_from_slice(chunk);
        }
    }
    let chunks: Vec<&[u8]> = stream.chunks(MAX_DATA_LEN).collect();
    let total = chunks.len().max(1) as u8;
    if chunks.is_empty() {
        return vec![build_report(8, 1, 0, 1, 0, &[]).unwrap()];
    }
    chunks
        .into_iter()
        .enumerate()
        .map(|(idx, chunk)| build_report(8, 1, 0, total, idx as u8, chunk).unwrap())
        .collect()
}

// ---------------- Actuation Distance / RT / Deadzones / Switches ----------------

pub fn encode_get_distance_chunks(positions: &[u16]) -> Vec<[u8; REPORT_LEN]> {
    positions
        .chunks(11)
        .map(|chunk| {
            let mut data = Vec::with_capacity(chunk.len() * 2);
            for &pos in chunk {
                data.push((pos >> 8) as u8);
                data.push((pos & 0xFF) as u8);
            }
            build_report(147, 0, 0, 1, 0, &data).unwrap()
        })
        .collect()
}

pub fn decode_distance(r: &ParsedReport, expected_count: usize) -> Result<Vec<KeyDistance>, ProtocolError> {
    if r.cmd != 147 {
        return Err(ProtocolError::UnexpectedCommand { expected: 147, actual: r.cmd });
    }
    let mut out = Vec::new();
    let max_bytes = (expected_count * 5).min(MAX_DATA_LEN);
    for c in r.data[..max_bytes].chunks_exact(5) {
        out.push(KeyDistance {
            pos: ((c[0] as u16) << 8) | (c[1] as u16),
            distance: ((c[2] as u16) << 8) | (c[3] as u16),
            is_global: c[4] != 0,
        });
    }
    Ok(out)
}

pub fn encode_set_distance_chunks(layer: u8, items: &[KeyDistance]) -> Vec<[u8; REPORT_LEN]> {
    items
        .chunks(11)
        .map(|chunk| {
            let mut data = Vec::with_capacity(chunk.len() * 5);
            for item in chunk {
                data.push((item.pos >> 8) as u8);
                data.push((item.pos & 0xFF) as u8);
                data.push((item.distance >> 8) as u8);
                data.push((item.distance & 0xFF) as u8);
                data.push(if item.is_global { 1 } else { 0 });
            }
            build_report(19, layer, 0, 1, 0, &data).unwrap()
        })
        .collect()
}

pub fn encode_get_rt_chunks(positions: &[u16]) -> Vec<[u8; REPORT_LEN]> {
    positions
        .chunks(6)
        .map(|chunk| {
            let mut data = Vec::with_capacity(chunk.len() * 2);
            for &pos in chunk {
                data.push((pos >> 8) as u8);
                data.push((pos & 0xFF) as u8);
            }
            build_report(153, 0, 0, 1, 0, &data).unwrap()
        })
        .collect()
}

pub fn decode_rt(r: &ParsedReport, expected_count: usize) -> Result<Vec<KeyRapidTrigger>, ProtocolError> {
    if r.cmd != 153 {
        return Err(ProtocolError::UnexpectedCommand { expected: 153, actual: r.cmd });
    }
    let mut out = Vec::new();
    let max_bytes = (expected_count * 8).min(MAX_DATA_LEN);
    for c in r.data[..max_bytes].chunks_exact(8) {
        out.push(KeyRapidTrigger {
            pos: ((c[0] as u16) << 8) | (c[1] as u16),
            enabled: c[2] != 0,
            rt_up: ((c[3] as u16) << 8) | (c[4] as u16),
            rt_down: ((c[5] as u16) << 8) | (c[6] as u16),
            is_global: c[7] != 0,
        });
    }
    Ok(out)
}

pub fn encode_set_rt_chunks(layer: u8, items: &[KeyRapidTrigger]) -> Vec<[u8; REPORT_LEN]> {
    items
        .chunks(6)
        .map(|chunk| {
            let mut data = Vec::with_capacity(chunk.len() * 8);
            for item in chunk {
                data.push((item.pos >> 8) as u8);
                data.push((item.pos & 0xFF) as u8);
                data.push(if item.enabled { 1 } else { 0 });
                data.push((item.rt_up >> 8) as u8);
                data.push((item.rt_up & 0xFF) as u8);
                data.push((item.rt_down >> 8) as u8);
                data.push((item.rt_down & 0xFF) as u8);
                data.push(if item.is_global { 1 } else { 0 });
            }
            build_report(25, layer, 0, 1, 0, &data).unwrap()
        })
        .collect()
}

pub fn encode_get_safe_area_chunks(positions: &[u16]) -> Vec<[u8; REPORT_LEN]> {
    positions
        .chunks(6)
        .map(|chunk| {
            let mut data = Vec::with_capacity(chunk.len() * 2);
            for &pos in chunk {
                data.push((pos >> 8) as u8);
                data.push((pos & 0xFF) as u8);
            }
            build_report(150, 0, 0, 1, 0, &data).unwrap()
        })
        .collect()
}

pub fn decode_safe_area(r: &ParsedReport, expected_count: usize) -> Result<Vec<KeySafeArea>, ProtocolError> {
    if r.cmd != 150 {
        return Err(ProtocolError::UnexpectedCommand { expected: 150, actual: r.cmd });
    }
    let mut out = Vec::new();
    let max_bytes = (expected_count * 8).min(MAX_DATA_LEN);
    for c in r.data[..max_bytes].chunks_exact(8) {
        out.push(KeySafeArea {
            pos: ((c[0] as u16) << 8) | (c[1] as u16),
            up: ((c[2] as u16) << 8) | (c[3] as u16),
            down: ((c[4] as u16) << 8) | (c[5] as u16),
            is_global: c[6] != 0,
            enabled: c[7] != 0,
        });
    }
    Ok(out)
}

pub fn encode_set_safe_area_chunks(layer: u8, items: &[KeySafeArea]) -> Vec<[u8; REPORT_LEN]> {
    items
        .chunks(6)
        .map(|chunk| {
            let mut data = Vec::with_capacity(chunk.len() * 8);
            for item in chunk {
                data.push((item.pos >> 8) as u8);
                data.push((item.pos & 0xFF) as u8);
                data.push((item.up >> 8) as u8);
                data.push((item.up & 0xFF) as u8);
                data.push((item.down >> 8) as u8);
                data.push((item.down & 0xFF) as u8);
                data.push(if item.is_global { 1 } else { 0 });
                data.push(if item.enabled { 1 } else { 0 });
            }
            build_report(22, layer, 0, 1, 0, &data).unwrap()
        })
        .collect()
}

pub fn encode_get_key_type_chunks(positions: &[u16]) -> Vec<[u8; REPORT_LEN]> {
    positions
        .chunks(18)
        .map(|chunk| {
            let mut data = Vec::with_capacity(chunk.len() * 2);
            for &pos in chunk {
                data.push((pos >> 8) as u8);
                data.push((pos & 0xFF) as u8);
            }
            build_report(149, 0, 0, 1, 0, &data).unwrap()
        })
        .collect()
}

pub fn decode_key_type(r: &ParsedReport) -> Result<Vec<KeySwitchType>, ProtocolError> {
    if r.cmd != 149 {
        return Err(ProtocolError::UnexpectedCommand { expected: 149, actual: r.cmd });
    }
    let mut out = Vec::new();
    for c in r.payload().chunks_exact(3) {
        out.push(KeySwitchType {
            pos: ((c[0] as u16) << 8) | (c[1] as u16),
            switch_id: c[2],
        });
    }
    Ok(out)
}

pub fn encode_set_key_type_chunks(items: &[KeySwitchType]) -> Vec<[u8; REPORT_LEN]> {
    items
        .chunks(18)
        .map(|chunk| {
            let mut data = Vec::with_capacity(chunk.len() * 3);
            for item in chunk {
                data.push((item.pos >> 8) as u8);
                data.push((item.pos & 0xFF) as u8);
                data.push(item.switch_id);
            }
            build_report(21, 0, 0, 1, 0, &data).unwrap()
        })
        .collect()
}

// ---------------- Live Travel & Calibration ----------------

pub fn encode_travel_start() -> [u8; REPORT_LEN] {
    build_report_from_prefix(&[152, 0, 0, 1, 0, 0, 0]).unwrap()
}

pub fn encode_travel_poll(positions: &[u16]) -> [u8; REPORT_LEN] {
    // Firmware drops responses > 56 bytes (9 keys * 6 bytes = 54 <= 56; 24 keys returns empty).
    let clamped = &positions[..positions.len().min(9)];
    let mut data = Vec::with_capacity(clamped.len() * 2);
    for &pos in clamped {
        data.push((pos >> 8) as u8);
        data.push((pos & 0xFF) as u8);
    }
    build_report(152, 1, 0, 1, 0, &data).unwrap()
}

pub fn encode_travel_exit() -> [u8; REPORT_LEN] {
    build_report_from_prefix(&[152, 2, 0, 1, 0, 0, 0]).unwrap()
}

pub fn decode_travel_event(r: &ParsedReport) -> Option<Vec<TravelSample>> {
    if r.cmd != 152 || r.sub != 1 {
        return None;
    }
    let mut out = Vec::new();
    for c in r.payload().chunks_exact(6) {
        let pos = ((c[0] as u16) << 8) | (c[1] as u16);
        let distance = ((c[2] as u16) << 8) | (c[3] as u16);
        let ad_raw = ((c[4] as u16) << 8) | (c[5] as u16);
        let pressed = (ad_raw & 0x8000) != 0;
        let ad = ad_raw & 0x7FFF;
        out.push(TravelSample { pos, distance, ad, pressed });
    }
    Some(out)
}

pub fn encode_calibrate_start() -> [u8; REPORT_LEN] {
    build_report_from_prefix(&[148, 0, 0, 1, 0, 0, 0]).unwrap()
}

pub fn encode_calibrate_stop() -> [u8; REPORT_LEN] {
    build_report_from_prefix(&[148, 4, 0, 1, 0, 0, 0]).unwrap()
}

pub fn decode_calibrate_event(r: &ParsedReport) -> Option<Vec<CalibrateSample>> {
    if r.cmd != 148 || r.sub != 2 {
        return None;
    }
    let mut out = Vec::new();
    for c in r.payload().chunks_exact(6) {
        let pos = ((c[0] as u16) << 8) | (c[1] as u16);
        let cur_raw = ((c[2] as u16) << 8) | (c[3] as u16);
        let min = ((c[4] as u16) << 8) | (c[5] as u16);
        let pressed = (cur_raw & 0x8000) != 0;
        let finished = !pressed;
        let current = cur_raw & 0x7FFF;
        out.push(CalibrateSample { pos, current, min, pressed, finished });
    }
    Some(out)
}

// ---------------- Key Remapping & Macros ----------------

pub fn encode_get_keys_chunks(layer: u8, positions: &[u16]) -> Vec<[u8; REPORT_LEN]> {
    positions
        .chunks(9)
        .map(|chunk| {
            let mut data = Vec::with_capacity(chunk.len() * 2);
            for &pos in chunk {
                data.push((pos >> 8) as u8);
                data.push((pos & 0xFF) as u8);
            }
            build_report(131, layer, 0, 1, 0, &data).unwrap()
        })
        .collect()
}

pub fn decode_keys(r: &ParsedReport, expected_count: usize) -> Result<Vec<KeyMapping>, ProtocolError> {
    if r.cmd != 131 {
        return Err(ProtocolError::UnexpectedCommand { expected: 131, actual: r.cmd });
    }
    let mut out = Vec::new();
    let max_bytes = (expected_count * 6).min(MAX_DATA_LEN);
    for c in r.data[..max_bytes].chunks_exact(6) {
        let pos = ((c[0] as u16) << 8) | (c[1] as u16);
        let value = if c[2] == 3 {
            KeyBindingValue::Macro {
                mode: MacroMode::from_wire(c[3]),
                count: c[4],
                macro_idx: c[5],
            }
        } else {
            let code = ((c[2] as u32) << 24)
                | ((c[3] as u32) << 16)
                | ((c[4] as u32) << 8)
                | (c[5] as u32);
            KeyBindingValue::Keycode { code }
        };
        out.push(KeyMapping { pos, value });
    }
    Ok(out)
}

pub fn encode_set_keys_chunks(layer: u8, mappings: &[KeyMapping]) -> Vec<[u8; REPORT_LEN]> {
    mappings
        .chunks(9)
        .map(|chunk| {
            let mut data = Vec::with_capacity(chunk.len() * 6);
            for m in chunk {
                data.push((m.pos >> 8) as u8);
                data.push((m.pos & 0xFF) as u8);
                match m.value {
                    KeyBindingValue::Keycode { code } => {
                        data.extend_from_slice(&code.to_be_bytes());
                    }
                    KeyBindingValue::Macro { macro_idx, mode, count } => {
                        data.push(3);
                        data.push(mode.to_wire());
                        data.push(count);
                        data.push(macro_idx);
                    }
                }
            }
            build_report(3, layer, 0, 1, 0, &data).unwrap()
        })
        .collect()
}

pub fn encode_reset_layer(layer: u8) -> [u8; REPORT_LEN] {
    build_report(17, layer, 0, 1, 0, &[1]).unwrap()
}

/// Encodes macros identically to `_sync_macro` / `_transfer_macro_to_raw_data` in `hero.aulastar.com`.
pub fn encode_macros(macros: &[MacroDef]) -> Vec<[u8; REPORT_LEN]> {
    if macros.is_empty() {
        return Vec::new();
    }
    let mut blocks: Vec<Vec<u8>> = Vec::with_capacity(macros.len());
    for m in macros {
        let name_bytes = m.name.as_bytes();
        let name_len = name_bytes.len().min(255);
        let mut block = Vec::with_capacity(1 + name_len + m.steps.len() * 4);
        block.push(name_len as u8);
        block.extend_from_slice(&name_bytes[..name_len]);
        for step in &m.steps {
            if let Some(sc) = lookup_macro_scancode(&step.name) {
                let flags = if step.is_up { sc.up_flags } else { sc.down_flags };
                let dur = step.duration_ms.min(0x0F_FFFF);
                block.push((flags & 0xF0) | (((dur & 0x0F_0000) >> 16) as u8));
                block.push(((dur >> 8) & 0xFF) as u8);
                block.push((dur & 0xFF) as u8);
                block.push(sc.value);
            }
        }
        blocks.push(block);
    }

    let mut raw = Vec::new();
    let mut offset = blocks.len() * 4;
    for b in &blocks {
        let off = offset as u16;
        let len = b.len() as u16;
        raw.push((off & 0xFF) as u8);
        raw.push((off >> 8) as u8);
        raw.push((len & 0xFF) as u8);
        raw.push((len >> 8) as u8);
        offset += b.len();
    }
    for b in blocks {
        raw.extend_from_slice(&b);
    }

    let chunks: Vec<&[u8]> = raw.chunks(MAX_DATA_LEN).collect();
    let total = chunks.len() as u8;
    chunks
        .into_iter()
        .enumerate()
        .map(|(idx, c)| build_report(5, 0, 0, total, idx as u8, c).unwrap())
        .collect()
}

// ---------------- Advanced HE Keys (cmd = 146 read / cmd = 18 write) ----------------

pub fn encode_get_adv_positions(layer: u8) -> [u8; REPORT_LEN] {
    build_report(146, layer, 0, 1, 0, &[]).unwrap()
}

pub fn decode_adv_positions(r: &ParsedReport) -> Result<Vec<u16>, ProtocolError> {
    if r.cmd != 146 {
        return Err(ProtocolError::UnexpectedCommand { expected: 146, actual: r.cmd });
    }
    let mut out = Vec::new();
    for c in r.payload().chunks_exact(2) {
        out.push(((c[0] as u16) << 8) | (c[1] as u16));
    }
    Ok(out)
}

pub fn encode_get_adv_key(layer: u8, pos: u16) -> [u8; REPORT_LEN] {
    build_report(146, layer, 0, 1, 0, &[(pos >> 8) as u8, (pos & 0xFF) as u8]).unwrap()
}

fn dks_sets_ui_to_wire(s: [u8; 4]) -> [u8; 4] {
    let mut n = [0u8; 4];
    if s[3] == 1 { n[3] = 10; }
    if s[2] == 1 { n[2] = 10; }
    if s[2] == 4 { n[2] = 14; }
    if s[1] == 1 { n[1] = 10; }
    if s[1] == 4 { n[1] = 14; }
    if s[1] == 8 { n[1] = 6; n[2] = 12; }
    if s[0] == 1 { n[0] = 10; }
    if s[0] == 4 { n[0] = 14; }
    if s[0] == 8 { n[0] = 6; n[1] = 12; }
    if s[0] == 12 { n[0] = 6; n[1] = 4; n[2] = 12; }
    n
}

fn dks_sets_wire_to_ui(s: [u8; 4]) -> [u8; 4] {
    let mut n = [0u8; 4];
    if s[3] == 10 { n[3] = 1; }
    if s[2] == 10 { n[2] = 1; }
    if s[2] == 14 { n[2] = 4; }
    if s[1] == 10 { n[1] = 1; }
    if s[1] == 14 { n[1] = 4; }
    if s[1] == 6 && s[2] == 12 { n[1] = 8; }
    if s[0] == 10 { n[0] = 1; }
    if s[0] == 14 { n[0] = 4; }
    if s[0] == 6 && s[1] == 12 { n[0] = 8; }
    if s[0] == 6 && s[1] == 4 && s[2] == 12 { n[0] = 12; }
    n
}

pub fn decode_adv_key(r: &ParsedReport) -> Result<Option<AdvancedKeyConfig>, ProtocolError> {
    if r.cmd != 146 {
        return Err(ProtocolError::UnexpectedCommand { expected: 146, actual: r.cmd });
    }
    let d = &r.data;
    match r.subtype {
        0 => Ok(None),
        1 => {
            // TGL
            let pos = ((d[0] as u16) << 8) | (d[1] as u16);
            let keycode = u32::from_be_bytes([d[2], d[3], d[4], d[5]]);
            let delay_ms = ((d[6] as u16) << 8) | (d[7] as u16);
            Ok(Some(AdvancedKeyConfig::Tgl { pos, keycode, delay_ms }))
        }
        2 => {
            // MT
            let pos = ((d[0] as u16) << 8) | (d[1] as u16);
            let hold_keycode = u32::from_be_bytes([d[2], d[3], d[4], d[5]]);
            let tap_keycode = u32::from_be_bytes([d[6], d[7], d[8], d[9]]);
            let delay_ms = ((d[10] as u16) << 8) | (d[11] as u16);
            Ok(Some(AdvancedKeyConfig::Mt { pos, hold_keycode, tap_keycode, delay_ms }))
        }
        3 => {
            // DKS
            let pos = ((d[0] as u16) << 8) | (d[1] as u16);
            let distance = [
                ((d[2] as u16) << 8) | (d[3] as u16),
                ((d[4] as u16) << 8) | (d[5] as u16),
                ((d[6] as u16) << 8) | (d[7] as u16),
                ((d[8] as u16) << 8) | (d[9] as u16),
            ];
            let mut actions = Vec::new();
            for i in 0..4 {
                let off = 10 + i * 8;
                let keycode = u32::from_be_bytes([d[off], d[off + 1], d[off + 2], d[off + 3]]);
                if keycode == 0 {
                    continue;
                }
                let wire_sets = [d[off + 4], d[off + 5], d[off + 6], d[off + 7]];
                actions.push(DksAction { keycode, sets: dks_sets_wire_to_ui(wire_sets) });
            }
            Ok(Some(AdvancedKeyConfig::Dks { pos, distance, actions }))
        }
        4 => {
            // SOCD
            let cnt = d[0] as usize;
            if cnt < 2 {
                return Ok(None);
            }
            let k1 = ((d[1] as u16) << 8) | (d[2] as u16);
            let k2 = ((d[3] as u16) << 8) | (d[4] as u16);
            let mode = SocdMode::from_wire(d[1 + cnt * 2]);
            Ok(Some(AdvancedKeyConfig::Socd { keys: [k1, k2], mode }))
        }
        5 => {
            // MPT
            let pos = ((d[0] as u16) << 8) | (d[1] as u16);
            let cnt = (d[2] as usize).min(3);
            let mut points = Vec::with_capacity(cnt);
            for i in 0..cnt {
                let off = 3 + i * 6;
                let keycode = u32::from_be_bytes([d[off], d[off + 1], d[off + 2], d[off + 3]]);
                let distance = ((d[off + 4] as u16) << 8) | (d[off + 5] as u16);
                points.push(MptPoint { keycode, distance });
            }
            Ok(Some(AdvancedKeyConfig::Mpt { pos, points }))
        }
        6 => {
            // END
            let pos = ((d[0] as u16) << 8) | (d[1] as u16);
            let keycode = u32::from_be_bytes([d[2], d[3], d[4], d[5]]);
            Ok(Some(AdvancedKeyConfig::End { pos, keycode }))
        }
        other => Err(ProtocolError::InvalidValue { field: "adv_key_subtype", value: other as u32 }),
    }
}

pub fn encode_delete_adv_key(layer: u8, pos: u16) -> [u8; REPORT_LEN] {
    build_report(18, layer, 0, 1, 0, &[(pos >> 8) as u8, (pos & 0xFF) as u8, 0]).unwrap()
}

pub fn encode_set_adv_key(layer: u8, cfg: &AdvancedKeyConfig) -> [u8; REPORT_LEN] {
    match cfg {
        AdvancedKeyConfig::Tgl { pos, keycode, delay_ms } => {
            let mut data = Vec::with_capacity(8);
            data.extend_from_slice(&pos.to_be_bytes());
            data.extend_from_slice(&keycode.to_be_bytes());
            data.extend_from_slice(&delay_ms.to_be_bytes());
            build_report(18, layer, 1, 1, 0, &data).unwrap()
        }
        AdvancedKeyConfig::Mt { pos, hold_keycode, tap_keycode, delay_ms } => {
            let mut data = Vec::with_capacity(12);
            data.extend_from_slice(&pos.to_be_bytes());
            data.extend_from_slice(&hold_keycode.to_be_bytes());
            data.extend_from_slice(&tap_keycode.to_be_bytes());
            data.extend_from_slice(&delay_ms.to_be_bytes());
            // Note: hero.aulastar.com sets payload[5] = 11 for MT; keep exact wire compatibility
            let mut r = build_report(18, layer, 2, 1, 0, &data).unwrap();
            r[6] = 11;
            r[REPORT_LEN - 1] = crate::packet::compute_checksum(&r);
            r
        }
        AdvancedKeyConfig::Dks { pos, distance, actions } => {
            let mut data = vec![0u8; 42];
            data[0..2].copy_from_slice(&pos.to_be_bytes());
            for (i, &dist) in distance.iter().enumerate() {
                data[2 + i * 2..4 + i * 2].copy_from_slice(&dist.to_be_bytes());
            }
            for (i, action) in actions.iter().take(4).enumerate() {
                let off = 10 + i * 8;
                data[off..off + 4].copy_from_slice(&action.keycode.to_be_bytes());
                let wire_sets = dks_sets_ui_to_wire(action.sets);
                data[off + 4..off + 8].copy_from_slice(&wire_sets);
            }
            build_report(18, layer, 3, 1, 0, &data).unwrap()
        }
        AdvancedKeyConfig::Socd { keys, mode } => {
            let mut data = Vec::with_capacity(6);
            data.push(2);
            data.extend_from_slice(&keys[0].to_be_bytes());
            data.extend_from_slice(&keys[1].to_be_bytes());
            data.push(mode.to_wire());
            build_report(18, layer, 4, 1, 0, &data).unwrap()
        }
        AdvancedKeyConfig::Mpt { pos, points } => {
            let mut data = Vec::with_capacity(3 + points.len() * 6);
            data.extend_from_slice(&pos.to_be_bytes());
            let clamped = &points[..points.len().min(3)];
            data.push(clamped.len() as u8);
            for pt in clamped {
                data.extend_from_slice(&pt.keycode.to_be_bytes());
                data.extend_from_slice(&pt.distance.to_be_bytes());
            }
            build_report(18, layer, 5, 1, 0, &data).unwrap()
        }
        AdvancedKeyConfig::End { pos, keycode } => {
            let mut data = Vec::with_capacity(6);
            data.extend_from_slice(&pos.to_be_bytes());
            data.extend_from_slice(&keycode.to_be_bytes());
            build_report(18, layer, 6, 1, 0, &data).unwrap()
        }
    }
}

// ---------------- System Settings & Profiles ----------------

pub fn encode_get_polling_rate() -> [u8; REPORT_LEN] {
    build_report_from_prefix(&[132, 23, 0, 1, 0, 1, 0]).unwrap()
}

pub fn decode_polling_rate(r: &ParsedReport) -> Result<PollingRate, ProtocolError> {
    if r.cmd != 132 {
        return Err(ProtocolError::UnexpectedCommand { expected: 132, actual: r.cmd });
    }
    PollingRate::from_wire(r.data[0])
        .ok_or(ProtocolError::InvalidValue { field: "polling_rate", value: r.data[0] as u32 })
}

pub fn encode_set_polling_rate(rate: PollingRate) -> [u8; REPORT_LEN] {
    build_report(4, 23, 0, 1, 0, &[rate.to_wire()]).unwrap()
}

pub fn encode_get_win_lock() -> [u8; REPORT_LEN] {
    build_report_from_prefix(&[132, 21, 0, 1, 0, 0, 0]).unwrap()
}

pub fn encode_set_win_lock(enabled: bool) -> [u8; REPORT_LEN] {
    build_report(4, 21, 0, 1, 0, &[if enabled { 1 } else { 0 }]).unwrap()
}

pub fn encode_get_os_mode() -> [u8; REPORT_LEN] {
    build_report_from_prefix(&[132, 17, 0, 1, 0, 0, 0]).unwrap()
}

pub fn encode_set_os_mode(mac_mode: bool) -> [u8; REPORT_LEN] {
    build_report(4, 17, 0, 1, 0, &[if mac_mode { 1 } else { 0 }]).unwrap()
}

pub fn encode_get_auto_calibrate() -> [u8; REPORT_LEN] {
    build_report_from_prefix(&[132, 25, 0, 1, 0, 1, 0]).unwrap()
}

pub fn encode_set_auto_calibrate(enabled: bool) -> [u8; REPORT_LEN] {
    build_report(4, 25, 0, 1, 0, &[if enabled { 1 } else { 0 }]).unwrap()
}

pub fn encode_get_debounce() -> [u8; REPORT_LEN] {
    build_report_from_prefix(&[132, 24, 0, 1, 0, 1, 0]).unwrap()
}

pub fn encode_set_debounce(enabled: bool) -> [u8; REPORT_LEN] {
    build_report(4, 24, 0, 1, 0, &[if enabled { 1 } else { 0 }]).unwrap()
}

pub fn decode_bool_setting(r: &ParsedReport) -> Result<bool, ProtocolError> {
    if r.cmd != 132 {
        return Err(ProtocolError::UnexpectedCommand { expected: 132, actual: r.cmd });
    }
    Ok(r.data[0] == 1)
}

pub fn encode_get_profile_idx() -> [u8; REPORT_LEN] {
    build_report_from_prefix(&[144, 0, 0, 1, 0, 1, 0]).unwrap()
}

pub fn decode_profile_idx(r: &ParsedReport) -> Result<u8, ProtocolError> {
    if r.cmd != 144 {
        return Err(ProtocolError::UnexpectedCommand { expected: 144, actual: r.cmd });
    }
    Ok(r.data[0])
}

pub fn encode_set_profile_idx(idx: u8) -> [u8; REPORT_LEN] {
    build_report(16, 0, 0, 1, 0, &[idx.min(2)]).unwrap()
}

pub fn encode_get_profile_name(idx: u8) -> [u8; REPORT_LEN] {
    build_report_from_prefix(&[154, idx.min(2), 0, 1, 0, 1, 0]).unwrap()
}

pub fn decode_profile_name(r: &ParsedReport, fallback_idx: u8) -> Result<String, ProtocolError> {
    if r.cmd != 154 {
        return Err(ProtocolError::UnexpectedCommand { expected: 154, actual: r.cmd });
    }
    let name_len = r.data[0];
    if name_len == 0 || name_len == 255 {
        return Ok(format!("Профиль {}", fallback_idx + 1));
    }
    let end = (1 + name_len as usize).min(MAX_DATA_LEN);
    let bytes = &r.data[1..end];
    match std::str::from_utf8(bytes) {
        Ok(s) if !s.trim().is_empty() => Ok(s.to_string()),
        _ => Ok(format!("Профиль {}", fallback_idx + 1)),
    }
}

pub fn encode_set_profile_name(idx: u8, name: &str) -> [u8; REPORT_LEN] {
    let bytes = name.as_bytes();
    let len = bytes.len().min(55);
    let mut data = vec![0u8; 56];
    data[0] = len as u8;
    data[1..1 + len].copy_from_slice(&bytes[..len]);
    build_report(26, idx.min(2), 0, 1, 0, &data).unwrap()
}

pub fn encode_factory_reset() -> [u8; REPORT_LEN] {
    build_report_from_prefix(&[17, 0, 0, 0, 0, 1, 0]).unwrap()
}
