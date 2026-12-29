import { invoke } from "@tauri-apps/api/core";
import { listen, UnlistenFn } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  AppSettings,
  BackupInfo,
  KeyDef,
  KeyFullState,
  KeycodeInfo,
  KeyboardState,
  LayoutMetadata,
  MacroDef,
  SavedProfile,
  SwitchInfo,
  TravelSample,
} from "./types";
import { hexToRgb } from "./constants";

const isTauriRuntime = (): boolean =>
  typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

export const isPreviewMode = (): boolean => {
  if (typeof window === "undefined") return false;
  if (isTauriRuntime()) return false;
  return new URLSearchParams(window.location.search).get("preview") === "1";
};

export function getPreviewParams() {
  if (typeof window === "undefined") return new URLSearchParams();
  return new URLSearchParams(window.location.search);
}

// Exact 68-key layout mirror for browser screenshot preview (?preview=1)
const PREVIEW_KEYS: KeyDef[] = [
  { pos: 1, row: 0, col: 0, x: 0.0, y: 0.0, w: 1.0, h: 1.0, label: "Esc", default_win: 0x29, default_fn1: 0x29, default_fn2: 0x29 },
  { pos: 15, row: 0, col: 1, x: 1.0, y: 0.0, w: 1.0, h: 1.0, label: "1", default_win: 0x1e, default_fn1: 0x3a, default_fn2: 0x02000194 },
  { pos: 16, row: 0, col: 2, x: 2.0, y: 0.0, w: 1.0, h: 1.0, label: "2", default_win: 0x1f, default_fn1: 0x3b, default_fn2: 0x02000223 },
  { pos: 17, row: 0, col: 3, x: 3.0, y: 0.0, w: 1.0, h: 1.0, label: "3", default_win: 0x20, default_fn1: 0x3c, default_fn2: 0x0200018a },
  { pos: 18, row: 0, col: 4, x: 4.0, y: 0.0, w: 1.0, h: 1.0, label: "4", default_win: 0x21, default_fn1: 0x3d, default_fn2: 0x02000183 },
  { pos: 19, row: 0, col: 5, x: 5.0, y: 0.0, w: 1.0, h: 1.0, label: "5", default_win: 0x22, default_fn1: 0x3e, default_fn2: 0x020000b6 },
  { pos: 20, row: 0, col: 6, x: 6.0, y: 0.0, w: 1.0, h: 1.0, label: "6", default_win: 0x23, default_fn1: 0x3f, default_fn2: 0x020000b5 },
  { pos: 21, row: 0, col: 7, x: 7.0, y: 0.0, w: 1.0, h: 1.0, label: "7", default_win: 0x24, default_fn1: 0x40, default_fn2: 0x020000cd },
  { pos: 22, row: 0, col: 8, x: 8.0, y: 0.0, w: 1.0, h: 1.0, label: "8", default_win: 0x25, default_fn1: 0x41, default_fn2: 0x020000b7 },
  { pos: 23, row: 0, col: 9, x: 9.0, y: 0.0, w: 1.0, h: 1.0, label: "9", default_win: 0x26, default_fn1: 0x42, default_fn2: 0x020000e9 },
  { pos: 24, row: 0, col: 10, x: 10.0, y: 0.0, w: 1.0, h: 1.0, label: "0", default_win: 0x27, default_fn1: 0x43, default_fn2: 0x020000ea },
  { pos: 25, row: 0, col: 11, x: 11.0, y: 0.0, w: 1.0, h: 1.0, label: "- _", default_win: 0x2d, default_fn1: 0x44, default_fn2: 0x020000e2 },
  { pos: 26, row: 0, col: 12, x: 12.0, y: 0.0, w: 1.0, h: 1.0, label: "= +", default_win: 0x2e, default_fn1: 0x45, default_fn2: 0x02000192 },
  { pos: 27, row: 0, col: 13, x: 13.0, y: 0.0, w: 2.0, h: 1.0, label: "Backspace", default_win: 0x2a, default_fn1: 0x2a, default_fn2: 0x2a },
  { pos: 98, row: 0, col: 14, x: 15.0, y: 0.0, w: 1.0, h: 1.0, label: "Ins", default_win: 0x49, default_fn1: 0x49, default_fn2: 0x49 },

  { pos: 28, row: 1, col: 0, x: 0.0, y: 1.0, w: 1.5, h: 1.0, label: "Tab", default_win: 0x2b, default_fn1: 0x2b, default_fn2: 0x2b },
  { pos: 29, row: 1, col: 1, x: 1.5, y: 1.0, w: 1.0, h: 1.0, label: "Q", default_win: 0x14, default_fn1: 0x14, default_fn2: 0x14 },
  { pos: 30, row: 1, col: 2, x: 2.5, y: 1.0, w: 1.0, h: 1.0, label: "W", default_win: 0x1a, default_fn1: 0x1a, default_fn2: 0x1a },
  { pos: 31, row: 1, col: 3, x: 3.5, y: 1.0, w: 1.0, h: 1.0, label: "E", default_win: 0x08, default_fn1: 0x08, default_fn2: 0x08 },
  { pos: 32, row: 1, col: 4, x: 4.5, y: 1.0, w: 1.0, h: 1.0, label: "R", default_win: 0x15, default_fn1: 0x15, default_fn2: 0x15 },
  { pos: 33, row: 1, col: 5, x: 5.5, y: 1.0, w: 1.0, h: 1.0, label: "T", default_win: 0x17, default_fn1: 0x17, default_fn2: 0x17 },
  { pos: 34, row: 1, col: 6, x: 6.5, y: 1.0, w: 1.0, h: 1.0, label: "Y", default_win: 0x1c, default_fn1: 0x1c, default_fn2: 0x1c },
  { pos: 35, row: 1, col: 7, x: 7.5, y: 1.0, w: 1.0, h: 1.0, label: "U", default_win: 0x18, default_fn1: 0x18, default_fn2: 0x18 },
  { pos: 36, row: 1, col: 8, x: 8.5, y: 1.0, w: 1.0, h: 1.0, label: "I", default_win: 0x0c, default_fn1: 0x0c, default_fn2: 0x0c },
  { pos: 37, row: 1, col: 9, x: 9.5, y: 1.0, w: 1.0, h: 1.0, label: "O", default_win: 0x12, default_fn1: 0x12, default_fn2: 0x12 },
  { pos: 38, row: 1, col: 10, x: 10.5, y: 1.0, w: 1.0, h: 1.0, label: "P", default_win: 0x13, default_fn1: 0x47, default_fn2: 0x13 },
  { pos: 39, row: 1, col: 11, x: 11.5, y: 1.0, w: 1.0, h: 1.0, label: "[ {", default_win: 0x2f, default_fn1: 0x4a, default_fn2: 0x2f },
  { pos: 40, row: 1, col: 12, x: 12.5, y: 1.0, w: 1.0, h: 1.0, label: "] }", default_win: 0x30, default_fn1: 0x4d, default_fn2: 0x30 },
  { pos: 41, row: 1, col: 13, x: 13.5, y: 1.0, w: 1.5, h: 1.0, label: "\\ |", default_win: 0x31, default_fn1: 0x31, default_fn2: 0x31 },
  { pos: 99, row: 1, col: 14, x: 15.0, y: 1.0, w: 1.0, h: 1.0, label: "Del", default_win: 0x4c, default_fn1: 0x4c, default_fn2: 0x4c },

  { pos: 42, row: 2, col: 0, x: 0.0, y: 2.0, w: 1.75, h: 1.0, label: "Caps", default_win: 0x39, default_fn1: 0x39, default_fn2: 0x39 },
  { pos: 43, row: 2, col: 1, x: 1.75, y: 2.0, w: 1.0, h: 1.0, label: "A", default_win: 0x04, default_fn1: 0x0700000e, default_fn2: 0x04 },
  { pos: 44, row: 2, col: 2, x: 2.75, y: 2.0, w: 1.0, h: 1.0, label: "S", default_win: 0x16, default_fn1: 0x0700000f, default_fn2: 0x16 },
  { pos: 45, row: 2, col: 3, x: 3.75, y: 2.0, w: 1.0, h: 1.0, label: "D", default_win: 0x07, default_fn1: 0x07, default_fn2: 0x07 },
  { pos: 46, row: 2, col: 4, x: 4.75, y: 2.0, w: 1.0, h: 1.0, label: "F", default_win: 0x09, default_fn1: 0x09, default_fn2: 0x09 },
  { pos: 47, row: 2, col: 5, x: 5.75, y: 2.0, w: 1.0, h: 1.0, label: "G", default_win: 0x0a, default_fn1: 0x0a, default_fn2: 0x0a },
  { pos: 48, row: 2, col: 6, x: 6.75, y: 2.0, w: 1.0, h: 1.0, label: "H", default_win: 0x0b, default_fn1: 0x0b, default_fn2: 0x0b },
  { pos: 49, row: 2, col: 7, x: 7.75, y: 2.0, w: 1.0, h: 1.0, label: "J", default_win: 0x0d, default_fn1: 0x0d, default_fn2: 0x0d },
  { pos: 50, row: 2, col: 8, x: 8.75, y: 2.0, w: 1.0, h: 1.0, label: "K", default_win: 0x0e, default_fn1: 0x0e, default_fn2: 0x0e },
  { pos: 51, row: 2, col: 9, x: 9.75, y: 2.0, w: 1.0, h: 1.0, label: "L", default_win: 0x0f, default_fn1: 0x0f, default_fn2: 0x0f },
  { pos: 52, row: 2, col: 10, x: 10.75, y: 2.0, w: 1.0, h: 1.0, label: "; :", default_win: 0x33, default_fn1: 0x46, default_fn2: 0x33 },
  { pos: 53, row: 2, col: 11, x: 11.75, y: 2.0, w: 1.0, h: 1.0, label: "' \"", default_win: 0x34, default_fn1: 0x48, default_fn2: 0x34 },
  { pos: 54, row: 2, col: 12, x: 12.75, y: 2.0, w: 2.25, h: 1.0, label: "Enter", default_win: 0x28, default_fn1: 0x28, default_fn2: 0x28 },
  { pos: 102, row: 2, col: 13, x: 15.0, y: 2.0, w: 1.0, h: 1.0, label: "PgUp", default_win: 0x4b, default_fn1: 0x4b, default_fn2: 0x4b },

  { pos: 55, row: 3, col: 0, x: 0.0, y: 3.0, w: 2.25, h: 1.0, label: "LShift", default_win: 0x00020000, default_fn1: 0x00020000, default_fn2: 0x00020000 },
  { pos: 56, row: 3, col: 1, x: 2.25, y: 3.0, w: 1.0, h: 1.0, label: "Z", default_win: 0x1d, default_fn1: 0x1d, default_fn2: 0x1d },
  { pos: 57, row: 3, col: 2, x: 3.25, y: 3.0, w: 1.0, h: 1.0, label: "X", default_win: 0x1b, default_fn1: 0x1b, default_fn2: 0x1b },
  { pos: 58, row: 3, col: 3, x: 4.25, y: 3.0, w: 1.0, h: 1.0, label: "C", default_win: 0x06, default_fn1: 0x06, default_fn2: 0x06 },
  { pos: 59, row: 3, col: 4, x: 5.25, y: 3.0, w: 1.0, h: 1.0, label: "V", default_win: 0x19, default_fn1: 0x19, default_fn2: 0x19 },
  { pos: 60, row: 3, col: 5, x: 6.25, y: 3.0, w: 1.0, h: 1.0, label: "B", default_win: 0x05, default_fn1: 0x05, default_fn2: 0x05 },
  { pos: 61, row: 3, col: 6, x: 7.25, y: 3.0, w: 1.0, h: 1.0, label: "N", default_win: 0x11, default_fn1: 0x11, default_fn2: 0x11 },
  { pos: 62, row: 3, col: 7, x: 8.25, y: 3.0, w: 1.0, h: 1.0, label: "M", default_win: 0x10, default_fn1: 0x10, default_fn2: 0x10 },
  { pos: 63, row: 3, col: 8, x: 9.25, y: 3.0, w: 1.0, h: 1.0, label: ", <", default_win: 0x36, default_fn1: 0x36, default_fn2: 0x36 },
  { pos: 64, row: 3, col: 9, x: 10.25, y: 3.0, w: 1.0, h: 1.0, label: ". >", default_win: 0x37, default_fn1: 0x37, default_fn2: 0x37 },
  { pos: 65, row: 3, col: 10, x: 11.25, y: 3.0, w: 1.0, h: 1.0, label: "/ ?", default_win: 0x38, default_fn1: 0x38, default_fn2: 0x38 },
  { pos: 66, row: 3, col: 11, x: 12.25, y: 3.0, w: 1.75, h: 1.0, label: "RShift", default_win: 0x00200000, default_fn1: 0x00200000, default_fn2: 0x00200000 },
  { pos: 74, row: 3, col: 12, x: 14.0, y: 3.0, w: 1.0, h: 1.0, label: "↑", default_win: 0x52, default_fn1: 0x52, default_fn2: 0x52 },
  { pos: 103, row: 3, col: 13, x: 15.0, y: 3.0, w: 1.0, h: 1.0, label: "PgDn", default_win: 0x4e, default_fn1: 0x4e, default_fn2: 0x4e },

  { pos: 67, row: 4, col: 0, x: 0.0, y: 4.0, w: 1.25, h: 1.0, label: "LCtrl", default_win: 0x00010000, default_fn1: 0x00010000, default_fn2: 0x00010000 },
  { pos: 68, row: 4, col: 1, x: 1.25, y: 4.0, w: 1.25, h: 1.0, label: "Win", default_win: 0x00080000, default_fn1: 0x00080000, default_fn2: 0x00080000 },
  { pos: 69, row: 4, col: 2, x: 2.5, y: 4.0, w: 1.25, h: 1.0, label: "LAlt", default_win: 0x00040000, default_fn1: 0x00040000, default_fn2: 0x00040000 },
  { pos: 70, row: 4, col: 3, x: 3.75, y: 4.0, w: 6.25, h: 1.0, label: "Space", default_win: 0x2c, default_fn1: 0x2c, default_fn2: 0x2c },
  { pos: 71, row: 4, col: 4, x: 10.0, y: 4.0, w: 1.0, h: 1.0, label: "RAlt", default_win: 0x00400000, default_fn1: 0x00400000, default_fn2: 0x00400000 },
  { pos: 72, row: 4, col: 5, x: 11.0, y: 4.0, w: 1.0, h: 1.0, label: "Fn", default_win: 0x0d000000, default_fn1: 0x0d000000, default_fn2: 0x0d000000 },
  { pos: 73, row: 4, col: 6, x: 12.0, y: 4.0, w: 1.0, h: 1.0, label: "RCtrl", default_win: 0x00100000, default_fn1: 0x00100000, default_fn2: 0x00100000 },
  { pos: 76, row: 4, col: 7, x: 13.0, y: 4.0, w: 1.0, h: 1.0, label: "←", default_win: 0x50, default_fn1: 0x50, default_fn2: 0x50 },
  { pos: 75, row: 4, col: 8, x: 14.0, y: 4.0, w: 1.0, h: 1.0, label: "↓", default_win: 0x51, default_fn1: 0x51, default_fn2: 0x51 },
  { pos: 77, row: 4, col: 9, x: 15.0, y: 4.0, w: 1.0, h: 1.0, label: "→", default_win: 0x4f, default_fn1: 0x4f, default_fn2: 0x4f },
];

const PREVIEW_SWITCHES: SwitchInfo[] = [
  { id: 8, name_ru: "Black King Magnetic", name_en: "Black King Magnetic", max_travel_um: 3400, color_hex: "#b1f835" },
  { id: 1, name_ru: "Magnetic Jade Pro", name_en: "Magnetic Jade Pro", max_travel_um: 3400, color_hex: "#07fd56" },
  { id: 14, name_ru: "Uranus Magnetic", name_en: "Uranus", max_travel_um: 3400, color_hex: "#ffb500" },
];

const PREVIEW_KEYCODES: KeycodeInfo[] = [
  ...PREVIEW_KEYS.filter((k) => k.default_win < 0x100).map((k) => ({
    code: k.default_win,
    label: k.label,
    short_label: k.label,
    category: "basic" as const,
  })),
  { code: 0x00020000, label: "Левый Shift", short_label: "LShift", category: "modifier" },
  { code: 0x00010000, label: "Левый Ctrl", short_label: "LCtrl", category: "modifier" },
  { code: 0x00040000, label: "Левый Alt", short_label: "LAlt", category: "modifier" },
  { code: 0x00080000, label: "Клавиша Win", short_label: "Win", category: "modifier" },
  { code: 0x0d000000, label: "Слой Fn", short_label: "Fn", category: "layer" },
  { code: 0x020000e9, label: "Громкость +", short_label: "Vol+", category: "multimedia" },
  { code: 0x020000ea, label: "Громкость −", short_label: "Vol−", category: "multimedia" },
  { code: 0x020000cd, label: "Пауза / Старт", short_label: "Play", category: "multimedia" },
  { code: 0x01010100, label: "Левая кнопка мыши", short_label: "ЛКМ", category: "mouse" },
  { code: 0x01020100, label: "Правая кнопка мыши", short_label: "ПКМ", category: "mouse" },
];

function makePreviewState(): KeyboardState {
  const params = getPreviewParams();
  const modeParam = params.get("mode");
  const sideModeParam = params.get("sidemode");
  const mixParam = params.get("mix");
  const colorParam = params.get("color");
  const briParam = params.get("bri");
  const sideBriParam = params.get("sidebri");
  const parsedColor = colorParam ? hexToRgb(colorParam) : { r: 56, g: 189, b: 248 };
  const mainBrightness = briParam !== null ? Math.max(0, Math.min(20, Number(briParam))) : 16;
  const sideBrightness = sideBriParam !== null ? Math.max(0, Math.min(4, Number(sideBriParam))) : 4;

  const wasdSet = new Set([30, 43, 44, 45]);
  const keys: KeyFullState[] = PREVIEW_KEYS.map((def) => {
    const isWasd = wasdSet.has(def.pos);
    return {
      pos: def.pos,
      distance: isWasd ? 40 : 120,
      distance_global: !isWasd,
      rt_enabled: isWasd,
      rt_up: 15,
      rt_down: 15,
      rt_global: !isWasd,
      safe_up: 10,
      safe_down: 10,
      safe_global: true,
      safe_enabled: true,
      switch_id: 8,
      color: isWasd
        ? { r: 56, g: 189, b: 248 }
        : def.pos === 29 || def.pos === 31 || def.pos === 32
        ? { r: 168, g: 85, b: 247 }
        : { r: 18, g: 24, b: 40 },
      layer_bindings: [
        { kind: "keycode", code: def.default_win },
        { kind: "keycode", code: def.default_fn1 },
        { kind: "keycode", code: def.default_fn2 },
      ],
    };
  });

  return {
    connected: true,
    device_name: "AULA HERO 68 HE",
    layout_supported: true,
    uuid: 18691697672195,
    firmware_raw: 800,
    firmware_version: "v8.00",
    precision_rt: 10,
    precision_distance: 10,
    supported_switches: [8, 1, 14],
    adv_global_feature: 1,
    adv_features: [0, 1, 2, 3, 4, 5],
    rhythm_cap: { main: true, light_box: true },
    current_profile_idx: 0,
    profiles: [
      { index: 0, name: "Основной" },
      { index: 1, name: "Overwatch 2" },
      { index: 2, name: "Работа" },
    ],
    polling_rate: "hz8000",
    win_lock: true,
    mac_mode: false,
    auto_calibrate: true,
    debounce_combo: true,
    main_light: {
      mode: modeParam !== null ? Number(modeParam) : 11,
      mix_color: mixParam === null ? true : mixParam !== "0",
      color: parsedColor,
      brightness: mainBrightness,
      speed: 2,
    },
    side_light: {
      mode: sideModeParam !== null ? Number(sideModeParam) : 1,
      mix_color: mixParam === null ? true : mixParam !== "0",
      color: parsedColor,
      brightness: sideBrightness,
      speed: 2,
    },
    keys,
    advanced_keys: [
      { type: "socd", keys: [43, 45], mode: "last_input" },
    ],
  };
}

function makePreviewSettings(): AppSettings {
  const params = getPreviewParams();
  const autoParam = params.get("auto");
  const autoEnabled = autoParam === null ? false : autoParam === "1";
  return {
    hidden_profiles: [],
    auto_game_mode_enabled: autoEnabled,
    minimize_to_tray: true,
    active_mode_id: autoEnabled ? "overwatch" : "",
    game_modes: [
      {
        id: "office",
        name: "Обычный режим (Офис и печать)",
        description: "Переключает встроенный Слот 1 (Основной) для комфортной печати без перезаписи настроек.",
        is_builtin: true,
        is_default_office: true,
        enabled: true,
        processes: [],
        action_type: "switch_profile",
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
        socd_mode: "last_input",
        win_lock: false,
      },
      {
        id: "overwatch",
        name: "Overwatch 2",
        description: "Максимально резкие AD-стрейфы (WASD 0.4 мм + RT 0.15 мм + Snap Tap), защищённые способности Q/E/Shift.",
        is_builtin: true,
        is_default_office: false,
        enabled: true,
        processes: ["Overwatch.exe"],
        action_type: "apply_preset",
        target_profile_idx: 1,
        wasd_actuation_mm: 0.4,
        ability_actuation_mm: 1.3,
        jump_actuation_mm: 1.6,
        other_actuation_mm: 1.5,
        wasd_rt_enabled: true,
        wasd_rt_down_mm: 0.15,
        wasd_rt_up_mm: 0.15,
        deadzone_up_mm: 0.1,
        deadzone_down_mm: 0.1,
        socd_ad_enabled: true,
        socd_mode: "last_input",
        win_lock: true,
      },
      {
        id: "fps_clean",
        name: "Шутеры без SOCD (Valorant / Apex)",
        description: "Переключает встроенный Слот 3 без перезаписи настроек и возвращает исходный профиль после игры.",
        is_builtin: true,
        is_default_office: false,
        enabled: true,
        processes: ["VALORANT-Win64-Shipping.exe", "r5apex.exe"],
        action_type: "switch_profile",
        target_profile_idx: 2,
        wasd_actuation_mm: 0.3,
        ability_actuation_mm: 1.2,
        jump_actuation_mm: 1.5,
        other_actuation_mm: 1.5,
        wasd_rt_enabled: true,
        wasd_rt_down_mm: 0.15,
        wasd_rt_up_mm: 0.15,
        deadzone_up_mm: 0.1,
        deadzone_down_mm: 0.1,
        socd_ad_enabled: false,
        socd_mode: "neutral",
        win_lock: true,
      },
    ],
  };
}

function makeBlankPreviewKeys(): KeyFullState[] {
  return PREVIEW_KEYS.map((def) => ({
    pos: def.pos,
    distance: 180,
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
    color: { r: 0, g: 0, b: 0 },
    layer_bindings: [
      { kind: "keycode", code: def.default_win },
      { kind: "keycode", code: def.default_fn1 },
      { kind: "keycode", code: def.default_fn2 },
    ],
  }));
}

let previewStateCache: KeyboardState | null = null;
let previewSettingsCache: AppSettings | null = null;
let previewBackupCache: BackupInfo | null | undefined = undefined;
let previewSavedProfilesCache: SavedProfile[] = [
  {
    id: "pc_ow2_backup",
    name: "Overwatch 2 (мой пресет)",
    created_at_unix: 1735412000,
    profile: {
      version: 1,
      model: "AULA HERO 68 HE",
      name: "Overwatch 2 (мой пресет)",
      polling_rate: "hz8000",
      win_lock: true,
      mac_mode: false,
      auto_calibrate: true,
      debounce_combo: true,
      main_light: { mode: 11, mix_color: true, color: { r: 56, g: 189, b: 248 }, brightness: 16, speed: 2 },
      side_light: { mode: 1, mix_color: true, color: { r: 56, g: 189, b: 248 }, brightness: 4, speed: 2 },
      keys: makeBlankPreviewKeys(),
      advanced_keys: [{ type: "socd", keys: [43, 45], mode: "last_input" }],
      macros: [],
    },
  },
];
let previewAutostartCache = false;
let previewMacrosCache: MacroDef[] = [
  {
    name: "Диспетчер задач",
    steps: [
      { name: "ControlLeft", is_up: false, duration_ms: 20 },
      { name: "ShiftLeft", is_up: false, duration_ms: 20 },
      { name: "Escape", is_up: false, duration_ms: 30 },
      { name: "Escape", is_up: true, duration_ms: 20 },
    ],
  },
];

const previewListeners = new Map<string, Set<(ev: { payload: unknown }) => void>>();
let travelDemoTimer: number | null = null;

function emitPreview(event: string, payload: unknown) {
  previewListeners.get(event)?.forEach((fn) => fn({ payload }));
}

export async function safeInvoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  if (!isPreviewMode()) {
    return invoke<T>(cmd, args);
  }
  if (!previewStateCache) previewStateCache = makePreviewState();

  switch (cmd) {
    case "get_layout_metadata": {
      const meta: LayoutMetadata = {
        keys: PREVIEW_KEYS,
        width_u: 16.0,
        height_u: 5.0,
        switches: PREVIEW_SWITCHES,
        keycodes: PREVIEW_KEYCODES,
        macro_scancodes: ["ControlLeft", "ShiftLeft", "Escape", "Space", "KeyG", "Enter"],
      };
      return meta as T;
    }
    case "connect_and_sync":
      return structuredClone(previewStateCache) as T;
    case "read_lighting_state":
      return structuredClone({
        main_light: previewStateCache.main_light,
        side_light: previewStateCache.side_light,
      }) as T;
    case "list_saved_profiles":
      return structuredClone(previewSavedProfilesCache) as T;
    case "save_pc_profile": {
      const saved = args?.saved as SavedProfile;
      if (saved) {
        const idx = previewSavedProfilesCache.findIndex((p) => p.id === saved.id);
        if (idx >= 0) previewSavedProfilesCache[idx] = structuredClone(saved);
        else previewSavedProfilesCache.push(structuredClone(saved));
      }
      return structuredClone(previewSavedProfilesCache) as T;
    }
    case "delete_pc_profile": {
      const id = String(args?.id ?? "");
      previewSavedProfilesCache = previewSavedProfilesCache.filter((p) => p.id !== id);
      return structuredClone(previewSavedProfilesCache) as T;
    }
    case "rename_pc_profile": {
      const id = String(args?.id ?? "");
      const name = String(args?.name ?? "").trim();
      if (!name) throw new Error("Название профиля не может быть пустым");
      previewSavedProfilesCache = previewSavedProfilesCache.map((p) =>
        p.id === id ? { ...p, name, profile: { ...p.profile, name } } : p
      );
      return structuredClone(previewSavedProfilesCache) as T;
    }
    case "replace_pc_profile_with_blank": {
      const id = String(args?.id ?? "");
      previewSavedProfilesCache = previewSavedProfilesCache.map((p) =>
        p.id === id
          ? {
              ...p,
              profile: {
                ...p.profile,
                win_lock: false,
                mac_mode: false,
                main_light: { mode: 11, mix_color: true, color: { r: 56, g: 189, b: 248 }, brightness: 16, speed: 2 },
                side_light: { mode: 1, mix_color: true, color: { r: 56, g: 189, b: 248 }, brightness: 4, speed: 2 },
                keys: makeBlankPreviewKeys(),
                advanced_keys: [],
                macros: [],
              },
            }
          : p
      );
      return structuredClone(previewSavedProfilesCache) as T;
    }
    case "apply_pc_profile": {
      if (!previewSettingsCache) previewSettingsCache = makePreviewSettings();
      const id = String(args?.id ?? "");
      const targetSlot = args?.targetSlot;
      const found = previewSavedProfilesCache.find((p) => p.id === id);
      if (found) {
        if (typeof targetSlot === "number" && targetSlot >= 0 && targetSlot <= 2) {
          previewStateCache.current_profile_idx = targetSlot;
          previewSettingsCache.hidden_profiles = previewSettingsCache.hidden_profiles.filter((x) => x !== targetSlot);
        }
        const slotIdx = previewStateCache.current_profile_idx;
        previewStateCache.profiles = previewStateCache.profiles.map((p) =>
          p.index === slotIdx ? { ...p, name: found.name } : p
        );
        previewStateCache.main_light = structuredClone(found.profile.main_light);
        previewStateCache.side_light = structuredClone(found.profile.side_light);
        previewStateCache.advanced_keys = structuredClone(found.profile.advanced_keys);
        if (found.profile.keys.length > 0) {
          previewStateCache.keys = structuredClone(found.profile.keys);
        }
      }
      return structuredClone(previewStateCache) as T;
    }
    case "remove_onboard_profile_slot": {
      if (!previewSettingsCache) previewSettingsCache = makePreviewSettings();
      const idx = Math.max(0, Math.min(2, Number(args?.idx ?? 0)));
      const remaining = [0, 1, 2].filter(
        (p) => p !== idx && !previewSettingsCache!.hidden_profiles.includes(p)
      );
      if (remaining.length === 0) {
        throw new Error("Нельзя убрать последний оставшийся слот памяти клавиатуры.");
      }
      if (!previewSettingsCache.hidden_profiles.includes(idx)) {
        previewSettingsCache.hidden_profiles.push(idx);
        previewSettingsCache.hidden_profiles.sort((a, b) => a - b);
      }
      previewStateCache.profiles = previewStateCache.profiles.map((p) =>
        p.index === idx ? { ...p, name: `Свободный слот ${idx + 1}` } : p
      );
      if (previewStateCache.current_profile_idx === idx) {
        previewStateCache.current_profile_idx = remaining[0];
        previewStateCache.advanced_keys = [];
      }
      previewSettingsCache.active_mode_id = "";
      return structuredClone({
        state: previewStateCache,
        settings: previewSettingsCache,
      }) as T;
    }
    case "rename_profile": {
      const idx = Number(args?.idx ?? 0);
      const name = String(args?.name ?? "").trim();
      previewStateCache.profiles = previewStateCache.profiles.map((p) =>
        p.index === idx ? { ...p, name: name || `Профиль ${idx + 1}` } : p
      );
      return undefined as T;
    }
    case "reset_active_profile_slot": {
      const idx = Number(args?.idx ?? 0);
      previewStateCache.current_profile_idx = idx;
      previewStateCache.profiles = previewStateCache.profiles.map((p) =>
        p.index === idx ? { ...p, name: `Профиль ${idx + 1}` } : p
      );
      previewStateCache.keys = makeBlankPreviewKeys();
      previewStateCache.advanced_keys = [];
      return structuredClone(previewStateCache) as T;
    }
    case "duplicate_onboard_profile": {
      const dst = Number(args?.targetIdx ?? 1);
      const newName = String(args?.newName ?? `Профиль ${dst + 1}`);
      previewStateCache.current_profile_idx = dst;
      previewStateCache.profiles = previewStateCache.profiles.map((p) =>
        p.index === dst ? { ...p, name: newName } : p
      );
      return structuredClone(previewStateCache) as T;
    }
    case "create_new_onboard_profile": {
      const dst = Number(args?.targetIdx ?? 1);
      const newName = String(args?.newName ?? `Профиль ${dst + 1}`);
      previewStateCache.current_profile_idx = dst;
      previewStateCache.profiles = previewStateCache.profiles.map((p) =>
        p.index === dst ? { ...p, name: newName } : p
      );
      previewStateCache.advanced_keys = [];
      return structuredClone(previewStateCache) as T;
    }
    case "switch_profile": {
      const idx = Number(args?.idx ?? 0);
      previewStateCache.current_profile_idx = idx;
      return structuredClone(previewStateCache) as T;
    }
    case "get_autostart_enabled":
      return previewAutostartCache as T;
    case "set_autostart_enabled":
      previewAutostartCache = Boolean(args?.enabled);
      return previewAutostartCache as T;
    case "load_macros":
      return structuredClone(previewMacrosCache) as T;
    case "save_and_sync_macros":
      if (args?.macros) previewMacrosCache = structuredClone(args.macros as MacroDef[]);
      return undefined as T;
    case "get_app_settings":
      if (!previewSettingsCache) previewSettingsCache = makePreviewSettings();
      return structuredClone(previewSettingsCache) as T;
    case "save_app_settings":
      previewSettingsCache = structuredClone(args?.settings as AppSettings);
      return structuredClone(previewSettingsCache) as T;
    case "get_profile_backup_info":
      if (previewBackupCache === undefined) {
        previewBackupCache =
          getPreviewParams().get("backup") === "1"
            ? { saved_at_unix: 1735412000, applied_mode_name: "Overwatch 2", profile_idx: 0 }
            : null;
      }
      return structuredClone(previewBackupCache) as T;
    case "restore_profile_backup_now":
      previewBackupCache = null;
      if (previewSettingsCache) previewSettingsCache.active_mode_id = "";
      return structuredClone(previewStateCache) as T;
    case "get_running_processes":
      return ["svchost.exe", "explorer.exe", "Overwatch.exe", "Discord.exe", "chrome.exe"] as T;
    case "apply_game_mode_now":
      if (!previewSettingsCache) previewSettingsCache = makePreviewSettings();
      if (args?.modeId) {
        const mode = previewSettingsCache.game_modes.find((m) => m.id === String(args.modeId));
        previewSettingsCache.active_mode_id = String(args.modeId);
        if (mode?.action_type === "switch_profile") {
          previewStateCache.current_profile_idx = mode.target_profile_idx;
        } else if (mode && !previewBackupCache) {
          previewBackupCache = { saved_at_unix: Math.floor(Date.now() / 1000), applied_mode_name: mode.name, profile_idx: previewStateCache.current_profile_idx };
        }
      }
      return structuredClone(previewStateCache) as T;
    case "start_travel_test": {
      if (travelDemoTimer) window.clearInterval(travelDemoTimer);
      let phase = 0;
      const emit = () => {
        phase += 0.35;
        const samples: TravelSample[] = [
          { pos: 30, distance: Math.round((0.5 + 0.5 * Math.sin(phase)) * 280), ad: 1850, pressed: Math.sin(phase) > 0.1 },
          { pos: 43, distance: Math.round((0.5 + 0.5 * Math.sin(phase + 1.6)) * 220), ad: 1620, pressed: Math.sin(phase + 1.6) > 0.25 },
          { pos: 45, distance: Math.round((0.5 + 0.5 * Math.sin(phase + 3.1)) * 180), ad: 1410, pressed: false },
          { pos: 70, distance: Math.round((0.5 + 0.5 * Math.sin(phase + 0.7)) * 310), ad: 2100, pressed: Math.sin(phase + 0.7) > 0 },
        ];
        emitPreview("travel:update", samples);
      };
      emit();
      travelDemoTimer = window.setInterval(emit, 60);
      return undefined as T;
    }
    case "stop_travel_test":
      if (travelDemoTimer) {
        window.clearInterval(travelDemoTimer);
        travelDemoTimer = null;
      }
      return undefined as T;
    default:
      return undefined as T;
  }
}

export async function safeListen<T>(
  event: string,
  handler: (ev: { payload: T }) => void
): Promise<UnlistenFn> {
  if (!isPreviewMode()) {
    return listen<T>(event, handler);
  }
  if (!previewListeners.has(event)) previewListeners.set(event, new Set());
  const wrapped = handler as (ev: { payload: unknown }) => void;
  previewListeners.get(event)!.add(wrapped);
  return () => {
    previewListeners.get(event)?.delete(wrapped);
  };
}

export async function safeSetTitle(title: string): Promise<void> {
  if (isPreviewMode()) {
    document.title = title;
    return;
  }
  try {
    await getCurrentWindow().setTitle(title);
  } catch {
    // ignore
  }
}

export interface AppUpdateInfo {
  version: string;
  body?: string;
  downloadAndInstall: (onProgress?: (pct: number) => void) => Promise<void>;
}

export async function getAppVersion(): Promise<string> {
  if (isPreviewMode()) return "1.0.0";
  try {
    const { getVersion } = await import("@tauri-apps/api/app");
    return await getVersion();
  } catch {
    return "1.0.0";
  }
}

export async function checkForAppUpdate(): Promise<AppUpdateInfo | null> {
  if (isPreviewMode()) return null;
  const { check } = await import("@tauri-apps/plugin-updater");
  const update = await check();
  if (!update) return null;
  return {
    version: update.version,
    body: update.body,
    downloadAndInstall: async (onProgress) => {
      let totalBytes = 0;
      let downloadedBytes = 0;
      await safeInvoke("prepare_for_update");
      await update.downloadAndInstall((event) => {
        if (event.event === "Started") {
          totalBytes = event.data.contentLength ?? 0;
          downloadedBytes = 0;
          onProgress?.(0);
        } else if (event.event === "Progress") {
          downloadedBytes += event.data.chunkLength;
          if (totalBytes > 0) {
            onProgress?.(Math.min(100, Math.round((downloadedBytes / totalBytes) * 100)));
          }
        } else if (event.event === "Finished") {
          onProgress?.(100);
        }
      });
      const { relaunch } = await import("@tauri-apps/plugin-process");
      await relaunch();
    },
  };
}
