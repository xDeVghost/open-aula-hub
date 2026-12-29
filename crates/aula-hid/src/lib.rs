use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant};

use aula_protocol::*;
use hidapi::{HidApi, HidDevice};
use thiserror::Error;

#[derive(Debug, Error)]
pub enum HidError {
    #[error("Клавиатура AULA HERO 68 HE (VID 372E / PID 103E) не найдена. Проверьте USB-подключение.")]
    DeviceNotFound,
    #[error("Клавиатура не подключена")]
    NotConnected,
    #[error("Ошибка HID: {0}")]
    Api(#[from] hidapi::HidError),
    #[error("Ошибка протокола: {0}")]
    Protocol(#[from] ProtocolError),
    #[error("Таймаут ответа от клавиатуры (cmd={cmd})")]
    Timeout { cmd: u8 },
    #[error("Поток HID прерван")]
    LockPoisoned,
}

type TravelCallback = Arc<dyn Fn(Vec<TravelSample>) + Send + Sync>;
type CalibrateCallback = Arc<dyn Fn(Vec<CalibrateSample>) + Send + Sync>;

struct Inner {
    device: Option<HidDevice>,
    usb_product_name: Option<String>,
    travel_cb: Option<TravelCallback>,
    calibrate_cb: Option<CalibrateCallback>,
}

#[derive(Clone)]
pub struct HidManager {
    inner: Arc<Mutex<Inner>>,
}

impl Default for HidManager {
    fn default() -> Self {
        Self::new()
    }
}

impl HidManager {
    pub fn new() -> Self {
        Self {
            inner: Arc::new(Mutex::new(Inner {
                device: None,
                usb_product_name: None,
                travel_cb: None,
                calibrate_cb: None,
            })),
        }
    }

    pub fn set_travel_callback(&self, cb: Option<TravelCallback>) {
        if let Ok(mut g) = self.inner.lock() {
            g.travel_cb = cb;
        }
    }

    pub fn set_calibrate_callback(&self, cb: Option<CalibrateCallback>) {
        if let Ok(mut g) = self.inner.lock() {
            g.calibrate_cb = cb;
        }
    }

    pub fn is_connected(&self) -> bool {
        self.inner.lock().map(|g| g.device.is_some()).unwrap_or(false)
    }

    pub fn connect(&self) -> Result<(), HidError> {
        let api = HidApi::new()?;
        let candidate = api
            .device_list()
            .find(|info| {
                info.vendor_id() == VID
                    && info.product_id() == PID
                    && info.usage_page() == USAGE_PAGE
                    && info.usage() == USAGE
            })
            .or_else(|| {
                api.device_list().find(|info| {
                    info.vendor_id() == VID
                        && info.product_id() == PID
                        && info.usage_page() == USAGE_PAGE
                })
            })
            .or_else(|| {
                api.device_list().find(|info| {
                    info.vendor_id() == VID && info.usage_page() == USAGE_PAGE
                })
            })
            .ok_or(HidError::DeviceNotFound)?;

        let path = candidate.path().to_owned();
        let prod_str = candidate.product_string().map(|s| s.to_string());
        let dev = api.open_path(&path)?;
        dev.set_blocking_mode(true)?;
        let prod_str = dev.get_product_string().ok().flatten().or(prod_str);

        let mut g = self.inner.lock().map_err(|_| HidError::LockPoisoned)?;
        g.usb_product_name = prod_str;
        g.device = Some(dev);
        Ok(())
    }

    pub fn disconnect(&self) {
        if let Ok(mut g) = self.inner.lock() {
            g.device = None;
            g.usb_product_name = None;
        }
    }

    fn drain_stale(dev: &HidDevice) {
        let mut buf = [0u8; REPORT_LEN];
        for _ in 0..8 {
            match dev.read_timeout(&mut buf, 1) {
                Ok(n) if n > 0 => continue,
                _ => break,
            }
        }
    }

    fn send_and_wait(
        &self,
        tx: &[u8; REPORT_LEN],
        expected_cmd: u8,
        expected_total: u8,
        expected_idx: u8,
        timeout_ms: u64,
        retries: usize,
    ) -> Result<ParsedReport, HidError> {
        let mut buf = [0u8; REPORT_LEN];

        for attempt in 0..=retries {
            let (result, travel_cb, cal_cb, travel_samples, cal_samples) = {
                let g = self.inner.lock().map_err(|_| HidError::LockPoisoned)?;
                let dev = g.device.as_ref().ok_or(HidError::NotConnected)?;
                let tcb = g.travel_cb.clone();
                let ccb = g.calibrate_cb.clone();

                if attempt == 0 {
                    Self::drain_stale(dev);
                }

                if let Err(e) = dev.write(tx) {
                    return Err(HidError::Api(e));
                }

                let deadline = Instant::now() + Duration::from_millis(timeout_ms);
                let mut found: Option<ParsedReport> = None;
                let mut t_ev = Vec::new();
                let mut c_ev = Vec::new();

                while Instant::now() < deadline {
                    let rem = deadline
                        .saturating_duration_since(Instant::now())
                        .as_millis()
                        .clamp(10, 120) as i32;
                    match dev.read_timeout(&mut buf, rem) {
                        Ok(n) if n == REPORT_LEN => {
                            if let Ok(parsed) = parse_report(&buf) {
                                if let Some(s) = decode_travel_event(&parsed) {
                                    t_ev.extend(s);
                                    continue;
                                }
                                if let Some(s) = decode_calibrate_event(&parsed) {
                                    c_ev.extend(s);
                                    continue;
                                }
                                if parsed.cmd == expected_cmd
                                    && (expected_total == 0 || parsed.total == expected_total)
                                    && (expected_total <= 1 || parsed.idx == expected_idx)
                                {
                                    found = Some(parsed);
                                    break;
                                }
                            }
                        }
                        Ok(_) => continue,
                        Err(e) => return Err(HidError::Api(e)),
                    }
                }
                (found, tcb, ccb, t_ev, c_ev)
            };

            if !travel_samples.is_empty() {
                if let Some(cb) = travel_cb {
                    cb(travel_samples);
                }
            }
            if !cal_samples.is_empty() {
                if let Some(cb) = cal_cb {
                    cb(cal_samples);
                }
            }
            if let Some(parsed) = result {
                return Ok(parsed);
            }
            if attempt < retries {
                thread::sleep(Duration::from_millis(18));
            }
        }

        Err(HidError::Timeout { cmd: expected_cmd })
    }

    fn send_no_wait(&self, tx: &[u8; REPORT_LEN]) -> Result<(), HidError> {
        let g = self.inner.lock().map_err(|_| HidError::LockPoisoned)?;
        let dev = g.device.as_ref().ok_or(HidError::NotConnected)?;
        dev.write(tx)?;
        Ok(())
    }

    /// Reads incoming async event packets (used during travel testing or calibration).
    pub fn poll_events(&self, timeout_ms: i32) -> Result<(), HidError> {
        let mut buf = [0u8; REPORT_LEN];
        let (tcb, ccb, t_ev, c_ev) = {
            let g = self.inner.lock().map_err(|_| HidError::LockPoisoned)?;
            let dev = g.device.as_ref().ok_or(HidError::NotConnected)?;
            let mut t_ev = Vec::new();
            let mut c_ev = Vec::new();
            if let Ok(n) = dev.read_timeout(&mut buf, timeout_ms) {
                if n == REPORT_LEN {
                    if let Ok(parsed) = parse_report(&buf) {
                        if let Some(s) = decode_travel_event(&parsed) {
                            t_ev = s;
                        } else if let Some(s) = decode_calibrate_event(&parsed) {
                            c_ev = s;
                        }
                    }
                }
            }
            (g.travel_cb.clone(), g.calibrate_cb.clone(), t_ev, c_ev)
        };
        if !t_ev.is_empty() {
            if let Some(cb) = tcb {
                cb(t_ev);
            }
        }
        if !c_ev.is_empty() {
            if let Some(cb) = ccb {
                cb(c_ev);
            }
        }
        Ok(())
    }

    // ---------------- Queries ----------------

    pub fn get_uuid(&self) -> Result<u64, HidError> {
        let r = self.send_and_wait(&encode_get_uuid(), 130, 1, 0, 250, 3)?;
        Ok(decode_uuid(&r)?)
    }

    pub fn get_firmware(&self) -> Result<u16, HidError> {
        let r = self.send_and_wait(&encode_get_firmware(), 130, 1, 0, 250, 3)?;
        Ok(decode_firmware(&r)?)
    }

    pub fn get_supported_switches(&self) -> Result<Vec<u8>, HidError> {
        let r = self.send_and_wait(&encode_get_supported_switches(), 130, 1, 0, 250, 2)?;
        Ok(decode_supported_switches(&r)?)
    }

    pub fn get_supported_adv_keys(&self) -> Result<(u8, Vec<u8>), HidError> {
        let r = self.send_and_wait(&encode_get_supported_adv_keys(), 130, 1, 0, 250, 2)?;
        Ok(decode_supported_adv_keys(&r)?)
    }

    pub fn get_precision(&self) -> Result<(u16, u16), HidError> {
        let rt = decode_precision(&self.send_and_wait(&encode_get_precision_rt(), 130, 1, 0, 250, 2)?)?;
        let dist_raw = decode_precision(&self.send_and_wait(&encode_get_precision_distance(), 130, 1, 0, 250, 2)?)?;
        let dist = if dist_raw == 0 { rt.max(1) } else { dist_raw };
        Ok((rt.max(1), dist))
    }

    pub fn get_rhythm_cap(&self) -> Result<RhythmCap, HidError> {
        let r = self.send_and_wait(&encode_get_rhythm_cap(), 130, 1, 0, 250, 2)?;
        Ok(decode_rhythm_cap(&r)?)
    }

    pub fn get_main_light(&self) -> Result<MainLightConfig, HidError> {
        let r = self.send_and_wait(&encode_get_main_light(), 132, 1, 0, 300, 3)?;
        Ok(decode_main_light(&r)?)
    }

    pub fn set_main_light(&self, cfg: &MainLightConfig) -> Result<(), HidError> {
        self.send_and_wait(&encode_set_main_light(cfg), 4, 1, 0, 300, 2)?;
        Ok(())
    }

    pub fn get_side_light(&self) -> Result<SideLightConfig, HidError> {
        let r = self.send_and_wait(&encode_get_side_light(), 132, 1, 0, 300, 3)?;
        Ok(decode_side_light(&r)?)
    }

    pub fn set_side_light(&self, cfg: &SideLightConfig) -> Result<(), HidError> {
        self.send_and_wait(&encode_set_side_light(cfg), 4, 1, 0, 300, 2)?;
        Ok(())
    }

    pub fn get_custom_light(&self, positions: &[u16]) -> Result<Vec<KeyRgb>, HidError> {
        let mut all = Vec::with_capacity(positions.len());
        for (pkt, chunk) in encode_get_custom_light_chunks(positions).iter().zip(positions.chunks(11)) {
            if let Ok(r) = self.send_and_wait(pkt, 134, 1, 0, 250, 2) {
                all.extend(decode_custom_light(&r, chunk.len())?);
            }
        }
        Ok(all)
    }

    pub fn set_custom_light(&self, colors: &[KeyRgb]) -> Result<(), HidError> {
        let pkts = encode_set_custom_light_chunks(colors);
        let total = pkts.len() as u8;
        for (idx, pkt) in pkts.iter().enumerate() {
            let _ = self.send_and_wait(pkt, 6, total, idx as u8, 500, 2)?;
        }
        Ok(())
    }

    pub fn stream_dynamic_rgb(&self, key_colors: &[(u8, Rgb)]) -> Result<(), HidError> {
        for pkt in encode_dynamic_keys_rgb(key_colors) {
            self.send_no_wait(&pkt)?;
        }
        Ok(())
    }

    pub fn stream_dynamic_full_rgb(&self, color: Rgb) -> Result<(), HidError> {
        self.send_no_wait(&encode_dynamic_full_rgb(color))
    }

    pub fn get_distances(&self, positions: &[u16]) -> Result<Vec<KeyDistance>, HidError> {
        let mut out = Vec::with_capacity(positions.len());
        for (pkt, chunk) in encode_get_distance_chunks(positions).iter().zip(positions.chunks(11)) {
            let r = self.send_and_wait(pkt, 147, 1, 0, 350, 3)?;
            out.extend(decode_distance(&r, chunk.len())?);
        }
        Ok(out)
    }

    pub fn set_distances(&self, layer: u8, items: &[KeyDistance]) -> Result<(), HidError> {
        for pkt in encode_set_distance_chunks(layer, items) {
            self.send_and_wait(&pkt, 19, 1, 0, 600, 2)?;
        }
        Ok(())
    }

    pub fn get_rt(&self, positions: &[u16]) -> Result<Vec<KeyRapidTrigger>, HidError> {
        let mut out = Vec::with_capacity(positions.len());
        for (pkt, chunk) in encode_get_rt_chunks(positions).iter().zip(positions.chunks(6)) {
            let r = self.send_and_wait(pkt, 153, 1, 0, 300, 3)?;
            out.extend(decode_rt(&r, chunk.len())?);
        }
        Ok(out)
    }

    pub fn set_rt(&self, layer: u8, items: &[KeyRapidTrigger]) -> Result<(), HidError> {
        for pkt in encode_set_rt_chunks(layer, items) {
            self.send_and_wait(&pkt, 25, 1, 0, 600, 2)?;
        }
        Ok(())
    }

    pub fn get_safe_areas(&self, positions: &[u16]) -> Result<Vec<KeySafeArea>, HidError> {
        let mut out = Vec::with_capacity(positions.len());
        for (pkt, chunk) in encode_get_safe_area_chunks(positions).iter().zip(positions.chunks(6)) {
            let r = self.send_and_wait(pkt, 150, 1, 0, 300, 3)?;
            out.extend(decode_safe_area(&r, chunk.len())?);
        }
        Ok(out)
    }

    pub fn set_safe_areas(&self, layer: u8, items: &[KeySafeArea]) -> Result<(), HidError> {
        for pkt in encode_set_safe_area_chunks(layer, items) {
            self.send_and_wait(&pkt, 22, 1, 0, 600, 2)?;
        }
        Ok(())
    }

    pub fn get_key_types(&self, positions: &[u16]) -> Result<Vec<KeySwitchType>, HidError> {
        let mut out = Vec::with_capacity(positions.len());
        for pkt in encode_get_key_type_chunks(positions) {
            let r = self.send_and_wait(&pkt, 149, 1, 0, 300, 3)?;
            out.extend(decode_key_type(&r)?);
        }
        Ok(out)
    }

    pub fn set_key_types(&self, items: &[KeySwitchType]) -> Result<(), HidError> {
        for pkt in encode_set_key_type_chunks(items) {
            self.send_and_wait(&pkt, 21, 1, 0, 600, 2)?;
        }
        Ok(())
    }

    pub fn get_keys(&self, layer: u8, positions: &[u16]) -> Result<Vec<KeyMapping>, HidError> {
        let mut out = Vec::with_capacity(positions.len());
        for (pkt, chunk) in encode_get_keys_chunks(layer, positions).iter().zip(positions.chunks(9)) {
            let r = self.send_and_wait(pkt, 131, 1, 0, 300, 3)?;
            out.extend(decode_keys(&r, chunk.len())?);
        }
        Ok(out)
    }

    pub fn set_keys(&self, layer: u8, mappings: &[KeyMapping]) -> Result<(), HidError> {
        for pkt in encode_set_keys_chunks(layer, mappings) {
            self.send_and_wait(&pkt, 3, 1, 0, 350, 2)?;
        }
        Ok(())
    }

    pub fn reset_layer(&self, layer: u8) -> Result<(), HidError> {
        self.send_and_wait(&encode_reset_layer(layer), 17, 1, 0, 800, 3)?;
        Ok(())
    }

    pub fn sync_macros(&self, macros: &[MacroDef]) -> Result<(), HidError> {
        let pkts = encode_macros(macros);
        let total = pkts.len() as u8;
        for (idx, pkt) in pkts.iter().enumerate() {
            self.send_and_wait(pkt, 5, total, idx as u8, 800, 3)?;
        }
        Ok(())
    }

    pub fn get_advanced_keys(&self, layer: u8) -> Result<Vec<AdvancedKeyConfig>, HidError> {
        let r = self.send_and_wait(&encode_get_adv_positions(layer), 146, 1, 0, 300, 2)?;
        let positions = decode_adv_positions(&r)?;
        let mut result: Vec<AdvancedKeyConfig> = Vec::new();
        let mut seen_socd: Vec<[u16; 2]> = Vec::new();
        for pos in positions {
            if let Ok(resp) = self.send_and_wait(&encode_get_adv_key(layer, pos), 146, 1, 0, 300, 2) {
                if let Some(cfg) = decode_adv_key(&resp)? {
                    if let AdvancedKeyConfig::Socd { mut keys, .. } = cfg {
                        keys.sort();
                        if seen_socd.contains(&keys) {
                            continue;
                        }
                        seen_socd.push(keys);
                    }
                    result.push(cfg);
                }
            }
        }
        Ok(result)
    }

    pub fn set_advanced_key(&self, layer: u8, cfg: &AdvancedKeyConfig) -> Result<(), HidError> {
        self.send_and_wait(&encode_set_adv_key(layer, cfg), 18, 1, 0, 350, 2)?;
        Ok(())
    }

    pub fn delete_advanced_key(&self, layer: u8, pos: u16) -> Result<(), HidError> {
        self.send_and_wait(&encode_delete_adv_key(layer, pos), 18, 1, 0, 350, 2)?;
        Ok(())
    }

    pub fn get_polling_rate(&self) -> Result<PollingRate, HidError> {
        let r = self.send_and_wait(&encode_get_polling_rate(), 132, 1, 0, 300, 3)?;
        Ok(decode_polling_rate(&r)?)
    }

    pub fn set_polling_rate(&self, rate: PollingRate) -> Result<(), HidError> {
        let _ = self.send_and_wait(&encode_set_polling_rate(rate), 4, 1, 0, 400, 1);
        Ok(())
    }

    pub fn get_win_lock(&self) -> Result<bool, HidError> {
        Ok(decode_bool_setting(&self.send_and_wait(&encode_get_win_lock(), 132, 1, 0, 250, 2)?)?)
    }

    pub fn set_win_lock(&self, enabled: bool) -> Result<(), HidError> {
        self.send_and_wait(&encode_set_win_lock(enabled), 4, 1, 0, 250, 2)?;
        Ok(())
    }

    pub fn get_os_mode(&self) -> Result<bool, HidError> {
        Ok(decode_bool_setting(&self.send_and_wait(&encode_get_os_mode(), 132, 1, 0, 250, 2)?)?)
    }

    pub fn set_os_mode(&self, mac_mode: bool) -> Result<(), HidError> {
        self.send_and_wait(&encode_set_os_mode(mac_mode), 4, 1, 0, 250, 2)?;
        Ok(())
    }

    pub fn get_auto_calibrate(&self) -> Result<bool, HidError> {
        Ok(decode_bool_setting(&self.send_and_wait(&encode_get_auto_calibrate(), 132, 1, 0, 250, 2)?)?)
    }

    pub fn set_auto_calibrate(&self, enabled: bool) -> Result<(), HidError> {
        self.send_and_wait(&encode_set_auto_calibrate(enabled), 4, 1, 0, 250, 2)?;
        Ok(())
    }

    pub fn get_debounce(&self) -> Result<bool, HidError> {
        Ok(decode_bool_setting(&self.send_and_wait(&encode_get_debounce(), 132, 1, 0, 250, 2)?)?)
    }

    pub fn set_debounce(&self, enabled: bool) -> Result<(), HidError> {
        self.send_and_wait(&encode_set_debounce(enabled), 4, 1, 0, 250, 2)?;
        Ok(())
    }

    pub fn get_profile_idx(&self) -> Result<u8, HidError> {
        Ok(decode_profile_idx(&self.send_and_wait(&encode_get_profile_idx(), 144, 1, 0, 250, 2)?)?)
    }

    pub fn set_profile_idx(&self, idx: u8) -> Result<(), HidError> {
        self.send_and_wait(&encode_set_profile_idx(idx), 16, 1, 0, 350, 2)?;
        Ok(())
    }

    pub fn get_profile_names(&self) -> Result<Vec<ProfileInfo>, HidError> {
        let mut out = Vec::with_capacity(3);
        for idx in 0..3u8 {
            let name = match self.send_and_wait(&encode_get_profile_name(idx), 154, 1, 0, 250, 2) {
                Ok(r) => decode_profile_name(&r, idx).unwrap_or_else(|_| format!("Профиль {}", idx + 1)),
                Err(_) => format!("Профиль {}", idx + 1),
            };
            out.push(ProfileInfo { index: idx, name });
        }
        Ok(out)
    }

    pub fn set_profile_name(&self, idx: u8, name: &str) -> Result<(), HidError> {
        self.send_and_wait(&encode_set_profile_name(idx, name), 26, 1, 0, 350, 2)?;
        Ok(())
    }

    pub fn factory_reset(&self) -> Result<(), HidError> {
        let _ = self.send_and_wait(&encode_factory_reset(), 6, 1, 0, 800, 1);
        Ok(())
    }

    // ---------------- Live Travel & Calibration ----------------

    pub fn start_travel_mode(&self) -> Result<(), HidError> {
        self.send_and_wait(&encode_travel_start(), 152, 1, 0, 300, 2)?;
        Ok(())
    }

    pub fn send_travel_poll(&self, positions: &[u16]) -> Result<(), HidError> {
        self.send_no_wait(&encode_travel_poll(positions))
    }

    /// Writes a travel poll for up to 9 keys and immediately reads the matching `cmd=152, sub=1` reply
    /// with a tight 8ms timeout in a single short lock acquisition (returns in ~1ms on USB HID).
    pub fn poll_travel_batch(&self, batch: &[u16]) -> Result<Vec<TravelSample>, HidError> {
        let tx = encode_travel_poll(batch);
        let mut buf = [0u8; REPORT_LEN];
        let g = self.inner.lock().map_err(|_| HidError::LockPoisoned)?;
        let dev = g.device.as_ref().ok_or(HidError::NotConnected)?;
        dev.write(&tx)?;
        let deadline = Instant::now() + Duration::from_millis(8);
        while Instant::now() < deadline {
            let rem = deadline
                .saturating_duration_since(Instant::now())
                .as_millis()
                .clamp(1, 8) as i32;
            match dev.read_timeout(&mut buf, rem) {
                Ok(n) if n == REPORT_LEN => {
                    if let Ok(parsed) = parse_report(&buf) {
                        if let Some(samples) = decode_travel_event(&parsed) {
                            return Ok(samples);
                        }
                    }
                }
                Ok(_) => break,
                Err(e) => return Err(HidError::Api(e)),
            }
        }
        Ok(Vec::new())
    }

    pub fn stop_travel_mode(&self) -> Result<(), HidError> {
        let _ = self.send_and_wait(&encode_travel_exit(), 152, 1, 0, 250, 1);
        Ok(())
    }

    pub fn start_calibration_pulse(&self) -> Result<(), HidError> {
        let _ = self.send_and_wait(&encode_calibrate_start(), 148, 1, 0, 250, 1);
        Ok(())
    }

    pub fn stop_calibration(&self) -> Result<(), HidError> {
        let _ = self.send_and_wait(&encode_calibrate_stop(), 148, 1, 0, 350, 1);
        Ok(())
    }

    // ---------------- Full Snapshot ----------------

    pub fn read_full_state(&self) -> Result<KeyboardState, HidError> {
        if !self.is_connected() {
            self.connect()?;
        }

        let uuid = self.get_uuid().unwrap_or(0);
        let usb_name = self
            .inner
            .lock()
            .ok()
            .and_then(|g| g.usb_product_name.clone())
            .filter(|s| !s.trim().is_empty());
        let device_name = lookup_model_by_uuid(uuid)
            .map(|s| s.to_string())
            .or(usb_name)
            .unwrap_or_else(|| "AULA Keyboard".to_string());
        let layout_supported = uuid == HERO_68_HE_UUID || device_name.contains("68");

        let firmware_raw = self.get_firmware().unwrap_or(0);
        let (precision_rt, precision_distance) = self.get_precision().unwrap_or((10, 10));
        let supported_switches = self.get_supported_switches().unwrap_or_else(|_| vec![8]);
        let (adv_global_feature, adv_features) = self
            .get_supported_adv_keys()
            .unwrap_or_else(|_| (1, vec![0, 1, 2, 3, 4, 5]));
        let rhythm_cap = self.get_rhythm_cap().unwrap_or(RhythmCap { main: false, light_box: false });
        let current_profile_idx = self.get_profile_idx().unwrap_or(0);
        let profiles = self.get_profile_names().unwrap_or_else(|_| {
            (0..3)
                .map(|i| ProfileInfo { index: i, name: format!("Профиль {}", i + 1) })
                .collect()
        });
        let polling_rate = self.get_polling_rate().unwrap_or(PollingRate::Hz8000);
        let win_lock = self.get_win_lock().unwrap_or(false);
        let mac_mode = self.get_os_mode().unwrap_or(false);
        let auto_calibrate = self.get_auto_calibrate().unwrap_or(true);
        let debounce_combo = self.get_debounce().unwrap_or(true);
        let main_light = self.get_main_light().unwrap_or_default();
        let side_light = self.get_side_light().unwrap_or_default();

        let positions = all_positions();
        let dist_map: HashMap<u16, KeyDistance> = self
            .get_distances(&positions)
            .unwrap_or_default()
            .into_iter()
            .map(|d| (d.pos, d))
            .collect();
        let rt_map: HashMap<u16, KeyRapidTrigger> = self
            .get_rt(&positions)
            .unwrap_or_default()
            .into_iter()
            .map(|d| (d.pos, d))
            .collect();
        let safe_map: HashMap<u16, KeySafeArea> = self
            .get_safe_areas(&positions)
            .unwrap_or_default()
            .into_iter()
            .map(|d| (d.pos, d))
            .collect();
        let sw_map: HashMap<u16, u8> = self
            .get_key_types(&positions)
            .unwrap_or_default()
            .into_iter()
            .map(|d| (d.pos, d.switch_id))
            .collect();
        let rgb_map: HashMap<u16, Rgb> = self
            .get_custom_light(&positions)
            .unwrap_or_default()
            .into_iter()
            .map(|d| (d.pos, d.color))
            .collect();

        let l0: HashMap<u16, KeyBindingValue> = self
            .get_keys(0, &positions)
            .unwrap_or_default()
            .into_iter()
            .map(|m| (m.pos, m.value))
            .collect();
        let l1: HashMap<u16, KeyBindingValue> = self
            .get_keys(1, &positions)
            .unwrap_or_default()
            .into_iter()
            .map(|m| (m.pos, m.value))
            .collect();
        let l2: HashMap<u16, KeyBindingValue> = self
            .get_keys(2, &positions)
            .unwrap_or_default()
            .into_iter()
            .map(|m| (m.pos, m.value))
            .collect();

        let keys = ARM32_HID_68_LAYOUT
            .iter()
            .map(|def| {
                let d = dist_map.get(&def.pos);
                let rt = rt_map.get(&def.pos);
                let sf = safe_map.get(&def.pos);
                KeyFullState {
                    pos: def.pos,
                    distance: d.map(|x| x.distance).unwrap_or(100),
                    distance_global: d.map(|x| x.is_global).unwrap_or(true),
                    rt_enabled: rt.map(|x| x.enabled).unwrap_or(false),
                    rt_up: rt.map(|x| x.rt_up).unwrap_or(20),
                    rt_down: rt.map(|x| x.rt_down).unwrap_or(20),
                    rt_global: rt.map(|x| x.is_global).unwrap_or(true),
                    safe_up: sf.map(|x| x.up).unwrap_or(5),
                    safe_down: sf.map(|x| x.down).unwrap_or(5),
                    safe_global: sf.map(|x| x.is_global).unwrap_or(true),
                    safe_enabled: sf.map(|x| x.enabled).unwrap_or(true),
                    switch_id: sw_map.get(&def.pos).copied().unwrap_or(8),
                    color: rgb_map.get(&def.pos).copied().unwrap_or(Rgb::new(0, 0, 0)),
                    layer_bindings: [
                        l0.get(&def.pos).copied().unwrap_or(KeyBindingValue::Keycode { code: def.default_win }),
                        l1.get(&def.pos).copied().unwrap_or(KeyBindingValue::Keycode { code: def.default_fn1 }),
                        l2.get(&def.pos).copied().unwrap_or(KeyBindingValue::Keycode { code: def.default_fn2 }),
                    ],
                }
            })
            .collect();

        let advanced_keys = self.get_advanced_keys(0).unwrap_or_default();

        Ok(KeyboardState {
            connected: true,
            device_name,
            layout_supported,
            uuid,
            firmware_raw,
            firmware_version: format_firmware(firmware_raw),
            precision_rt,
            precision_distance,
            supported_switches,
            adv_global_feature,
            adv_features,
            rhythm_cap,
            current_profile_idx,
            profiles,
            polling_rate,
            win_lock,
            mac_mode,
            auto_calibrate,
            debounce_combo,
            main_light,
            side_light,
            keys,
            advanced_keys,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Read-only live probe against the connected AULA HERO 68 HE keyboard. Zero writes!
    #[test]
    #[ignore]
    fn read_only_live_probe() {
        let mgr = HidManager::new();
        mgr.connect().expect("Hero 68 HE must be connected");

        let uuid = mgr.get_uuid().expect("UUID read");
        let fw = mgr.get_firmware().expect("FW read");
        let main = mgr.get_main_light().expect("Main light read");
        let side = mgr.get_side_light().expect("Side light read");
        let poll = mgr.get_polling_rate().expect("Polling rate read");
        let prof = mgr.get_profile_idx().expect("Profile idx read");
        let (prec_rt, prec_d) = mgr.get_precision().expect("Precision read");
        let switches = mgr.get_supported_switches().expect("Switches read");
        let adv = mgr.get_advanced_keys(0).expect("Adv keys read");

        println!("LIVE HERO 68 HE PROBE:");
        println!("  Model: {}", lookup_model_by_uuid(uuid).unwrap_or("Unknown"));
        println!("  UUID: {uuid} (expected {HERO_68_HE_UUID})");
        println!("  FW: {fw} ({})", format_firmware(fw));
        println!("  Precision: rt={prec_rt} dist={prec_d}");
        println!("  Main light: {main:?}");
        println!("  Side light: {side:?}");
        println!("  Polling: {poll:?} ({} Hz)", poll.hz());
        println!("  Profile idx: {prof}");
        println!("  Supported switches: {switches:?}");
        println!("  Advanced keys (layer 0): {adv:?}");

        assert_eq!(uuid, HERO_68_HE_UUID);
    }
}
