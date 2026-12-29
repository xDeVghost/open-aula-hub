export interface Rgb {
  r: number;
  g: number;
  b: number;
}

export interface MainLightConfig {
  mode: number;
  mix_color: boolean;
  color: Rgb;
  brightness: number; // 0..20
  speed: number; // 0..4
}

export interface SideLightConfig {
  mode: number; // 0..5
  mix_color: boolean;
  color: Rgb;
  brightness: number; // 0..4
  speed: number; // 0..4
}

export interface KeyRgb {
  pos: number;
  color: Rgb;
}

export interface KeyDistance {
  pos: number;
  distance: number; // precision units (10 um => 20 = 0.20mm)
  is_global: boolean;
}

export interface KeyRapidTrigger {
  pos: number;
  enabled: boolean;
  rt_up: number;
  rt_down: number;
  is_global: boolean;
}

export interface KeySafeArea {
  pos: number;
  up: number;
  down: number;
  is_global: boolean;
  enabled: boolean;
}

export interface KeySwitchType {
  pos: number;
  switch_id: number;
}

export interface SwitchInfo {
  id: number;
  name_ru: string;
  name_en: string;
  max_travel_um: number;
  color_hex: string;
}

export interface TravelSample {
  pos: number;
  distance: number;
  ad: number;
  pressed: boolean;
}

export interface CalibrateSample {
  pos: number;
  current: number;
  min: number;
  pressed: boolean;
  finished: boolean;
}

export type PollingRate =
  | "hz125"
  | "hz250"
  | "hz500"
  | "hz1000"
  | "hz2000"
  | "hz4000"
  | "hz8000";

export type MacroMode = "hold" | "toggle" | "repeat";

export type KeyBindingValue =
  | { kind: "keycode"; code: number }
  | { kind: "macro"; macro_idx: number; mode: MacroMode; count: number };

export interface KeyMapping {
  pos: number;
  value: KeyBindingValue;
}

export interface MacroStep {
  name: string;
  is_up: boolean;
  duration_ms: number;
}

export interface MacroDef {
  name: string;
  steps: MacroStep[];
}

export type SocdMode = "neutral" | "last_input" | "key1_priority" | "key2_priority";

export interface DksAction {
  keycode: number;
  sets: [number, number, number, number];
}

export interface MptPoint {
  keycode: number;
  distance: number;
}

export type AdvancedKeyConfig =
  | { type: "tgl"; pos: number; keycode: number; delay_ms: number }
  | { type: "mt"; pos: number; hold_keycode: number; tap_keycode: number; delay_ms: number }
  | { type: "dks"; pos: number; distance: [number, number, number, number]; actions: DksAction[] }
  | { type: "socd"; keys: [number, number]; mode: SocdMode }
  | { type: "mpt"; pos: number; points: MptPoint[] }
  | { type: "end"; pos: number; keycode: number };

export interface RhythmCap {
  main: boolean;
  light_box: boolean;
}

export interface ProfileInfo {
  index: number;
  name: string;
}

export interface KeyFullState {
  pos: number;
  distance: number;
  distance_global: boolean;
  rt_enabled: boolean;
  rt_up: number;
  rt_down: number;
  rt_global: boolean;
  safe_up: number;
  safe_down: number;
  safe_global: boolean;
  safe_enabled: boolean;
  switch_id: number;
  color: Rgb;
  layer_bindings: [KeyBindingValue, KeyBindingValue, KeyBindingValue];
}

export interface KeyboardState {
  connected: boolean;
  device_name: string;
  layout_supported: boolean;
  uuid: number;
  firmware_raw: number;
  firmware_version: string;
  precision_rt: number;
  precision_distance: number;
  supported_switches: number[];
  adv_global_feature: number;
  adv_features: number[];
  rhythm_cap: RhythmCap;
  current_profile_idx: number;
  profiles: ProfileInfo[];
  polling_rate: PollingRate;
  win_lock: boolean;
  mac_mode: boolean;
  auto_calibrate: boolean;
  debounce_combo: boolean;
  main_light: MainLightConfig;
  side_light: SideLightConfig;
  keys: KeyFullState[];
  advanced_keys: AdvancedKeyConfig[];
}

export interface KeyDef {
  pos: number;
  row: number;
  col: number;
  x: number;
  y: number;
  w: number;
  h: number;
  label: string;
  default_win: number;
  default_fn1: number;
  default_fn2: number;
}

export type KeycodeCategory =
  | "basic"
  | "modifier"
  | "layer"
  | "multimedia"
  | "system"
  | "combination"
  | "mouse"
  | "special";

export interface KeycodeInfo {
  code: number;
  label: string;
  short_label: string;
  category: KeycodeCategory;
}

export interface LayoutMetadata {
  keys: KeyDef[];
  width_u: number;
  height_u: number;
  switches: SwitchInfo[];
  keycodes: KeycodeInfo[];
  macro_scancodes: string[];
}

export interface LightingSnapshot {
  main_light: MainLightConfig;
  side_light: SideLightConfig;
}

export interface ExportedProfile {
  version: number;
  model: string;
  name: string;
  polling_rate: PollingRate;
  win_lock: boolean;
  mac_mode: boolean;
  auto_calibrate: boolean;
  debounce_combo: boolean;
  main_light: MainLightConfig;
  side_light: SideLightConfig;
  keys: KeyFullState[];
  advanced_keys: AdvancedKeyConfig[];
  macros: MacroDef[];
}

export interface SavedProfile {
  id: string;
  name: string;
  created_at_unix: number;
  profile: ExportedProfile;
}

export interface RemoveSlotResult {
  state: KeyboardState;
  settings: AppSettings;
}

export type GameModeAction = "switch_profile" | "apply_preset";

export interface GameModePreset {
  id: string;
  name: string;
  description: string;
  is_builtin: boolean;
  is_default_office: boolean;
  enabled: boolean;
  processes: string[];
  action_type: GameModeAction;
  target_profile_idx: number;
  wasd_actuation_mm: number;
  ability_actuation_mm: number;
  jump_actuation_mm: number;
  other_actuation_mm: number;
  wasd_rt_enabled: boolean;
  wasd_rt_down_mm: number;
  wasd_rt_up_mm: number;
  deadzone_up_mm: number;
  deadzone_down_mm: number;
  socd_ad_enabled: boolean;
  socd_mode: SocdMode;
  win_lock: boolean;
}

export interface BackupInfo {
  saved_at_unix: number;
  applied_mode_name: string;
  profile_idx: number;
}

export interface AppSettings {
  hidden_profiles: number[];
  auto_game_mode_enabled: boolean;
  minimize_to_tray: boolean;
  active_mode_id: string;
  game_modes: GameModePreset[];
}

export interface GameModeChangedEvent {
  mode_id: string;
  mode_name: string;
  matched_process: string | null;
  state: KeyboardState;
}

export type NavTab =
  | "lighting"
  | "actuation"
  | "games"
  | "keymap"
  | "advanced"
  | "macros"
  | "settings";
