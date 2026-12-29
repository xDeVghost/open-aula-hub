mod autostart;
mod game_modes;
mod profiles;

use std::fs;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::thread;
use std::time::Duration;

use aula_hid::HidManager;
use aula_protocol::*;
use game_modes::{
    apply_game_mode, capture_profile_backup, clear_profile_backup, default_game_modes,
    evaluate_watcher_step, list_running_processes, load_app_settings, load_profile_backup,
    plan_watcher_activation, restore_profile_backup, save_app_settings_to_disk,
    save_profile_backup, AppSettings, BackupInfo, GameModeAction, GameModePreset,
    WatcherActiveSession, WatcherDecision, WatcherPrepStep, WatcherRestoreTarget,
};
use profiles::{
    build_blank_profile, load_saved_profiles, remove_saved_profile_from_list,
    rename_saved_profile_in_list, replace_saved_profile_with_blank_in_list,
    save_saved_profiles_to_disk, snapshot_from_keyboard_state, upsert_saved_profile_in_list,
    ExportedProfile, SavedProfile,
};
use serde::Serialize;
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, RunEvent, State, WindowEvent};
use tokio::sync::Mutex;

#[derive(Debug, Clone, Serialize)]
pub struct LightingSnapshot {
    pub main_light: MainLightConfig,
    pub side_light: SideLightConfig,
}

#[derive(Debug, Clone, Serialize)]
pub struct RemoveSlotResult {
    pub state: KeyboardState,
    pub settings: AppSettings,
}

#[derive(Debug, Clone, Serialize)]
pub struct GameModeChangedEvent {
    pub mode_id: String,
    pub mode_name: String,
    pub matched_process: Option<String>,
    pub state: KeyboardState,
}

pub struct AppState {
    hid: HidManager,
    settings: Arc<Mutex<AppSettings>>,
    auto_mode_enabled: Arc<AtomicBool>,
    minimize_to_tray: Arc<AtomicBool>,
    force_quit: Arc<AtomicBool>,
    watcher_session: Arc<std::sync::Mutex<Option<WatcherActiveSession>>>,
    precision_um: Arc<std::sync::atomic::AtomicU16>,
    travel_running: Arc<AtomicBool>,
    calibrate_running: Arc<AtomicBool>,
    watcher_stop: Arc<AtomicBool>,
}

impl AppState {
    fn new() -> Self {
        let initial_settings = load_app_settings();
        let initial_auto = initial_settings.auto_game_mode_enabled;
        let initial_tray = initial_settings.minimize_to_tray;
        Self {
            hid: HidManager::new(),
            settings: Arc::new(Mutex::new(initial_settings)),
            auto_mode_enabled: Arc::new(AtomicBool::new(initial_auto)),
            minimize_to_tray: Arc::new(AtomicBool::new(initial_tray)),
            force_quit: Arc::new(AtomicBool::new(false)),
            watcher_session: Arc::new(std::sync::Mutex::new(None)),
            precision_um: Arc::new(std::sync::atomic::AtomicU16::new(10)),
            travel_running: Arc::new(AtomicBool::new(false)),
            calibrate_running: Arc::new(AtomicBool::new(false)),
            watcher_stop: Arc::new(AtomicBool::new(false)),
        }
    }

    fn stop_monitors_sync(&self) {
        self.watcher_stop.store(true, Ordering::SeqCst);
        self.travel_running.store(false, Ordering::SeqCst);
        self.calibrate_running.store(false, Ordering::SeqCst);
        if self.hid.is_connected() {
            let _ = self.hid.stop_travel_mode();
            let _ = self.hid.stop_calibration();
        }
    }
}

fn macros_file_path() -> PathBuf {
    let base = dirs::config_dir().unwrap_or_else(|| PathBuf::from("."));
    let dir = base.join("AulaHero68HE");
    let _ = fs::create_dir_all(&dir);
    dir.join("macros.json")
}

fn load_macros_from_disk() -> Vec<MacroDef> {
    let path = macros_file_path();
    fs::read_to_string(path)
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default()
}

fn save_macros_to_disk(macros: &[MacroDef]) -> Result<(), String> {
    let path = macros_file_path();
    let json = serde_json::to_string_pretty(macros).map_err(|e| e.to_string())?;
    fs::write(path, json).map_err(|e| format!("Не удалось сохранить макросы: {e}"))
}

// ---------------- Static Metadata Commands ----------------

#[tauri::command]
fn get_layout_metadata() -> serde_json::Value {
    serde_json::json!({
        "keys": ARM32_HID_68_LAYOUT,
        "width_u": LAYOUT_WIDTH_U,
        "height_u": LAYOUT_HEIGHT_U,
        "switches": SWITCH_CATALOG,
        "keycodes": KEYCODE_CATALOG,
        "macro_scancodes": MACRO_SCANCODES.iter().map(|s| s.name).collect::<Vec<_>>(),
    })
}

// ---------------- Connection & State Sync ----------------

#[tauri::command]
async fn connect_and_sync(state: State<'_, AppState>) -> Result<KeyboardState, String> {
    let hid = state.hid.clone();
    let kb_state = tokio::task::spawn_blocking(move || {
        hid.disconnect();
        hid.connect().map_err(|e| e.to_string())?;
        hid.read_full_state().map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())??;

    state
        .precision_um
        .store(kb_state.precision_distance.max(1), Ordering::SeqCst);
    Ok(kb_state)
}

#[tauri::command]
fn is_connected(state: State<'_, AppState>) -> bool {
    state.hid.is_connected()
}

// ---------------- Lighting ----------------

#[tauri::command]
async fn read_lighting_state(state: State<'_, AppState>) -> Result<LightingSnapshot, String> {
    if !state.hid.is_connected()
        || state.travel_running.load(Ordering::SeqCst)
        || state.calibrate_running.load(Ordering::SeqCst)
    {
        return Err("Чтение подсветки недоступно в текущем состоянии".to_string());
    }
    let hid = state.hid.clone();
    tokio::task::spawn_blocking(move || {
        let main_light = hid.get_main_light().map_err(|e| e.to_string())?;
        let side_light = hid.get_side_light().map_err(|e| e.to_string())?;
        Ok(LightingSnapshot { main_light, side_light })
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn set_main_light(state: State<'_, AppState>, cfg: MainLightConfig) -> Result<(), String> {
    let hid = state.hid.clone();
    tokio::task::spawn_blocking(move || hid.set_main_light(&cfg).map_err(|e| e.to_string()))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn set_side_light(state: State<'_, AppState>, cfg: SideLightConfig) -> Result<(), String> {
    let hid = state.hid.clone();
    tokio::task::spawn_blocking(move || hid.set_side_light(&cfg).map_err(|e| e.to_string()))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn set_custom_light(state: State<'_, AppState>, colors: Vec<KeyRgb>) -> Result<(), String> {
    let hid = state.hid.clone();
    tokio::task::spawn_blocking(move || hid.set_custom_light(&colors).map_err(|e| e.to_string()))
        .await
        .map_err(|e| e.to_string())?
}

// ---------------- Magnetic Actuation, RT, Deadzones, Switches ----------------

#[tauri::command]
async fn set_distances(state: State<'_, AppState>, items: Vec<KeyDistance>) -> Result<(), String> {
    let hid = state.hid.clone();
    tokio::task::spawn_blocking(move || hid.set_distances(0, &items).map_err(|e| e.to_string()))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn set_rt(state: State<'_, AppState>, items: Vec<KeyRapidTrigger>) -> Result<(), String> {
    let hid = state.hid.clone();
    tokio::task::spawn_blocking(move || hid.set_rt(0, &items).map_err(|e| e.to_string()))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn set_safe_areas(state: State<'_, AppState>, items: Vec<KeySafeArea>) -> Result<(), String> {
    let hid = state.hid.clone();
    tokio::task::spawn_blocking(move || hid.set_safe_areas(0, &items).map_err(|e| e.to_string()))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn set_key_types(state: State<'_, AppState>, items: Vec<KeySwitchType>) -> Result<(), String> {
    let hid = state.hid.clone();
    tokio::task::spawn_blocking(move || hid.set_key_types(&items).map_err(|e| e.to_string()))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn start_travel_test(app: AppHandle, state: State<'_, AppState>) -> Result<(), String> {
    if state.travel_running.load(Ordering::SeqCst) {
        return Ok(());
    }
    state.calibrate_running.store(false, Ordering::SeqCst);
    let hid = state.hid.clone();
    let flag = state.travel_running.clone();
    flag.store(true, Ordering::SeqCst);

    let app_cb = app.clone();
    hid.set_travel_callback(Some(Arc::new(move |samples| {
        let _ = app_cb.emit("travel:update", samples);
    })));

    let hid_start = hid.clone();
    tokio::task::spawn_blocking(move || hid_start.start_travel_mode().map_err(|e| e.to_string()))
        .await
        .map_err(|e| e.to_string())??;

    // Verified on live Hero 68 HE (v8.00): 9 keys per batch = 54 bytes <= 56 max (8 batches cover all 68 keys).
    // Poll every batch back-to-back with tight 8ms read timeout and emit one batched frame per full scan.
    let positions = all_positions();
    let app_emit = app.clone();
    thread::spawn(move || {
        use std::collections::HashMap;
        let batches: Vec<Vec<u16>> = positions.chunks(9).map(|c| c.to_vec()).collect();
        let mut last_state: HashMap<u16, (u16, bool)> = HashMap::with_capacity(positions.len());
        let mut last_heartbeat = std::time::Instant::now();

        while flag.load(Ordering::SeqCst) {
            let mut frame: Vec<TravelSample> = Vec::with_capacity(positions.len());
            let mut changed = false;
            for batch in &batches {
                if !flag.load(Ordering::SeqCst) {
                    break;
                }
                if let Ok(samples) = hid.poll_travel_batch(batch) {
                    for s in samples {
                        let key_sig = (s.distance, s.pressed);
                        if last_state.get(&s.pos) != Some(&key_sig) {
                            last_state.insert(s.pos, key_sig);
                            changed = true;
                        }
                        frame.push(s);
                    }
                }
            }
            if !frame.is_empty()
                && (changed || last_heartbeat.elapsed() >= Duration::from_millis(100))
            {
                let _ = app_emit.emit("travel:update", frame);
                last_heartbeat = std::time::Instant::now();
            }
            thread::sleep(Duration::from_millis(2));
        }
        hid.set_travel_callback(None);
        let _ = hid.stop_travel_mode();
    });

    Ok(())
}

#[tauri::command]
fn stop_travel_test(state: State<'_, AppState>) {
    state.travel_running.store(false, Ordering::SeqCst);
}

#[tauri::command]
async fn start_calibration(app: AppHandle, state: State<'_, AppState>) -> Result<(), String> {
    if state.calibrate_running.load(Ordering::SeqCst) {
        return Ok(());
    }
    state.travel_running.store(false, Ordering::SeqCst);
    let hid = state.hid.clone();
    let flag = state.calibrate_running.clone();
    flag.store(true, Ordering::SeqCst);

    let app_cb = app.clone();
    hid.set_calibrate_callback(Some(Arc::new(move |samples| {
        let _ = app_cb.emit("calibrate:update", samples);
    })));

    thread::spawn(move || {
        let mut last_pulse = std::time::Instant::now() - Duration::from_secs(2);
        while flag.load(Ordering::SeqCst) {
            if last_pulse.elapsed() >= Duration::from_millis(900) {
                let _ = hid.start_calibration_pulse();
                last_pulse = std::time::Instant::now();
            }
            let _ = hid.poll_events(40);
            thread::sleep(Duration::from_millis(16));
        }
        hid.set_calibrate_callback(None);
        let _ = hid.stop_calibration();
    });

    Ok(())
}

#[tauri::command]
fn stop_calibration(state: State<'_, AppState>) {
    state.calibrate_running.store(false, Ordering::SeqCst);
}

// ---------------- Keymaps & Macros ----------------

#[tauri::command]
async fn set_keys(
    state: State<'_, AppState>,
    layer: u8,
    mappings: Vec<KeyMapping>,
) -> Result<(), String> {
    let hid = state.hid.clone();
    tokio::task::spawn_blocking(move || hid.set_keys(layer, &mappings).map_err(|e| e.to_string()))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn reset_layer(state: State<'_, AppState>, layer: u8) -> Result<(), String> {
    let hid = state.hid.clone();
    tokio::task::spawn_blocking(move || hid.reset_layer(layer).map_err(|e| e.to_string()))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
fn load_macros() -> Vec<MacroDef> {
    load_macros_from_disk()
}

#[tauri::command]
async fn save_and_sync_macros(
    state: State<'_, AppState>,
    macros: Vec<MacroDef>,
    sync_to_device: bool,
) -> Result<(), String> {
    save_macros_to_disk(&macros)?;
    if sync_to_device && state.hid.is_connected() {
        let hid = state.hid.clone();
        tokio::task::spawn_blocking(move || hid.sync_macros(&macros).map_err(|e| e.to_string()))
            .await
            .map_err(|e| e.to_string())??;
    }
    Ok(())
}

// ---------------- Advanced HE Keys ----------------

#[tauri::command]
async fn set_advanced_key(
    state: State<'_, AppState>,
    layer: u8,
    cfg: AdvancedKeyConfig,
) -> Result<(), String> {
    let hid = state.hid.clone();
    tokio::task::spawn_blocking(move || hid.set_advanced_key(layer, &cfg).map_err(|e| e.to_string()))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn delete_advanced_key(
    state: State<'_, AppState>,
    layer: u8,
    positions: Vec<u16>,
) -> Result<(), String> {
    let hid = state.hid.clone();
    tokio::task::spawn_blocking(move || {
        for pos in positions {
            hid.delete_advanced_key(layer, pos).map_err(|e| e.to_string())?;
        }
        Ok(())
    })
    .await
    .map_err(|e| e.to_string())?
}

// ---------------- Keyboard Settings & Profiles ----------------

#[tauri::command]
async fn set_polling_rate(state: State<'_, AppState>, rate: PollingRate) -> Result<(), String> {
    let hid = state.hid.clone();
    tokio::task::spawn_blocking(move || hid.set_polling_rate(rate).map_err(|e| e.to_string()))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn set_win_lock(state: State<'_, AppState>, enabled: bool) -> Result<(), String> {
    let hid = state.hid.clone();
    tokio::task::spawn_blocking(move || hid.set_win_lock(enabled).map_err(|e| e.to_string()))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn set_os_mode(state: State<'_, AppState>, mac_mode: bool) -> Result<(), String> {
    let hid = state.hid.clone();
    tokio::task::spawn_blocking(move || hid.set_os_mode(mac_mode).map_err(|e| e.to_string()))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn set_auto_calibrate(state: State<'_, AppState>, enabled: bool) -> Result<(), String> {
    let hid = state.hid.clone();
    tokio::task::spawn_blocking(move || hid.set_auto_calibrate(enabled).map_err(|e| e.to_string()))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn set_debounce(state: State<'_, AppState>, enabled: bool) -> Result<(), String> {
    let hid = state.hid.clone();
    tokio::task::spawn_blocking(move || hid.set_debounce(enabled).map_err(|e| e.to_string()))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn switch_profile(state: State<'_, AppState>, idx: u8) -> Result<KeyboardState, String> {
    let hid = state.hid.clone();
    let kb_state = tokio::task::spawn_blocking(move || {
        hid.set_profile_idx(idx).map_err(|e| e.to_string())?;
        thread::sleep(Duration::from_millis(120));
        hid.read_full_state().map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())??;
    state
        .precision_um
        .store(kb_state.precision_distance.max(1), Ordering::SeqCst);
    // Clear stale game-mode highlight on manual onboard profile switch
    {
        let mut s = state.settings.lock().await;
        if !s.active_mode_id.is_empty() {
            s.active_mode_id.clear();
            let _ = save_app_settings_to_disk(&s);
        }
    }
    if !state.auto_mode_enabled.load(Ordering::SeqCst) {
        if let Ok(mut ws) = state.watcher_session.lock() {
            *ws = None;
        }
    }
    Ok(kb_state)
}

#[tauri::command]
async fn rename_profile(state: State<'_, AppState>, idx: u8, name: String) -> Result<(), String> {
    let hid = state.hid.clone();
    tokio::task::spawn_blocking(move || hid.set_profile_name(idx, &name).map_err(|e| e.to_string()))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn reset_active_profile_slot(
    state: State<'_, AppState>,
    idx: u8,
) -> Result<KeyboardState, String> {
    let hid = state.hid.clone();
    let precision = state.precision_um.load(Ordering::SeqCst).max(1);
    let mut office = default_game_modes()
        .into_iter()
        .find(|m| m.is_default_office)
        .unwrap();
    // Explicitly apply neutral 1.8mm distances/RT/deadzones to slot `idx` instead of switching back to slot 0
    office.action_type = GameModeAction::ApplyPreset;

    let kb_state = tokio::task::spawn_blocking(move || {
        let _ = hid.set_profile_idx(idx);
        thread::sleep(Duration::from_millis(100));
        for layer in 0..3u8 {
            let _ = hid.reset_layer(layer);
        }
        if let Ok(advs) = hid.get_advanced_keys(0) {
            for adv in advs {
                match adv {
                    AdvancedKeyConfig::Socd { keys, .. } => {
                        let _ = hid.delete_advanced_key(0, keys[0]);
                        let _ = hid.delete_advanced_key(0, keys[1]);
                    }
                    AdvancedKeyConfig::Tgl { pos, .. }
                    | AdvancedKeyConfig::Mt { pos, .. }
                    | AdvancedKeyConfig::Dks { pos, .. }
                    | AdvancedKeyConfig::Mpt { pos, .. }
                    | AdvancedKeyConfig::End { pos, .. } => {
                        let _ = hid.delete_advanced_key(0, pos);
                    }
                }
            }
        }
        let _ = apply_game_mode(&hid, &office, precision);
        let _ = hid.set_profile_name(idx, &format!("Профиль {}", idx + 1));
        hid.read_full_state().map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())??;

    Ok(kb_state)
}

#[tauri::command]
async fn factory_reset(state: State<'_, AppState>) -> Result<KeyboardState, String> {
    state.travel_running.store(false, Ordering::SeqCst);
    state.calibrate_running.store(false, Ordering::SeqCst);
    let hid = state.hid.clone();
    tokio::task::spawn_blocking(move || {
        hid.factory_reset().map_err(|e| e.to_string())?;
        thread::sleep(Duration::from_millis(600));
        hid.disconnect();
        hid.connect().map_err(|e| e.to_string())?;
        hid.read_full_state().map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

fn apply_exported_profile_to_hid(
    hid: &HidManager,
    profile: &ExportedProfile,
    apply_polling_rate: bool,
) -> Result<(), String> {
    let _ = hid.set_win_lock(profile.win_lock);
    let _ = hid.set_os_mode(profile.mac_mode);
    let _ = hid.set_auto_calibrate(profile.auto_calibrate);
    let _ = hid.set_debounce(profile.debounce_combo);
    let _ = hid.set_main_light(&profile.main_light);
    let _ = hid.set_side_light(&profile.side_light);

    let dists: Vec<KeyDistance> = profile
        .keys
        .iter()
        .map(|k| KeyDistance { pos: k.pos, distance: k.distance, is_global: k.distance_global })
        .collect();
    let rts: Vec<KeyRapidTrigger> = profile
        .keys
        .iter()
        .map(|k| KeyRapidTrigger {
            pos: k.pos,
            enabled: k.rt_enabled,
            rt_up: k.rt_up,
            rt_down: k.rt_down,
            is_global: k.rt_global,
        })
        .collect();
    let safes: Vec<KeySafeArea> = profile
        .keys
        .iter()
        .map(|k| KeySafeArea {
            pos: k.pos,
            up: k.safe_up,
            down: k.safe_down,
            is_global: k.safe_global,
            enabled: k.safe_enabled,
        })
        .collect();
    let sws: Vec<KeySwitchType> = profile
        .keys
        .iter()
        .map(|k| KeySwitchType { pos: k.pos, switch_id: k.switch_id })
        .collect();
    let rgbs: Vec<KeyRgb> = profile
        .keys
        .iter()
        .map(|k| KeyRgb { pos: k.pos, color: k.color })
        .collect();

    let _ = hid.set_key_types(&sws);
    let _ = hid.set_distances(0, &dists);
    let _ = hid.set_rt(0, &rts);
    let _ = hid.set_safe_areas(0, &safes);
    let _ = hid.set_custom_light(&rgbs);

    if !profile.macros.is_empty() {
        let _ = save_macros_to_disk(&profile.macros);
        let _ = hid.sync_macros(&profile.macros);
    }

    for layer in 0..3u8 {
        let maps: Vec<KeyMapping> = profile
            .keys
            .iter()
            .map(|k| KeyMapping { pos: k.pos, value: k.layer_bindings[layer as usize] })
            .collect();
        let _ = hid.set_keys(layer, &maps);
    }

    // Clear existing advanced keys on layer 0 before writing the target profile's set
    if let Ok(existing_adv) = hid.get_advanced_keys(0) {
        for adv in existing_adv {
            match adv {
                AdvancedKeyConfig::Socd { keys, .. } => {
                    let _ = hid.delete_advanced_key(0, keys[0]);
                    let _ = hid.delete_advanced_key(0, keys[1]);
                }
                AdvancedKeyConfig::Tgl { pos, .. }
                | AdvancedKeyConfig::Mt { pos, .. }
                | AdvancedKeyConfig::Dks { pos, .. }
                | AdvancedKeyConfig::Mpt { pos, .. }
                | AdvancedKeyConfig::End { pos, .. } => {
                    let _ = hid.delete_advanced_key(0, pos);
                }
            }
        }
    }

    for adv in &profile.advanced_keys {
        let _ = hid.set_advanced_key(0, adv);
    }

    if apply_polling_rate {
        let _ = hid.set_polling_rate(profile.polling_rate);
    }
    Ok(())
}

#[tauri::command]
async fn apply_imported_profile(
    state: State<'_, AppState>,
    profile: ExportedProfile,
) -> Result<KeyboardState, String> {
    let hid = state.hid.clone();
    let kb_state = tokio::task::spawn_blocking(move || {
        apply_exported_profile_to_hid(&hid, &profile, true)?;
        thread::sleep(Duration::from_millis(300));
        hid.read_full_state().map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())??;

    Ok(kb_state)
}

#[tauri::command]
fn list_saved_profiles() -> Vec<SavedProfile> {
    load_saved_profiles()
}

#[tauri::command]
fn save_pc_profile(saved: SavedProfile) -> Result<Vec<SavedProfile>, String> {
    let updated = upsert_saved_profile_in_list(load_saved_profiles(), saved);
    save_saved_profiles_to_disk(&updated)?;
    Ok(updated)
}

#[tauri::command]
fn delete_pc_profile(id: String) -> Result<Vec<SavedProfile>, String> {
    let updated = remove_saved_profile_from_list(load_saved_profiles(), &id);
    save_saved_profiles_to_disk(&updated)?;
    Ok(updated)
}

async fn unhide_profile_slot(state: &State<'_, AppState>, slot: u8) {
    let mut s = state.settings.lock().await;
    if s.hidden_profiles.contains(&slot) {
        s.hidden_profiles.retain(|&p| p != slot);
        let _ = save_app_settings_to_disk(&s);
    }
}

#[tauri::command]
fn rename_pc_profile(id: String, name: String) -> Result<Vec<SavedProfile>, String> {
    let updated = rename_saved_profile_in_list(load_saved_profiles(), &id, &name)?;
    save_saved_profiles_to_disk(&updated)?;
    Ok(updated)
}

#[tauri::command]
fn replace_pc_profile_with_blank(
    id: String,
    model: String,
    polling_rate: PollingRate,
) -> Result<Vec<SavedProfile>, String> {
    let updated =
        replace_saved_profile_with_blank_in_list(load_saved_profiles(), &id, &model, polling_rate)?;
    save_saved_profiles_to_disk(&updated)?;
    Ok(updated)
}

#[tauri::command]
async fn apply_pc_profile(
    state: State<'_, AppState>,
    id: String,
    target_slot: Option<u8>,
) -> Result<KeyboardState, String> {
    let saved = load_saved_profiles()
        .into_iter()
        .find(|p| p.id == id)
        .ok_or_else(|| "Сохранённый профиль не найден".to_string())?;
    let hid = state.hid.clone();
    let target_name = saved.name.clone();
    let profile = saved.profile;
    let forced_slot = target_slot.map(|s| s.min(2));
    let kb_state = tokio::task::spawn_blocking(move || {
        let cur_idx = hid.get_profile_idx().unwrap_or(0).min(2);
        let dst_idx = forced_slot.unwrap_or(cur_idx);
        if cur_idx != dst_idx {
            hid.set_profile_idx(dst_idx).map_err(|e| e.to_string())?;
            thread::sleep(Duration::from_millis(120));
        }
        apply_exported_profile_to_hid(&hid, &profile, false)?;
        let _ = hid.set_profile_name(dst_idx, &target_name);
        thread::sleep(Duration::from_millis(120));
        hid.read_full_state().map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())??;

    if let Some(dst) = forced_slot {
        unhide_profile_slot(&state, dst).await;
    }
    state
        .precision_um
        .store(kb_state.precision_distance.max(1), Ordering::SeqCst);
    {
        let mut s = state.settings.lock().await;
        if !s.active_mode_id.is_empty() {
            s.active_mode_id.clear();
            let _ = save_app_settings_to_disk(&s);
        }
    }
    Ok(kb_state)
}

#[tauri::command]
async fn remove_onboard_profile_slot(
    state: State<'_, AppState>,
    idx: u8,
) -> Result<RemoveSlotResult, String> {
    let slot = idx.min(2);
    let fallback_slot: u8 = {
        let s = state.settings.lock().await;
        let remaining: Vec<u8> = (0..3u8)
            .filter(|&p| p != slot && !s.hidden_profiles.contains(&p))
            .collect();
        if remaining.is_empty() {
            return Err("Нельзя убрать последний оставшийся слот памяти клавиатуры.".to_string());
        }
        remaining[0]
    };

    let hid = state.hid.clone();
    let kb_state = tokio::task::spawn_blocking(move || {
        let prev_idx = hid.get_profile_idx().unwrap_or(fallback_slot).min(2);
        let cur_rate = hid.get_polling_rate().unwrap_or(PollingRate::Hz8000);
        if prev_idx != slot {
            hid.set_profile_idx(slot).map_err(|e| e.to_string())?;
            thread::sleep(Duration::from_millis(120));
        }

        // Clear the slot completely on hardware to a clean free state
        let blank_name = format!("Свободный слот {}", slot + 1);
        let blank = build_blank_profile(&blank_name, "AULA HERO 68 HE", cur_rate);
        apply_exported_profile_to_hid(&hid, &blank, false)?;
        let _ = hid.set_profile_name(slot, &blank_name);

        let end_slot = if prev_idx == slot { fallback_slot } else { prev_idx };
        if end_slot != slot {
            hid.set_profile_idx(end_slot).map_err(|e| e.to_string())?;
            thread::sleep(Duration::from_millis(120));
        }
        hid.read_full_state().map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())??;

    let updated_settings = {
        let mut s = state.settings.lock().await;
        if !s.hidden_profiles.contains(&slot) {
            s.hidden_profiles.push(slot);
        }
        s.hidden_profiles.retain(|&p| p <= 2);
        s.hidden_profiles.sort();
        s.hidden_profiles.dedup();
        if s.hidden_profiles.len() >= 3 {
            s.hidden_profiles.retain(|&p| p != fallback_slot);
        }
        s.active_mode_id.clear();
        save_app_settings_to_disk(&s)?;
        s.clone()
    };

    state
        .precision_um
        .store(kb_state.precision_distance.max(1), Ordering::SeqCst);
    Ok(RemoveSlotResult {
        state: kb_state,
        settings: updated_settings,
    })
}

#[tauri::command]
async fn duplicate_onboard_profile(
    state: State<'_, AppState>,
    source_idx: u8,
    target_idx: u8,
    new_name: String,
) -> Result<KeyboardState, String> {
    let src = source_idx.min(2);
    let dst = target_idx.min(2);
    let clean_name = {
        let t = new_name.trim();
        if t.is_empty() { format!("Профиль {}", dst + 1) } else { t.to_string() }
    };
    let hid = state.hid.clone();
    let macros = load_macros_from_disk();
    let name_for_hw = clean_name.clone();
    let kb_state = tokio::task::spawn_blocking(move || {
        let cur = hid.get_profile_idx().unwrap_or(0).min(2);
        if cur != src {
            hid.set_profile_idx(src).map_err(|e| e.to_string())?;
            thread::sleep(Duration::from_millis(120));
        }
        let src_state = hid.read_full_state().map_err(|e| e.to_string())?;
        let snap = snapshot_from_keyboard_state(&src_state, &name_for_hw, macros);

        if src != dst {
            hid.set_profile_idx(dst).map_err(|e| e.to_string())?;
            thread::sleep(Duration::from_millis(120));
        }
        apply_exported_profile_to_hid(&hid, &snap, false)?;
        let _ = hid.set_profile_name(dst, &name_for_hw);
        thread::sleep(Duration::from_millis(120));
        hid.read_full_state().map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())??;

    unhide_profile_slot(&state, dst).await;
    Ok(kb_state)
}

#[tauri::command]
async fn create_new_onboard_profile(
    state: State<'_, AppState>,
    target_idx: u8,
    new_name: String,
) -> Result<KeyboardState, String> {
    let dst = target_idx.min(2);
    let clean_name = {
        let t = new_name.trim();
        if t.is_empty() { format!("Профиль {}", dst + 1) } else { t.to_string() }
    };
    let hid = state.hid.clone();
    let name_for_hw = clean_name.clone();
    let kb_state = tokio::task::spawn_blocking(move || {
        let cur_rate = hid.get_polling_rate().unwrap_or(PollingRate::Hz8000);
        let cur_idx = hid.get_profile_idx().unwrap_or(0).min(2);
        if cur_idx != dst {
            hid.set_profile_idx(dst).map_err(|e| e.to_string())?;
            thread::sleep(Duration::from_millis(120));
        }
        let blank = build_blank_profile(&name_for_hw, "AULA HERO 68 HE", cur_rate);
        apply_exported_profile_to_hid(&hid, &blank, false)?;
        let _ = hid.set_profile_name(dst, &name_for_hw);
        thread::sleep(Duration::from_millis(120));
        hid.read_full_state().map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())??;

    unhide_profile_slot(&state, dst).await;
    Ok(kb_state)
}

// ---------------- Autostart ----------------

#[tauri::command]
fn get_autostart_enabled() -> bool {
    autostart::is_autostart_enabled()
}

#[tauri::command]
fn set_autostart_enabled(enabled: bool) -> Result<bool, String> {
    autostart::set_autostart_enabled(enabled)
}

// ---------------- App Settings & Auto Game Modes ----------------

#[tauri::command]
async fn get_app_settings(state: State<'_, AppState>) -> Result<AppSettings, String> {
    Ok(state.settings.lock().await.clone())
}

#[tauri::command]
async fn save_app_settings(
    state: State<'_, AppState>,
    settings: AppSettings,
) -> Result<AppSettings, String> {
    let mut sanitized = settings;
    sanitized.hidden_profiles.retain(|&p| p <= 2);
    sanitized.hidden_profiles.sort();
    sanitized.hidden_profiles.dedup();
    if sanitized.hidden_profiles.len() >= 3 {
        sanitized.hidden_profiles.truncate(2);
    }
    let auto_on = sanitized.auto_game_mode_enabled;
    state.minimize_to_tray.store(sanitized.minimize_to_tray, Ordering::SeqCst);
    let prev_auto = state.auto_mode_enabled.swap(auto_on, Ordering::SeqCst);
    if !auto_on {
        if let Ok(mut ws) = state.watcher_session.lock() {
            *ws = None;
        }
        if prev_auto {
            sanitized.active_mode_id.clear();
        }
    } else if !prev_auto {
        // Freshly armed: clear any stale manual/previous active_mode_id until watcher actually detects a game
        let has_watcher_sess = state
            .watcher_session
            .lock()
            .ok()
            .map(|g| g.is_some())
            .unwrap_or(false);
        if !has_watcher_sess {
            sanitized.active_mode_id.clear();
        }
    }
    save_app_settings_to_disk(&sanitized)?;
    *state.settings.lock().await = sanitized.clone();
    Ok(sanitized)
}

#[tauri::command]
fn get_profile_backup_info() -> Option<BackupInfo> {
    load_profile_backup().map(|b| BackupInfo::from(&b))
}

#[tauri::command]
async fn restore_profile_backup_now(state: State<'_, AppState>) -> Result<KeyboardState, String> {
    let backup = load_profile_backup()
        .ok_or_else(|| "Резервная копия исходного профиля не найдена".to_string())?;
    let hid = state.hid.clone();
    let kb_state = tokio::task::spawn_blocking(move || {
        restore_profile_backup(&hid, &backup)?;
        clear_profile_backup();
        hid.read_full_state().map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())??;

    {
        let mut s = state.settings.lock().await;
        s.active_mode_id.clear();
        let _ = save_app_settings_to_disk(&s);
    }
    if let Ok(mut ws) = state.watcher_session.lock() {
        *ws = None;
    }
    Ok(kb_state)
}

#[tauri::command]
async fn apply_game_mode_now(
    state: State<'_, AppState>,
    mode_id: String,
) -> Result<KeyboardState, String> {
    let preset: GameModePreset = {
        let s = state.settings.lock().await;
        s.game_modes
            .iter()
            .find(|m| m.id == mode_id)
            .cloned()
            .ok_or_else(|| "Режим не найден".to_string())?
    };

    let preset_id = preset.id.clone();
    let hid = state.hid.clone();
    let precision = state.precision_um.load(Ordering::SeqCst).max(1);
    let hid_apply = hid.clone();
    tokio::task::spawn_blocking(move || {
        let mut created_fresh_backup = false;
        // For preset overwrites, REQUIRE lossless backup capture before writing (never silently overwrite!)
        if preset.action_type == GameModeAction::ApplyPreset && load_profile_backup().is_none() {
            let backup = capture_profile_backup(&hid_apply, &preset.name)
                .map_err(|e| format!("Не удалось создать резервную копию профиля перед записью: {e}"))?;
            save_profile_backup(&backup)?;
            created_fresh_backup = true;
        }
        if let Err(e) = apply_game_mode(&hid_apply, &preset, precision) {
            // Roll back freshly created backup so failed HID apply never leaves an orphaned backup file
            if created_fresh_backup {
                clear_profile_backup();
            }
            return Err(e);
        }
        Ok(())
    })
    .await
    .map_err(|e| e.to_string())??;

    // Persist active_mode_id immediately after HID apply succeeds (even if subsequent read_full_state fails)
    {
        let mut s = state.settings.lock().await;
        s.active_mode_id = preset_id;
        let _ = save_app_settings_to_disk(&s);
    }

    let kb_state = tokio::task::spawn_blocking(move || {
        hid.read_full_state().map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())??;

    Ok(kb_state)
}

#[tauri::command]
async fn get_running_processes() -> Result<Vec<String>, String> {
    tokio::task::spawn_blocking(list_running_processes)
        .await
        .map_err(|e| e.to_string())
}

fn spawn_game_mode_watcher(app: AppHandle) {
    let state = app.state::<AppState>();
    let hid = state.hid.clone();
    let settings_arc = state.settings.clone();
    let auto_flag = state.auto_mode_enabled.clone();
    let session_arc = state.watcher_session.clone();
    let precision_arc = state.precision_um.clone();
    let travel_flag = state.travel_running.clone();
    let cal_flag = state.calibrate_running.clone();
    let stop_flag = state.watcher_stop.clone();

    thread::spawn(move || {
        while !stop_flag.load(Ordering::SeqCst) {
            thread::sleep(Duration::from_secs(2));
            if stop_flag.load(Ordering::SeqCst) {
                break;
            }
            // Strict fast guard: if toggle is OFF, NEVER scan or touch HID!
            if !auto_flag.load(Ordering::SeqCst)
                || !hid.is_connected()
                || travel_flag.load(Ordering::SeqCst)
                || cal_flag.load(Ordering::SeqCst)
            {
                continue;
            }

            let snapshot = settings_arc.blocking_lock().clone();
            if !snapshot.auto_game_mode_enabled || !auto_flag.load(Ordering::SeqCst) {
                continue;
            }

            let procs = list_running_processes();
            let active_id = session_arc
                .lock()
                .ok()
                .and_then(|g| g.as_ref().map(|s| s.mode_id.clone()));

            let decision = evaluate_watcher_step(&snapshot, &procs, active_id.as_deref());

            // Double-check atomic toggle right before ANY HID write (prevents TOCTOU race!)
            if !auto_flag.load(Ordering::SeqCst) {
                continue;
            }

            match decision {
                WatcherDecision::NoOp => {}
                WatcherDecision::ActivateGame { mode_id, matched_exe } => {
                    let Some(target) = snapshot
                        .game_modes
                        .iter()
                        .find(|m| m.id == mode_id)
                        .cloned()
                    else {
                        continue;
                    };

                    let prev_session = session_arc.lock().ok().and_then(|g| g.clone());
                    let cur_slot = hid.get_profile_idx().unwrap_or(0);
                    let plan = plan_watcher_activation(
                        prev_session.as_ref(),
                        target.action_type,
                        cur_slot,
                        load_profile_backup().is_some(),
                    );

                    // Execute pre-step if switching between incompatible rule types (e.g., ApplyPreset -> SwitchProfile)
                    match plan.prep {
                        WatcherPrepStep::None => {}
                        WatcherPrepStep::RestoreBackupFirst => {
                            if let Some(backup) = load_profile_backup() {
                                if restore_profile_backup(&hid, &backup).is_ok() {
                                    clear_profile_backup();
                                } else {
                                    continue;
                                }
                            }
                        }
                        WatcherPrepStep::ReturnToSlotFirst(slot) => {
                            if hid.set_profile_idx(slot).is_ok() {
                                thread::sleep(Duration::from_millis(120));
                            } else {
                                continue;
                            }
                        }
                    }

                    if !auto_flag.load(Ordering::SeqCst) {
                        continue;
                    }

                    // For ApplyPreset, abort rather than destructively overwriting without a saved backup!
                    let mut created_fresh_backup = false;
                    if plan.need_capture_backup {
                        match capture_profile_backup(&hid, &target.name) {
                            Ok(backup) => {
                                if save_profile_backup(&backup).is_err() {
                                    continue;
                                }
                                created_fresh_backup = true;
                            }
                            Err(_) => continue,
                        }
                    }

                    if !auto_flag.load(Ordering::SeqCst) {
                        if created_fresh_backup {
                            clear_profile_backup();
                        }
                        continue;
                    }

                    let precision = precision_arc.load(Ordering::SeqCst).max(1);
                    if apply_game_mode(&hid, &target, precision).is_ok() {
                        // Update session IMMEDIATELY on successful hardware write so a transient
                        // read_full_state() failure NEVER causes an infinite write loop!
                        if let Ok(mut ws) = session_arc.lock() {
                            *ws = Some(WatcherActiveSession {
                                mode_id: target.id.clone(),
                                restore: plan.next_restore,
                            });
                        }
                        {
                            let mut g = settings_arc.blocking_lock();
                            g.active_mode_id = target.id.clone();
                            let _ = save_app_settings_to_disk(&g);
                        }
                        if let Ok(kb_state) = hid.read_full_state() {
                            let _ = app.emit(
                                "game-mode:changed",
                                GameModeChangedEvent {
                                    mode_id: target.id,
                                    mode_name: target.name,
                                    matched_process: Some(matched_exe),
                                    state: kb_state,
                                },
                            );
                        }
                    } else if created_fresh_backup {
                        clear_profile_backup();
                    }
                }
                WatcherDecision::RestorePrevious => {
                    let prev_session = session_arc.lock().ok().and_then(|g| g.clone());
                    let Some(sess) = prev_session else {
                        continue;
                    };
                    if !auto_flag.load(Ordering::SeqCst) {
                        continue;
                    }

                    let restored = match sess.restore {
                        WatcherRestoreTarget::ProfileSlot(slot) => {
                            let ok = hid.set_profile_idx(slot).is_ok();
                            if ok {
                                thread::sleep(Duration::from_millis(120));
                            }
                            ok
                        }
                        WatcherRestoreTarget::Backup { .. } => {
                            if let Some(backup) = load_profile_backup() {
                                if restore_profile_backup(&hid, &backup).is_ok() {
                                    clear_profile_backup();
                                    true
                                } else {
                                    false
                                }
                            } else {
                                // Backup already cleared manually -> clear stale watcher session without error loop
                                true
                            }
                        }
                    };

                    if restored {
                        // Always clear session after hardware restore succeeds (even if read_full_state fails)
                        if let Ok(mut ws) = session_arc.lock() {
                            *ws = None;
                        }
                        {
                            let mut g = settings_arc.blocking_lock();
                            g.active_mode_id.clear();
                            let _ = save_app_settings_to_disk(&g);
                        }
                        if let Ok(kb_state) = hid.read_full_state() {
                            let _ = app.emit(
                                "game-mode:changed",
                                GameModeChangedEvent {
                                    mode_id: String::new(),
                                    mode_name: "Исходный профиль восстановлен".to_string(),
                                    matched_process: None,
                                    state: kb_state,
                                },
                            );
                        }
                    }
                }
            }
        }
    });
}

#[tauri::command]
fn prepare_for_update(state: State<'_, AppState>) {
    state.force_quit.store(true, Ordering::SeqCst);
    state.stop_monitors_sync();
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let start_minimized = std::env::args().any(|a| a == "--minimized");
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .manage(AppState::new())
        .setup(move |app| {
            let open_item = MenuItem::with_id(app, "open", "Открыть Aula Hero 68 HE", true, None::<&str>)?;
            let quit_item = MenuItem::with_id(app, "quit", "Выйти полностью", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&open_item, &quit_item])?;

            let mut tray_builder = TrayIconBuilder::with_id("main-tray")
                .menu(&menu)
                .tooltip("Aula Hero 68 HE")
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| match event.id().as_ref() {
                    "open" => {
                        if let Some(win) = app.get_webview_window("main") {
                            let _ = win.show();
                            let _ = win.unminimize();
                            let _ = win.set_focus();
                        }
                    }
                    "quit" => {
                        let st = app.state::<AppState>();
                        st.force_quit.store(true, Ordering::SeqCst);
                        st.stop_monitors_sync();
                        app.exit(0);
                    }
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        if let Some(win) = tray.app_handle().get_webview_window("main") {
                            let _ = win.show();
                            let _ = win.unminimize();
                            let _ = win.set_focus();
                        }
                    }
                });

            if let Some(icon) = app.default_window_icon() {
                tray_builder = tray_builder.icon(icon.clone());
            }
            let _ = tray_builder.build(app)?;

            if start_minimized {
                if let Some(win) = app.get_webview_window("main") {
                    let _ = win.hide();
                }
            }

            spawn_game_mode_watcher(app.handle().clone());
            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                let state = window.state::<AppState>();
                if !state.force_quit.load(Ordering::SeqCst)
                    && state.minimize_to_tray.load(Ordering::SeqCst)
                {
                    api.prevent_close();
                    let _ = window.hide();
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            get_layout_metadata,
            connect_and_sync,
            is_connected,
            read_lighting_state,
            set_main_light,
            set_side_light,
            set_custom_light,
            set_distances,
            set_rt,
            set_safe_areas,
            set_key_types,
            start_travel_test,
            stop_travel_test,
            start_calibration,
            stop_calibration,
            set_keys,
            reset_layer,
            load_macros,
            save_and_sync_macros,
            set_advanced_key,
            delete_advanced_key,
            set_polling_rate,
            set_win_lock,
            set_os_mode,
            set_auto_calibrate,
            set_debounce,
            switch_profile,
            rename_profile,
            reset_active_profile_slot,
            factory_reset,
            apply_imported_profile,
            list_saved_profiles,
            save_pc_profile,
            delete_pc_profile,
            rename_pc_profile,
            replace_pc_profile_with_blank,
            apply_pc_profile,
            remove_onboard_profile_slot,
            duplicate_onboard_profile,
            create_new_onboard_profile,
            get_autostart_enabled,
            set_autostart_enabled,
            get_app_settings,
            save_app_settings,
            get_profile_backup_info,
            restore_profile_backup_now,
            apply_game_mode_now,
            get_running_processes,
            prepare_for_update,
        ])
        .build(tauri::generate_context!())
        .expect("error while building tauri application");

    app.run(|handle, event| {
        if matches!(event, RunEvent::ExitRequested { .. } | RunEvent::Exit) {
            let state = handle.state::<AppState>();
            state.stop_monitors_sync();
        }
    });
}
