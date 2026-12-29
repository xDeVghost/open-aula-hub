use std::collections::BTreeSet;
use std::fs;
use std::path::PathBuf;
use std::time::{SystemTime, UNIX_EPOCH};

use aula_hid::HidManager;
use aula_protocol::{
    all_positions, AdvancedKeyConfig, KeyDistance, KeyRapidTrigger, KeySafeArea, SocdMode,
};
use serde::{Deserialize, Serialize};

pub const WASD_POS: &[u16] = &[30, 43, 44, 45]; // W, A, S, D
pub const ABILITY_POS: &[u16] = &[29, 31, 55, 58, 32, 46]; // Q, E, LShift, C, R, F
pub const JUMP_CROUCH_POS: &[u16] = &[70, 67]; // Space, LCtrl

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "snake_case")]
pub enum GameModeAction {
    /// Non-destructive: switches keyboard onboard profile slot (0..=2) without overwriting any keys.
    SwitchProfile,
    /// Applies HE actuation/RT/deadzone/SOCD/WinLock preset (always backs up current settings first).
    #[default]
    ApplyPreset,
}

fn default_target_profile_idx() -> u8 {
    1
}

fn default_true() -> bool {
    true
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GameModePreset {
    pub id: String,
    pub name: String,
    pub description: String,
    pub is_builtin: bool,
    pub is_default_office: bool,
    #[serde(default = "default_true")]
    pub enabled: bool,
    pub processes: Vec<String>,
    #[serde(default)]
    pub action_type: GameModeAction,
    #[serde(default = "default_target_profile_idx")]
    pub target_profile_idx: u8,
    pub wasd_actuation_mm: f32,
    pub ability_actuation_mm: f32,
    pub jump_actuation_mm: f32,
    pub other_actuation_mm: f32,
    pub wasd_rt_enabled: bool,
    pub wasd_rt_down_mm: f32,
    pub wasd_rt_up_mm: f32,
    pub deadzone_up_mm: f32,
    pub deadzone_down_mm: f32,
    pub socd_ad_enabled: bool,
    pub socd_mode: SocdMode,
    pub win_lock: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AppSettings {
    pub hidden_profiles: Vec<u8>,
    pub auto_game_mode_enabled: bool,
    #[serde(default = "default_true")]
    pub minimize_to_tray: bool,
    pub active_mode_id: String,
    pub game_modes: Vec<GameModePreset>,
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            hidden_profiles: Vec::new(),
            auto_game_mode_enabled: false,
            minimize_to_tray: true,
            active_mode_id: String::new(),
            game_modes: default_game_modes(),
        }
    }
}

/// Snapshot of the user's onboard settings captured right before an `ApplyPreset` game mode writes.
/// Allows lossless restoration when the game closes or on user click.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProfileBackup {
    pub saved_at_unix: u64,
    pub applied_mode_name: String,
    pub profile_idx: u8,
    pub distances: Vec<KeyDistance>,
    pub rts: Vec<KeyRapidTrigger>,
    pub safes: Vec<KeySafeArea>,
    pub ad_adv_keys: Vec<AdvancedKeyConfig>,
    pub win_lock: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BackupInfo {
    pub saved_at_unix: u64,
    pub applied_mode_name: String,
    pub profile_idx: u8,
}

impl From<&ProfileBackup> for BackupInfo {
    fn from(b: &ProfileBackup) -> Self {
        Self {
            saved_at_unix: b.saved_at_unix,
            applied_mode_name: b.applied_mode_name.clone(),
            profile_idx: b.profile_idx,
        }
    }
}

pub fn default_game_modes() -> Vec<GameModePreset> {
    vec![
        GameModePreset {
            id: "office".to_string(),
            name: "Обычный режим (Офис и печать)".to_string(),
            description: "Переключает встроенный Слот 1 (Основной) для комфортной печати без перезаписи настроек.".to_string(),
            is_builtin: true,
            is_default_office: true,
            enabled: true,
            processes: Vec::new(),
            action_type: GameModeAction::SwitchProfile,
            target_profile_idx: 0,
            wasd_actuation_mm: 1.8,
            ability_actuation_mm: 1.8,
            jump_actuation_mm: 1.8,
            other_actuation_mm: 1.8,
            wasd_rt_enabled: false,
            wasd_rt_down_mm: 0.2,
            wasd_rt_up_mm: 0.2,
            deadzone_up_mm: 0.15,
            deadzone_down_mm: 0.15,
            socd_ad_enabled: false,
            socd_mode: SocdMode::LastInput,
            win_lock: false,
        },
        GameModePreset {
            id: "overwatch".to_string(),
            name: "Overwatch 2".to_string(),
            description: "Максимально резкие AD-стрейфы (WASD 0.4 мм + RT 0.15 мм + Snap Tap), защищённые способности Q/E/Shift.".to_string(),
            is_builtin: true,
            is_default_office: false,
            enabled: true,
            processes: vec!["Overwatch.exe".to_string()],
            action_type: GameModeAction::ApplyPreset,
            target_profile_idx: 1,
            wasd_actuation_mm: 0.4,
            ability_actuation_mm: 1.3,
            jump_actuation_mm: 1.6,
            other_actuation_mm: 1.5,
            wasd_rt_enabled: true,
            wasd_rt_down_mm: 0.15,
            wasd_rt_up_mm: 0.15,
            deadzone_up_mm: 0.10,
            deadzone_down_mm: 0.10,
            socd_ad_enabled: true,
            socd_mode: SocdMode::LastInput,
            win_lock: true,
        },
        GameModePreset {
            id: "fps_clean".to_string(),
            name: "Шутеры без SOCD (Valorant / Apex)".to_string(),
            description: "Переключает встроенный Слот 3 без перезаписи настроек и возвращает исходный профиль после игры.".to_string(),
            is_builtin: true,
            is_default_office: false,
            enabled: true,
            processes: vec![
                "VALORANT-Win64-Shipping.exe".to_string(),
                "r5apex.exe".to_string(),
            ],
            action_type: GameModeAction::SwitchProfile,
            target_profile_idx: 2,
            wasd_actuation_mm: 0.3,
            ability_actuation_mm: 1.2,
            jump_actuation_mm: 1.5,
            other_actuation_mm: 1.5,
            wasd_rt_enabled: true,
            wasd_rt_down_mm: 0.15,
            wasd_rt_up_mm: 0.15,
            deadzone_up_mm: 0.10,
            deadzone_down_mm: 0.10,
            socd_ad_enabled: false,
            socd_mode: SocdMode::Neutral,
            win_lock: true,
        },
    ]
}

fn config_dir() -> PathBuf {
    let base = dirs::config_dir().unwrap_or_else(|| PathBuf::from("."));
    let dir = base.join("AulaHero68HE");
    let _ = fs::create_dir_all(&dir);
    dir
}

fn settings_file_path() -> PathBuf {
    config_dir().join("app_settings.json")
}

fn backup_file_path() -> PathBuf {
    config_dir().join("profile_backup.json")
}

pub fn load_app_settings() -> AppSettings {
    let path = settings_file_path();
    let mut settings: AppSettings = fs::read_to_string(path)
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default();
    if settings.game_modes.is_empty() {
        settings.game_modes = default_game_modes();
    }
    if settings.hidden_profiles.len() >= 3 {
        settings.hidden_profiles.truncate(2);
    }
    settings
}

pub fn save_app_settings_to_disk(settings: &AppSettings) -> Result<(), String> {
    let mut sanitized = settings.clone();
    // Always keep at least one onboard profile visible in sidebar
    sanitized.hidden_profiles.retain(|&p| p <= 2);
    sanitized.hidden_profiles.sort();
    sanitized.hidden_profiles.dedup();
    if sanitized.hidden_profiles.len() >= 3 {
        sanitized.hidden_profiles.truncate(2);
    }
    let path = settings_file_path();
    let json = serde_json::to_string_pretty(&sanitized).map_err(|e| e.to_string())?;
    fs::write(path, json).map_err(|e| format!("Не удалось сохранить настройки: {e}"))
}

pub fn load_profile_backup() -> Option<ProfileBackup> {
    let path = backup_file_path();
    fs::read_to_string(path)
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok())
}

pub fn save_profile_backup(backup: &ProfileBackup) -> Result<(), String> {
    let path = backup_file_path();
    let json = serde_json::to_string_pretty(backup).map_err(|e| e.to_string())?;
    fs::write(path, json).map_err(|e| format!("Не удалось сохранить резервную копию профиля: {e}"))
}

pub fn clear_profile_backup() {
    let _ = fs::remove_file(backup_file_path());
}

/// Captures the keyboard's current actuation/RT/deadzone/A-D advanced keys/WinLock before overwriting.
pub fn capture_profile_backup(hid: &HidManager, applied_mode_name: &str) -> Result<ProfileBackup, String> {
    let positions = all_positions();
    let profile_idx = hid.get_profile_idx().unwrap_or(0);
    let distances = hid.get_distances(&positions).map_err(|e| e.to_string())?;
    let rts = hid.get_rt(&positions).map_err(|e| e.to_string())?;
    let safes = hid.get_safe_areas(&positions).map_err(|e| e.to_string())?;
    let win_lock = hid.get_win_lock().unwrap_or(false);
    let adv_all = hid.get_advanced_keys(0).unwrap_or_default();
    let ad_adv_keys = adv_all
        .into_iter()
        .filter(|adv| match adv {
            AdvancedKeyConfig::Socd { keys, .. } => {
                keys.contains(&43) || keys.contains(&45)
            }
            AdvancedKeyConfig::Tgl { pos, .. }
            | AdvancedKeyConfig::Mt { pos, .. }
            | AdvancedKeyConfig::Dks { pos, .. }
            | AdvancedKeyConfig::Mpt { pos, .. }
            | AdvancedKeyConfig::End { pos, .. } => *pos == 43 || *pos == 45,
        })
        .collect();

    let saved_at_unix = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);

    Ok(ProfileBackup {
        saved_at_unix,
        applied_mode_name: applied_mode_name.to_string(),
        profile_idx,
        distances,
        rts,
        safes,
        ad_adv_keys,
        win_lock,
    })
}

/// Restores a previously captured `ProfileBackup` without changing polling rate.
pub fn restore_profile_backup(hid: &HidManager, backup: &ProfileBackup) -> Result<(), String> {
    let cur_idx = hid.get_profile_idx().unwrap_or(backup.profile_idx);
    if cur_idx != backup.profile_idx {
        hid.set_profile_idx(backup.profile_idx)
            .map_err(|e| e.to_string())?;
        std::thread::sleep(std::time::Duration::from_millis(120));
    }

    if !backup.distances.is_empty() {
        hid.set_distances(0, &backup.distances)
            .map_err(|e| e.to_string())?;
    }
    if !backup.rts.is_empty() {
        hid.set_rt(0, &backup.rts).map_err(|e| e.to_string())?;
    }
    if !backup.safes.is_empty() {
        hid.set_safe_areas(0, &backup.safes)
            .map_err(|e| e.to_string())?;
    }

    let _ = hid.delete_advanced_key(0, 43);
    let _ = hid.delete_advanced_key(0, 45);
    for adv in &backup.ad_adv_keys {
        let _ = hid.set_advanced_key(0, adv);
    }

    hid.set_win_lock(backup.win_lock)
        .map_err(|e| e.to_string())?;
    Ok(())
}

fn mm_to_units(mm: f32, precision_um: u16) -> u16 {
    let step = (precision_um.max(1) as f32) / 1000.0;
    (mm.clamp(0.0, 3.4) / step).round() as u16
}

/// Applies a game mode preset to the keyboard without changing polling rate (no USB reconnect).
/// - `SwitchProfile`: non-destructively switches to `preset.target_profile_idx`.
/// - `ApplyPreset`: writes actuation/RT/deadzones/SOCD/WinLock to the active slot.
pub fn apply_game_mode(
    hid: &HidManager,
    preset: &GameModePreset,
    precision_um: u16,
) -> Result<(), String> {
    if preset.action_type == GameModeAction::SwitchProfile {
        let idx = preset.target_profile_idx.min(2);
        hid.set_profile_idx(idx).map_err(|e| e.to_string())?;
        std::thread::sleep(std::time::Duration::from_millis(120));
        return Ok(());
    }

    let positions = all_positions();
    let dz_up = mm_to_units(preset.deadzone_up_mm, precision_um);
    let dz_down = mm_to_units(preset.deadzone_down_mm, precision_um);
    let rt_down = mm_to_units(preset.wasd_rt_down_mm, precision_um).max(1);
    let rt_up = mm_to_units(preset.wasd_rt_up_mm, precision_um).max(1);

    let mut distances = Vec::with_capacity(positions.len());
    let mut rts = Vec::with_capacity(positions.len());
    let mut safes = Vec::with_capacity(positions.len());

    for pos in positions {
        let is_wasd = WASD_POS.contains(&pos);
        let is_ability = ABILITY_POS.contains(&pos);
        let is_jump = JUMP_CROUCH_POS.contains(&pos);

        let mm = if is_wasd {
            preset.wasd_actuation_mm
        } else if is_ability {
            preset.ability_actuation_mm
        } else if is_jump {
            preset.jump_actuation_mm
        } else {
            preset.other_actuation_mm
        };

        distances.push(KeyDistance {
            pos,
            distance: mm_to_units(mm, precision_um).max(10),
            is_global: false,
        });
        rts.push(KeyRapidTrigger {
            pos,
            enabled: is_wasd && preset.wasd_rt_enabled,
            rt_up,
            rt_down,
            is_global: false,
        });
        safes.push(KeySafeArea {
            pos,
            up: dz_up,
            down: dz_down,
            is_global: true,
            enabled: true,
        });
    }

    hid.set_distances(0, &distances).map_err(|e| e.to_string())?;
    hid.set_rt(0, &rts).map_err(|e| e.to_string())?;
    hid.set_safe_areas(0, &safes).map_err(|e| e.to_string())?;

    if preset.socd_ad_enabled {
        hid.set_advanced_key(
            0,
            &AdvancedKeyConfig::Socd {
                keys: [43, 45],
                mode: preset.socd_mode,
            },
        )
        .map_err(|e| e.to_string())?;
    } else {
        let _ = hid.delete_advanced_key(0, 43);
        let _ = hid.delete_advanced_key(0, 45);
    }

    hid.set_win_lock(preset.win_lock).map_err(|e| e.to_string())?;
    Ok(())
}

// =============================================================================
// Pure, deterministic watcher state-machine (100% unit-testable without hardware)
// =============================================================================

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum WatcherRestoreTarget {
    /// Original onboard profile slot (0..=2) before ANY game was auto-activated.
    ProfileSlot(u8),
    /// Original onboard settings backed up to `profile_backup.json` before `ApplyPreset`.
    Backup { orig_profile_idx: u8 },
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct WatcherActiveSession {
    pub mode_id: String,
    pub restore: WatcherRestoreTarget,
}

/// Pre-step required before applying a new game mode so switching directly from Game A to Game B
/// NEVER loses the user's original pre-game profile or slot.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum WatcherPrepStep {
    None,
    /// Restore `profile_backup.json` first (e.g., Game A was ApplyPreset, Game B is SwitchProfile).
    RestoreBackupFirst,
    /// Switch back to `slot` before capturing backup & applying preset (e.g., Game A was SwitchProfile, Game B is ApplyPreset).
    ReturnToSlotFirst(u8),
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct WatcherActivationPlan {
    pub prep: WatcherPrepStep,
    pub need_capture_backup: bool,
    pub next_restore: WatcherRestoreTarget,
}

/// Computes a lossless activation plan when switching from `prev_session` (if any) to `next_action`.
/// Guarantees:
/// - Switching Game A (`SwitchProfile`) -> Game B (`SwitchProfile`) preserves the ORIGINAL pre-game slot!
/// - Switching Game A (`ApplyPreset`) -> Game B (`ApplyPreset`) preserves the ORIGINAL pre-game backup!
/// - Switching Game A (`ApplyPreset`) -> Game B (`SwitchProfile`) restores Game A's backup first so the
///   user's original slot isn't left mutated, then restores that original slot when Game B exits!
/// - Switching Game A (`SwitchProfile`) -> Game B (`ApplyPreset`) returns to the original slot first,
///   captures a clean backup of the original slot (if not already present), then restores it on exit!
pub fn plan_watcher_activation(
    prev_session: Option<&WatcherActiveSession>,
    next_action: GameModeAction,
    current_hardware_slot: u8,
    backup_exists: bool,
) -> WatcherActivationPlan {
    let orig_slot = match prev_session {
        Some(WatcherActiveSession {
            restore: WatcherRestoreTarget::ProfileSlot(slot),
            ..
        }) => *slot,
        Some(WatcherActiveSession {
            restore: WatcherRestoreTarget::Backup { orig_profile_idx },
            ..
        }) => *orig_profile_idx,
        None => current_hardware_slot.min(2),
    };

    match (prev_session.map(|s| &s.restore), next_action) {
        // Fresh SwitchProfile or Game A (SwitchProfile) -> Game B (SwitchProfile)
        (None, GameModeAction::SwitchProfile)
        | (Some(WatcherRestoreTarget::ProfileSlot(_)), GameModeAction::SwitchProfile) => {
            WatcherActivationPlan {
                prep: WatcherPrepStep::None,
                need_capture_backup: false,
                next_restore: WatcherRestoreTarget::ProfileSlot(orig_slot),
            }
        }
        // Game A (ApplyPreset) -> Game B (SwitchProfile): restore backup on orig_slot first!
        (Some(WatcherRestoreTarget::Backup { .. }), GameModeAction::SwitchProfile) => {
            WatcherActivationPlan {
                prep: WatcherPrepStep::RestoreBackupFirst,
                need_capture_backup: false,
                next_restore: WatcherRestoreTarget::ProfileSlot(orig_slot),
            }
        }
        // Fresh ApplyPreset or Game A (ApplyPreset) -> Game B (ApplyPreset)
        (None, GameModeAction::ApplyPreset)
        | (Some(WatcherRestoreTarget::Backup { .. }), GameModeAction::ApplyPreset) => {
            WatcherActivationPlan {
                prep: WatcherPrepStep::None,
                need_capture_backup: !backup_exists,
                next_restore: WatcherRestoreTarget::Backup {
                    orig_profile_idx: orig_slot,
                },
            }
        }
        // Game A (SwitchProfile) -> Game B (ApplyPreset): return to orig_slot before capturing backup!
        (Some(WatcherRestoreTarget::ProfileSlot(_)), GameModeAction::ApplyPreset) => {
            WatcherActivationPlan {
                prep: WatcherPrepStep::ReturnToSlotFirst(orig_slot),
                need_capture_backup: !backup_exists,
                next_restore: WatcherRestoreTarget::Backup {
                    orig_profile_idx: orig_slot,
                },
            }
        }
    }
}

#[derive(Debug, Clone, PartialEq)]
pub enum WatcherDecision {
    /// Do NOT touch the keyboard at all.
    NoOp,
    /// A matching game process started -> activate this mode.
    ActivateGame {
        mode_id: String,
        matched_exe: String,
    },
    /// The previously auto-activated game has exited -> restore user's original state.
    RestorePrevious,
}

/// Decides what the background process watcher should do on this tick.
/// Guarantees:
/// 1. When `auto_game_mode_enabled == false`, ALWAYS returns `NoOp` (never writes!).
/// 2. When armed (`auto_game_mode_enabled == true`) and NO game has been auto-activated yet
///    (`watcher_active_game_id == None`) and NO game is running -> returns `NoOp`
///    (NEVER overwrites the user's current profile on toggle-on!).
/// 3. Only returns `RestorePrevious` if the watcher itself previously activated a game.
pub fn evaluate_watcher_step(
    settings: &AppSettings,
    running_processes: &[String],
    watcher_active_game_id: Option<&str>,
) -> WatcherDecision {
    if !settings.auto_game_mode_enabled {
        return WatcherDecision::NoOp;
    }

    let procs_lower: Vec<String> = running_processes
        .iter()
        .map(|p| p.trim().to_ascii_lowercase())
        .filter(|p| !p.is_empty())
        .collect();

    for mode in &settings.game_modes {
        if mode.is_default_office || !mode.enabled {
            continue;
        }
        if let Some(exe) = mode.processes.iter().find(|target| {
            let t = target.trim().to_ascii_lowercase();
            !t.is_empty() && procs_lower.contains(&t)
        }) {
            if watcher_active_game_id == Some(mode.id.as_str()) {
                return WatcherDecision::NoOp;
            }
            return WatcherDecision::ActivateGame {
                mode_id: mode.id.clone(),
                matched_exe: exe.clone(),
            };
        }
    }

    // No matching game process is running right now
    if watcher_active_game_id.is_some() {
        WatcherDecision::RestorePrevious
    } else {
        WatcherDecision::NoOp
    }
}

/// Lists running Windows `.exe` process names (deduplicated, sorted).
#[cfg(windows)]
pub fn list_running_processes() -> Vec<String> {
    use windows_sys::Win32::Foundation::{CloseHandle, INVALID_HANDLE_VALUE};
    use windows_sys::Win32::System::Diagnostics::ToolHelp::{
        CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W,
        TH32CS_SNAPPROCESS,
    };

    let mut names = BTreeSet::new();
    unsafe {
        let snap = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
        if snap == INVALID_HANDLE_VALUE || snap.is_null() {
            return Vec::new();
        }
        let mut entry: PROCESSENTRY32W = std::mem::zeroed();
        entry.dwSize = std::mem::size_of::<PROCESSENTRY32W>() as u32;
        if Process32FirstW(snap, &mut entry) != 0 {
            loop {
                let len = entry
                    .szExeFile
                    .iter()
                    .position(|&c| c == 0)
                    .unwrap_or(entry.szExeFile.len());
                let name = String::from_utf16_lossy(&entry.szExeFile[..len]);
                if name.to_ascii_lowercase().ends_with(".exe") {
                    names.insert(name);
                }
                if Process32NextW(snap, &mut entry) == 0 {
                    break;
                }
            }
        }
        CloseHandle(snap);
    }
    names.into_iter().collect()
}

#[cfg(not(windows))]
pub fn list_running_processes() -> Vec<String> {
    Vec::new()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn legacy_settings_json_deserializes_cleanly() {
        // Exact format from user's pre-existing %APPDATA%\AulaHero68HE\app_settings.json
        let legacy = r#"{
            "hidden_profiles": [],
            "auto_game_mode_enabled": false,
            "active_mode_id": "overwatch",
            "game_modes": [
                {
                    "id": "overwatch",
                    "name": "Overwatch 2",
                    "description": "OW2",
                    "is_builtin": true,
                    "is_default_office": false,
                    "processes": ["Overwatch.exe"],
                    "wasd_actuation_mm": 0.4,
                    "ability_actuation_mm": 1.3,
                    "jump_actuation_mm": 1.6,
                    "other_actuation_mm": 1.5,
                    "wasd_rt_enabled": true,
                    "wasd_rt_down_mm": 0.15,
                    "wasd_rt_up_mm": 0.15,
                    "deadzone_up_mm": 0.1,
                    "deadzone_down_mm": 0.1,
                    "socd_ad_enabled": true,
                    "socd_mode": "last_input",
                    "win_lock": true
                }
            ]
        }"#;
        let parsed: AppSettings = serde_json::from_str(legacy).expect("legacy JSON must parse");
        assert!(!parsed.auto_game_mode_enabled);
        assert!(parsed.minimize_to_tray, "missing minimize_to_tray field must default to true");
        assert_eq!(parsed.game_modes[0].action_type, GameModeAction::ApplyPreset);
        assert_eq!(parsed.game_modes[0].target_profile_idx, 1);
        assert!(parsed.game_modes[0].enabled, "missing enabled field must default to true");
    }

    #[test]
    fn default_modes_use_non_destructive_switch_profile_for_office_and_fps() {
        let modes = default_game_modes();
        let office = modes.iter().find(|m| m.id == "office").unwrap();
        let ow = modes.iter().find(|m| m.id == "overwatch").unwrap();
        let fps = modes.iter().find(|m| m.id == "fps_clean").unwrap();
        assert_eq!(office.action_type, GameModeAction::SwitchProfile);
        assert_eq!(office.target_profile_idx, 0);
        assert_eq!(ow.action_type, GameModeAction::ApplyPreset);
        assert_eq!(fps.action_type, GameModeAction::SwitchProfile);
        assert_eq!(fps.target_profile_idx, 2);
        assert!(modes.iter().all(|m| m.enabled));
    }

    #[test]
    fn watcher_ignores_disabled_rules_and_restores_when_active_rule_disabled() {
        let mut settings = AppSettings::default();
        settings.auto_game_mode_enabled = true;
        if let Some(ow) = settings.game_modes.iter_mut().find(|m| m.id == "overwatch") {
            ow.enabled = false;
        }

        let procs_with_ow = vec!["explorer.exe".to_string(), "Overwatch.exe".to_string()];
        // Disabled rule must NOT activate even when its exe is running
        assert_eq!(
            evaluate_watcher_step(&settings, &procs_with_ow, None),
            WatcherDecision::NoOp
        );
        // If Overwatch rule was previously active and user disables it, watcher restores original state
        assert_eq!(
            evaluate_watcher_step(&settings, &procs_with_ow, Some("overwatch")),
            WatcherDecision::RestorePrevious
        );
    }

    #[test]
    fn watcher_is_strictly_noop_when_toggle_is_off() {
        let mut settings = AppSettings::default();
        settings.auto_game_mode_enabled = false;
        settings.active_mode_id = "overwatch".to_string();

        // Even when Overwatch.exe IS running, toggle OFF => NoOp!
        let procs = vec!["explorer.exe".to_string(), "Overwatch.exe".to_string()];
        assert_eq!(
            evaluate_watcher_step(&settings, &procs, None),
            WatcherDecision::NoOp
        );
        // Even if watcher previously had an active game, toggle OFF => NoOp (no surprise overwrite!)
        assert_eq!(
            evaluate_watcher_step(&settings, &[], Some("overwatch")),
            WatcherDecision::NoOp
        );
    }

    #[test]
    fn watcher_does_not_overwrite_profile_on_arm_when_no_game_running() {
        let mut settings = AppSettings::default();
        settings.auto_game_mode_enabled = true;
        // Stale active_mode_id from earlier manual session must NOT trigger an overwrite!
        settings.active_mode_id = "overwatch".to_string();

        let procs = vec!["explorer.exe".to_string(), "chrome.exe".to_string()];
        assert_eq!(
            evaluate_watcher_step(&settings, &procs, None),
            WatcherDecision::NoOp
        );
    }

    #[test]
    fn watcher_activates_on_game_start_and_restores_on_exit() {
        let mut settings = AppSettings::default();
        settings.auto_game_mode_enabled = true;

        let procs_with_ow = vec!["explorer.exe".to_string(), "overwatch.exe".to_string()];
        // Launch -> ActivateGame (case-insensitive match)
        assert_eq!(
            evaluate_watcher_step(&settings, &procs_with_ow, None),
            WatcherDecision::ActivateGame {
                mode_id: "overwatch".to_string(),
                matched_exe: "Overwatch.exe".to_string(),
            }
        );

        // Still running -> NoOp (no redundant writes)
        assert_eq!(
            evaluate_watcher_step(&settings, &procs_with_ow, Some("overwatch")),
            WatcherDecision::NoOp
        );

        // Game exited -> RestorePrevious
        let procs_no_game = vec!["explorer.exe".to_string()];
        assert_eq!(
            evaluate_watcher_step(&settings, &procs_no_game, Some("overwatch")),
            WatcherDecision::RestorePrevious
        );

        // Already restored -> NoOp
        assert_eq!(
            evaluate_watcher_step(&settings, &procs_no_game, None),
            WatcherDecision::NoOp
        );
    }

    #[test]
    fn watcher_direct_game_a_to_game_b_preserves_original_restore_target() {
        // 1. SwitchProfile (orig slot 0 -> slot 1) -> SwitchProfile (slot 2) must preserve orig slot 0!
        let sess_slot = WatcherActiveSession {
            mode_id: "game_a".into(),
            restore: WatcherRestoreTarget::ProfileSlot(0),
        };
        let plan1 = plan_watcher_activation(Some(&sess_slot), GameModeAction::SwitchProfile, 1, false);
        assert_eq!(plan1.prep, WatcherPrepStep::None);
        assert!(!plan1.need_capture_backup);
        assert_eq!(plan1.next_restore, WatcherRestoreTarget::ProfileSlot(0));

        // 2. ApplyPreset (orig slot 0, backup exists) -> ApplyPreset must NOT overwrite original backup!
        let sess_backup = WatcherActiveSession {
            mode_id: "overwatch".into(),
            restore: WatcherRestoreTarget::Backup { orig_profile_idx: 0 },
        };
        let plan2 = plan_watcher_activation(Some(&sess_backup), GameModeAction::ApplyPreset, 0, true);
        assert_eq!(plan2.prep, WatcherPrepStep::None);
        assert!(!plan2.need_capture_backup);
        assert_eq!(
            plan2.next_restore,
            WatcherRestoreTarget::Backup { orig_profile_idx: 0 }
        );

        // 3. ApplyPreset -> SwitchProfile must restore Game A's backup first, then preserve orig slot 0!
        let plan3 = plan_watcher_activation(Some(&sess_backup), GameModeAction::SwitchProfile, 0, true);
        assert_eq!(plan3.prep, WatcherPrepStep::RestoreBackupFirst);
        assert!(!plan3.need_capture_backup);
        assert_eq!(plan3.next_restore, WatcherRestoreTarget::ProfileSlot(0));

        // 4. SwitchProfile (orig slot 0 -> slot 2) -> ApplyPreset must return to slot 0 before capturing backup!
        let plan4 = plan_watcher_activation(Some(&sess_slot), GameModeAction::ApplyPreset, 2, false);
        assert_eq!(plan4.prep, WatcherPrepStep::ReturnToSlotFirst(0));
        assert!(plan4.need_capture_backup);
        assert_eq!(
            plan4.next_restore,
            WatcherRestoreTarget::Backup { orig_profile_idx: 0 }
        );
    }
}
