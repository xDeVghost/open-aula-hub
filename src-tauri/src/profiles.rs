use std::fs;
use std::path::PathBuf;
use std::time::{SystemTime, UNIX_EPOCH};

use aula_protocol::{
    KeyBindingValue, KeyFullState, MainLightConfig, MacroDef, PollingRate, Rgb, SideLightConfig,
    ARM32_HID_68_LAYOUT,
};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ExportedProfile {
    pub version: u32,
    pub model: String,
    pub name: String,
    pub polling_rate: PollingRate,
    pub win_lock: bool,
    pub mac_mode: bool,
    pub auto_calibrate: bool,
    pub debounce_combo: bool,
    pub main_light: MainLightConfig,
    pub side_light: SideLightConfig,
    pub keys: Vec<KeyFullState>,
    pub advanced_keys: Vec<aula_protocol::AdvancedKeyConfig>,
    pub macros: Vec<MacroDef>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SavedProfile {
    pub id: String,
    pub name: String,
    pub created_at_unix: u64,
    pub profile: ExportedProfile,
}

fn config_dir() -> PathBuf {
    let base = dirs::config_dir().unwrap_or_else(|| PathBuf::from("."));
    let dir = base.join("AulaHero68HE");
    let _ = fs::create_dir_all(&dir);
    dir
}

fn saved_profiles_path() -> PathBuf {
    config_dir().join("saved_profiles.json")
}

pub fn load_saved_profiles() -> Vec<SavedProfile> {
    let path = saved_profiles_path();
    fs::read_to_string(path)
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default()
}

pub fn save_saved_profiles_to_disk(list: &[SavedProfile]) -> Result<(), String> {
    let path = saved_profiles_path();
    let json = serde_json::to_string_pretty(list).map_err(|e| e.to_string())?;
    fs::write(path, json).map_err(|e| format!("Не удалось сохранить библиотеку профилей: {e}"))
}

pub fn upsert_saved_profile_in_list(mut list: Vec<SavedProfile>, mut item: SavedProfile) -> Vec<SavedProfile> {
    if item.created_at_unix == 0 {
        item.created_at_unix = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_secs())
            .unwrap_or(0);
    }
    let trimmed = item.name.trim().to_string();
    item.name = if trimmed.is_empty() {
        "Профиль".to_string()
    } else {
        trimmed
    };
    item.profile.name = item.name.clone();

    if let Some(existing) = list.iter_mut().find(|p| p.id == item.id) {
        *existing = item;
    } else {
        list.push(item);
    }
    list
}

pub fn remove_saved_profile_from_list(mut list: Vec<SavedProfile>, id: &str) -> Vec<SavedProfile> {
    list.retain(|p| p.id != id);
    list
}

pub fn rename_saved_profile_in_list(
    mut list: Vec<SavedProfile>,
    id: &str,
    new_name: &str,
) -> Result<Vec<SavedProfile>, String> {
    let trimmed = new_name.trim();
    if trimmed.is_empty() {
        return Err("Название профиля не может быть пустым".to_string());
    }
    let item = list
        .iter_mut()
        .find(|p| p.id == id)
        .ok_or_else(|| "Сохранённый профиль не найден".to_string())?;
    item.name = trimmed.to_string();
    item.profile.name = trimmed.to_string();
    Ok(list)
}

pub fn replace_saved_profile_with_blank_in_list(
    mut list: Vec<SavedProfile>,
    id: &str,
    model: &str,
    polling_rate: PollingRate,
) -> Result<Vec<SavedProfile>, String> {
    let item = list
        .iter_mut()
        .find(|p| p.id == id)
        .ok_or_else(|| "Сохранённый профиль не найден".to_string())?;
    item.profile = build_blank_profile(&item.name, model, polling_rate);
    Ok(list)
}

pub fn build_blank_profile(name: &str, model: &str, polling_rate: PollingRate) -> ExportedProfile {
    let clean_name = {
        let t = name.trim();
        if t.is_empty() { "Новый профиль" } else { t }
    };
    let keys: Vec<KeyFullState> = ARM32_HID_68_LAYOUT
        .iter()
        .map(|def| KeyFullState {
            pos: def.pos,
            distance: 180, // 1.80 мм comfortable default
            distance_global: true,
            rt_enabled: false,
            rt_up: 20,
            rt_down: 20,
            rt_global: true,
            safe_up: 15,
            safe_down: 15,
            safe_global: true,
            safe_enabled: true,
            switch_id: 8,
            color: Rgb::new(0, 0, 0),
            layer_bindings: [
                KeyBindingValue::Keycode { code: def.default_win },
                KeyBindingValue::Keycode { code: def.default_fn1 },
                KeyBindingValue::Keycode { code: def.default_fn2 },
            ],
        })
        .collect();

    ExportedProfile {
        version: 1,
        model: model.to_string(),
        name: clean_name.to_string(),
        polling_rate,
        win_lock: false,
        mac_mode: false,
        auto_calibrate: true,
        debounce_combo: true,
        main_light: MainLightConfig::default(),
        side_light: SideLightConfig::default(),
        keys,
        advanced_keys: Vec::new(),
        macros: Vec::new(),
    }
}

pub fn snapshot_from_keyboard_state(state: &aula_protocol::KeyboardState, name: &str, macros: Vec<MacroDef>) -> ExportedProfile {
    ExportedProfile {
        version: 1,
        model: state.device_name.clone(),
        name: name.trim().to_string(),
        polling_rate: state.polling_rate,
        win_lock: state.win_lock,
        mac_mode: state.mac_mode,
        auto_calibrate: state.auto_calibrate,
        debounce_combo: state.debounce_combo,
        main_light: state.main_light.clone(),
        side_light: state.side_light.clone(),
        keys: state.keys.clone(),
        advanced_keys: state.advanced_keys.clone(),
        macros,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::HashSet;

    #[test]
    fn blank_profile_has_68_unique_keys_and_safe_defaults() {
        let p = build_blank_profile("Тест", "AULA HERO 68 HE", PollingRate::Hz8000);
        assert_eq!(p.keys.len(), 68);
        let unique: HashSet<u16> = p.keys.iter().map(|k| k.pos).collect();
        assert_eq!(unique.len(), 68);
        assert!(p.advanced_keys.is_empty());
        assert_eq!(p.keys[0].distance, 180);
        assert!(!p.keys[0].rt_enabled);
        assert_eq!(p.keys[0].safe_up, 15);
        assert_eq!(p.keys[0].safe_down, 15);
        assert_eq!(p.keys[0].switch_id, 8);
    }

    #[test]
    fn saved_profile_json_roundtrip_and_upsert_delete() {
        let blank = build_blank_profile("Чистый", "AULA HERO 68 HE", PollingRate::Hz8000);
        let sp = SavedProfile {
            id: "p1".to_string(),
            name: "Чистый".to_string(),
            created_at_unix: 100,
            profile: blank,
        };
        let list = upsert_saved_profile_in_list(vec![], sp.clone());
        assert_eq!(list.len(), 1);

        let mut updated = sp.clone();
        updated.name = "Обновлённый".to_string();
        let list = upsert_saved_profile_in_list(list, updated);
        assert_eq!(list.len(), 1);
        assert_eq!(list[0].name, "Обновлённый");
        assert_eq!(list[0].profile.name, "Обновлённый");

        let json = serde_json::to_string(&list).unwrap();
        let parsed: Vec<SavedProfile> = serde_json::from_str(&json).unwrap();
        assert_eq!(parsed.len(), 1);
        assert_eq!(parsed[0].id, "p1");
        assert_eq!(parsed[0].profile.keys.len(), 68);

        let after_del = remove_saved_profile_from_list(parsed, "p1");
        assert!(after_del.is_empty());
    }

    #[test]
    fn rename_and_replace_saved_profile_helpers() {
        let mut p = build_blank_profile("Старое имя", "AULA HERO 68 HE", PollingRate::Hz8000);
        p.win_lock = true;
        p.advanced_keys.push(aula_protocol::AdvancedKeyConfig::End {
            pos: 30,
            keycode: 0x14,
        });
        let sp = SavedProfile {
            id: "edit_me".to_string(),
            name: "Старое имя".to_string(),
            created_at_unix: 200,
            profile: p,
        };
        let list = vec![sp];

        assert!(rename_saved_profile_in_list(list.clone(), "edit_me", "   ").is_err());
        assert!(rename_saved_profile_in_list(list.clone(), "missing", "Новое").is_err());

        let renamed = rename_saved_profile_in_list(list, "edit_me", "  Новое имя  ").unwrap();
        assert_eq!(renamed[0].name, "Новое имя");
        assert_eq!(renamed[0].profile.name, "Новое имя");
        assert_eq!(renamed[0].profile.advanced_keys.len(), 1);

        let replaced =
            replace_saved_profile_with_blank_in_list(renamed, "edit_me", "AULA HERO 68 HE", PollingRate::Hz8000)
                .unwrap();
        assert_eq!(replaced[0].id, "edit_me");
        assert_eq!(replaced[0].name, "Новое имя");
        assert_eq!(replaced[0].profile.name, "Новое имя");
        assert!(replaced[0].profile.advanced_keys.is_empty());
        assert!(!replaced[0].profile.win_lock);
        assert_eq!(replaced[0].profile.keys.len(), 68);
        assert_eq!(replaced[0].profile.keys[0].distance, 180);
    }
}
