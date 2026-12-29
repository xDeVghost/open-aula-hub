use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
pub struct Rgb {
    pub r: u8,
    pub g: u8,
    pub b: u8,
}

impl Rgb {
    pub const fn new(r: u8, g: u8, b: u8) -> Self {
        Self { r, g, b }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct MainLightConfig {
    /// 0 = Off, 1..=18 = Preset effects, 19 = Custom per-key
    pub mode: u8,
    pub mix_color: bool,
    pub color: Rgb,
    /// 0..=20 for Hero 68 HE (ARM32_HID_68)
    pub brightness: u8,
    /// 0..=4 for Hero 68 HE
    pub speed: u8,
}

impl Default for MainLightConfig {
    fn default() -> Self {
        Self {
            mode: 1,
            mix_color: true,
            color: Rgb::new(56, 189, 248),
            brightness: 12,
            speed: 2,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct SideLightConfig {
    /// 0 = Off, 1 = Flowing wave, 2 = Neon, 3 = Static, 4 = Breathing, 5 = Running
    pub mode: u8,
    pub mix_color: bool,
    pub color: Rgb,
    /// 0..=4
    pub brightness: u8,
    /// 0..=4
    pub speed: u8,
}

impl Default for SideLightConfig {
    fn default() -> Self {
        Self {
            mode: 1,
            mix_color: true,
            color: Rgb::new(56, 189, 248),
            brightness: 2,
            speed: 2,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct KeyRgb {
    pub pos: u16,
    pub color: Rgb,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct KeyDistance {
    pub pos: u16,
    /// Actuation distance in units of precision (e.g. 0.01 mm when precision == 10 µm, so 20 = 0.20 mm)
    pub distance: u16,
    pub is_global: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct KeyRapidTrigger {
    pub pos: u16,
    pub enabled: bool,
    /// Reset/release sensitivity in precision units
    pub rt_up: u16,
    /// Press sensitivity in precision units
    pub rt_down: u16,
    pub is_global: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct KeySafeArea {
    pub pos: u16,
    /// Top deadzone in precision units
    pub up: u16,
    /// Bottom deadzone in precision units
    pub down: u16,
    pub is_global: bool,
    pub enabled: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct KeySwitchType {
    pub pos: u16,
    pub switch_id: u8,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct SwitchInfo {
    pub id: u8,
    pub name_ru: &'static str,
    pub name_en: &'static str,
    /// Maximum travel in micrometers (e.g. 3400 = 3.4 mm)
    pub max_travel_um: u16,
    pub color_hex: &'static str,
}

/// Complete switch catalog extracted from `hero.aulastar.com` (`tl` array).
pub const SWITCH_CATALOG: &[SwitchInfo] = &[
    SwitchInfo { id: 0, name_ru: "Магнитный белый", name_en: "Magnetic White", max_travel_um: 4000, color_hex: "#52c0f6" },
    SwitchInfo { id: 1, name_ru: "Magnetic Jade Pro", name_en: "Magnetic Jade Pro", max_travel_um: 3400, color_hex: "#07fd56" },
    SwitchInfo { id: 2, name_ru: "Magnetic Pro", name_en: "Magnetic Pro", max_travel_um: 3700, color_hex: "#0000ff" },
    SwitchInfo { id: 3, name_ru: "Uranus Magnetic Gaming", name_en: "Uranus Magnetic Gaming", max_travel_um: 3400, color_hex: "#6363ff" },
    SwitchInfo { id: 4, name_ru: "Wing Chun Magnetic", name_en: "Wing Chun", max_travel_um: 3400, color_hex: "#c535f8" },
    SwitchInfo { id: 5, name_ru: "Magneto King", name_en: "Magneto King", max_travel_um: 3400, color_hex: "#01c341" },
    SwitchInfo { id: 6, name_ru: "K-Tek Magnetic", name_en: "K-Tek Axis", max_travel_um: 3700, color_hex: "#5050f1" },
    SwitchInfo { id: 7, name_ru: "Thunder Magnetic", name_en: "Thunder Shaft", max_travel_um: 3500, color_hex: "#aa27ec" },
    SwitchInfo { id: 8, name_ru: "Black King Magnetic", name_en: "Black King / Pluto", max_travel_um: 3400, color_hex: "#b1f835" },
    SwitchInfo { id: 9, name_ru: "Heaven King", name_en: "Heaven King Normal", max_travel_um: 3400, color_hex: "#28fd7d" },
    SwitchInfo { id: 10, name_ru: "PG Powder Magnetic", name_en: "PG Powder Magnetic", max_travel_um: 3500, color_hex: "#f8e835" },
    SwitchInfo { id: 11, name_ru: "Nine Purple Magnetic", name_en: "Nine Purple Magnetic", max_travel_um: 3400, color_hex: "#8a00ff" },
    SwitchInfo { id: 12, name_ru: "Blue Jade Scroll", name_en: "Blue Jade Scroll", max_travel_um: 3400, color_hex: "#0004ff" },
    SwitchInfo { id: 13, name_ru: "Meteor Magnetic", name_en: "Meteor", max_travel_um: 3400, color_hex: "#8f18ff" },
    SwitchInfo { id: 14, name_ru: "Uranus", name_en: "Uranus", max_travel_um: 3400, color_hex: "#ffb500" },
    SwitchInfo { id: 15, name_ru: "Neptune", name_en: "Neptune", max_travel_um: 3400, color_hex: "#0004ff" },
    SwitchInfo { id: 16, name_ru: "Magnetic Jade", name_en: "Magnetic Jade", max_travel_um: 3400, color_hex: "#6569f8" },
    SwitchInfo { id: 18, name_ru: "Blue Ice Magnetic", name_en: "Blue Ice Shaft", max_travel_um: 3500, color_hex: "#0066ff" },
    SwitchInfo { id: 20, name_ru: "Ice Rhinoceros", name_en: "Ice Rhinoceros Shaft", max_travel_um: 3400, color_hex: "#91bbfb" },
    SwitchInfo { id: 21, name_ru: "Star Axis", name_en: "Star Axis", max_travel_um: 3400, color_hex: "#ff0000" },
    SwitchInfo { id: 22, name_ru: "Pink King", name_en: "Pink King", max_travel_um: 3400, color_hex: "#ff0ed6" },
    SwitchInfo { id: 24, name_ru: "Jade Emperor Scroll", name_en: "Jade Emperor Scroll", max_travel_um: 3400, color_hex: "#00ff76" },
    SwitchInfo { id: 25, name_ru: "Mini Magnetic King", name_en: "Mini Magnetic King", max_travel_um: 2800, color_hex: "#6d15ec" },
    SwitchInfo { id: 27, name_ru: "Ice King Axle", name_en: "Ice King Axle", max_travel_um: 3300, color_hex: "#5887ff" },
    SwitchInfo { id: 28, name_ru: "Mini Pink King", name_en: "Mini Pink King Scroll", max_travel_um: 3000, color_hex: "#c815ec" },
    SwitchInfo { id: 32, name_ru: "Mini Ice King", name_en: "Mini Ice King Axle", max_travel_um: 3000, color_hex: "#f6efe7" },
    SwitchInfo { id: 34, name_ru: "Zixing", name_en: "Zixing", max_travel_um: 3500, color_hex: "#8400ff" },
    SwitchInfo { id: 37, name_ru: "Ash Wood Magnetic", name_en: "Ash Wood Shaft", max_travel_um: 3400, color_hex: "#c5c5c5" },
    SwitchInfo { id: 40, name_ru: "Mini Cha Huang", name_en: "Mini Cha Huang", max_travel_um: 3000, color_hex: "#839962" },
    SwitchInfo { id: 59, name_ru: "Lingyun", name_en: "Lingyun", max_travel_um: 3400, color_hex: "#b3e6ff" },
    SwitchInfo { id: 60, name_ru: "Xueshen", name_en: "Xueshen", max_travel_um: 3300, color_hex: "#f8f8ff" },
    SwitchInfo { id: 61, name_ru: "Nikeci", name_en: "Nikeci", max_travel_um: 3400, color_hex: "#ffe4b5" },
    SwitchInfo { id: 62, name_ru: "Bingyu", name_en: "Bingyu", max_travel_um: 3400, color_hex: "#e0fff7" },
    SwitchInfo { id: 63, name_ru: "Lizhi", name_en: "Lizhi", max_travel_um: 3300, color_hex: "#f8bbd0" },
    SwitchInfo { id: 64, name_ru: "Mixue", name_en: "Mixue", max_travel_um: 3400, color_hex: "#f3e6fa" },
    SwitchInfo { id: 65, name_ru: "Yinci", name_en: "Yinci", max_travel_um: 3400, color_hex: "#d1e6f9" },
];

pub fn lookup_switch(id: u8) -> Option<&'static SwitchInfo> {
    SWITCH_CATALOG.iter().find(|s| s.id == id)
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct TravelSample {
    pub pos: u16,
    /// Depth in micrometers / raw distance units
    pub distance: u16,
    /// Raw Hall-effect ADC value (masked to 15 bits)
    pub ad: u16,
    pub pressed: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct CalibrateSample {
    pub pos: u16,
    pub current: u16,
    pub min: u16,
    pub pressed: bool,
    pub finished: bool,
}

/// Non-monotonic polling rate wire enum verified from `chunk-wr_rX4CD.js` in `hero.aulastar.com`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum PollingRate {
    Hz125,
    Hz250,
    Hz500,
    Hz1000,
    Hz2000,
    Hz4000,
    Hz8000,
}

impl PollingRate {
    pub const ALL: [PollingRate; 7] = [
        PollingRate::Hz125,
        PollingRate::Hz250,
        PollingRate::Hz500,
        PollingRate::Hz1000,
        PollingRate::Hz2000,
        PollingRate::Hz4000,
        PollingRate::Hz8000,
    ];

    pub fn to_wire(self) -> u8 {
        match self {
            PollingRate::Hz125 => 3,
            PollingRate::Hz250 => 2,
            PollingRate::Hz500 => 1,
            PollingRate::Hz1000 => 0,
            PollingRate::Hz2000 => 6,
            PollingRate::Hz4000 => 5,
            PollingRate::Hz8000 => 4,
        }
    }

    pub fn from_wire(v: u8) -> Option<Self> {
        match v {
            3 => Some(PollingRate::Hz125),
            2 => Some(PollingRate::Hz250),
            1 => Some(PollingRate::Hz500),
            0 => Some(PollingRate::Hz1000),
            6 => Some(PollingRate::Hz2000),
            5 => Some(PollingRate::Hz4000),
            4 => Some(PollingRate::Hz8000),
            _ => None,
        }
    }

    pub fn hz(self) -> u16 {
        match self {
            PollingRate::Hz125 => 125,
            PollingRate::Hz250 => 250,
            PollingRate::Hz500 => 500,
            PollingRate::Hz1000 => 1000,
            PollingRate::Hz2000 => 2000,
            PollingRate::Hz4000 => 4000,
            PollingRate::Hz8000 => 8000,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum KeyBindingValue {
    Keycode { code: u32 },
    Macro {
        macro_idx: u8,
        mode: MacroMode,
        count: u8,
    },
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct KeyMapping {
    pub pos: u16,
    pub value: KeyBindingValue,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum MacroMode {
    /// Hold/Button (`F2.BUTTON` -> wire `2`)
    Hold,
    /// Circle/Toggle loop (`F2.CIRCLE` -> wire `1`)
    Toggle,
    /// Repeat N times (`F2.REPEAT` -> wire `4`)
    Repeat,
}

impl MacroMode {
    pub fn to_wire(self) -> u8 {
        match self {
            MacroMode::Toggle => 1,
            MacroMode::Hold => 2,
            MacroMode::Repeat => 4,
        }
    }

    pub fn from_wire(v: u8) -> Self {
        match v {
            1 => MacroMode::Toggle,
            2 => MacroMode::Hold,
            _ => MacroMode::Repeat,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct MacroStep {
    /// Scancode name from macro table (e.g. "KeyA", "Space", "MouseKey0")
    pub name: String,
    pub is_up: bool,
    /// Delay after this event in milliseconds (0..=0x0FFFFF)
    pub duration_ms: u32,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct MacroDef {
    pub name: String,
    pub steps: Vec<MacroStep>,
}

/// SOCD resolution modes verified from `chunk-mY5YeNoh.js`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum SocdMode {
    /// Neutral (both cancel out) — wire `0`
    Neutral,
    /// Last Input Priority (Snap Tap) — wire `1`
    LastInput,
    /// Key 1 Priority — wire `3`
    Key1Priority,
    /// Key 2 Priority — wire `4`
    Key2Priority,
}

impl SocdMode {
    pub fn to_wire(self) -> u8 {
        match self {
            SocdMode::Neutral => 0,
            SocdMode::LastInput => 1,
            SocdMode::Key1Priority => 3,
            SocdMode::Key2Priority => 4,
        }
    }

    pub fn from_wire(v: u8) -> Self {
        match v {
            1 => SocdMode::LastInput,
            3 => SocdMode::Key1Priority,
            4 => SocdMode::Key2Priority,
            _ => SocdMode::Neutral,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct DksAction {
    pub keycode: u32,
    /// Logical UI sets: `[point0, point1, point2, point3]` where each element is 0, 1, 4, 8, or 12.
    pub sets: [u8; 4],
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct MptPoint {
    pub keycode: u32,
    /// Depth in precision units
    pub distance: u16,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum AdvancedKeyConfig {
    /// Type 1: Toggle continuous actuation
    Tgl {
        pos: u16,
        keycode: u32,
        delay_ms: u16,
    },
    /// Type 2: Mod-Tap (tap vs hold)
    Mt {
        pos: u16,
        hold_keycode: u32,
        tap_keycode: u32,
        delay_ms: u16,
    },
    /// Type 3: Dynamic Keystroke (4 actions across 4 travel points)
    Dks {
        pos: u16,
        /// Travel points `[p0, p1, p2, p3]` in precision units
        distance: [u16; 4],
        actions: Vec<DksAction>,
    },
    /// Type 4: SOCD / Snap Tap pair
    Socd {
        keys: [u16; 2],
        mode: SocdMode,
    },
    /// Type 5: Multi-Point Trigger (up to 3 actions)
    Mpt {
        pos: u16,
        points: Vec<MptPoint>,
    },
    /// Type 6: End / release trigger
    End {
        pos: u16,
        keycode: u32,
    },
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct RhythmCap {
    pub main: bool,
    pub light_box: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ProfileInfo {
    pub index: u8,
    pub name: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct KeyFullState {
    pub pos: u16,
    pub distance: u16,
    pub distance_global: bool,
    pub rt_enabled: bool,
    pub rt_up: u16,
    pub rt_down: u16,
    pub rt_global: bool,
    pub safe_up: u16,
    pub safe_down: u16,
    pub safe_global: bool,
    pub safe_enabled: bool,
    pub switch_id: u8,
    pub color: Rgb,
    pub layer_bindings: [KeyBindingValue; 3],
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct KeyboardState {
    pub connected: bool,
    pub device_name: String,
    pub layout_supported: bool,
    pub uuid: u64,
    pub firmware_raw: u16,
    pub firmware_version: String,
    pub precision_rt: u16,
    pub precision_distance: u16,
    pub supported_switches: Vec<u8>,
    pub adv_global_feature: u8,
    pub adv_features: Vec<u8>,
    pub rhythm_cap: RhythmCap,
    pub current_profile_idx: u8,
    pub profiles: Vec<ProfileInfo>,
    pub polling_rate: PollingRate,
    pub win_lock: bool,
    pub mac_mode: bool,
    pub auto_calibrate: bool,
    pub debounce_combo: bool,
    pub main_light: MainLightConfig,
    pub side_light: SideLightConfig,
    pub keys: Vec<KeyFullState>,
    pub advanced_keys: Vec<AdvancedKeyConfig>,
}

pub fn format_firmware(raw: u16) -> String {
    let major = raw / 100;
    let minor = raw % 100;
    format!("v{major}.{minor:02}")
}
