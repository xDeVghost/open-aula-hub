import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { open, save } from "@tauri-apps/plugin-dialog";
import { readTextFile, writeTextFile } from "@tauri-apps/plugin-fs";
import {
  AppUpdateInfo,
  checkForAppUpdate,
  getAppVersion,
  getPreviewParams,
  isPreviewMode,
  safeInvoke,
  safeListen,
  safeSetTitle,
} from "./tauriBridge";
import {
  Sparkles,
  Gauge,
  Gamepad2,
  Keyboard,
  Zap,
  Terminal,
  Settings,
  Sun,
  Moon,
  RefreshCw,
  PlugZap,
  CheckCircle2,
  AlertCircle,
  ChevronDown,
  Plus,
  Copy,
} from "lucide-react";
import {
  AdvancedKeyConfig,
  AppSettings,
  BackupInfo,
  CalibrateSample,
  ExportedProfile,
  GameModeChangedEvent,
  KeyDistance,
  KeyMapping,
  KeyRapidTrigger,
  KeyRgb,
  KeySafeArea,
  KeySwitchType,
  KeyboardState,
  LayoutMetadata,
  LightingSnapshot,
  MacroDef,
  MainLightConfig,
  NavTab,
  PollingRate,
  RemoveSlotResult,
  Rgb,
  SavedProfile,
  SideLightConfig,
  TravelSample,
} from "./types";
import { KeyboardCanvas, KeyboardMode } from "./components/KeyboardCanvas";
import { SideLightCanvas } from "./components/SideLightCanvas";
import { ProfileActionModal, ProfileModalState } from "./components/ProfileActionModal";
import { LightingSubTab, LightingView } from "./views/LightingView";
import { ActuationView } from "./views/ActuationView";
import { GameModesView } from "./views/GameModesView";
import { KeymapView } from "./views/KeymapView";
import { AdvancedKeysView, EditorKind } from "./views/AdvancedKeysView";
import { MacrosView } from "./views/MacrosView";
import { SettingsView } from "./views/SettingsView";

interface ToastMsg {
  id: number;
  text: string;
  type: "ok" | "err";
}

const NAV_ITEMS: Array<{ id: NavTab; label: string; icon: React.ReactNode }> = [
  { id: "lighting", label: "Подсветка", icon: <Sparkles className="w-[18px] h-[18px]" /> },
  { id: "actuation", label: "Магнитный ход", icon: <Gauge className="w-[18px] h-[18px]" /> },
  { id: "games", label: "Игры и режимы", icon: <Gamepad2 className="w-[18px] h-[18px]" /> },
  { id: "keymap", label: "Клавиши и слои", icon: <Keyboard className="w-[18px] h-[18px]" /> },
  { id: "advanced", label: "Игровые функции", icon: <Zap className="w-[18px] h-[18px]" /> },
  { id: "macros", label: "Макросы", icon: <Terminal className="w-[18px] h-[18px]" /> },
  { id: "settings", label: "Настройки", icon: <Settings className="w-[18px] h-[18px]" /> },
];

export function App() {
  const [theme, setTheme] = useState<"dark" | "light">(() => {
    const p = getPreviewParams().get("theme");
    if (isPreviewMode() && (p === "dark" || p === "light")) return p;
    return (localStorage.getItem("aula-theme") as "dark" | "light") || "dark";
  });
  const [meta, setMeta] = useState<LayoutMetadata | null>(null);
  const [kb, setKb] = useState<KeyboardState | null>(null);
  const [appSettings, setAppSettings] = useState<AppSettings>({
    hidden_profiles: [],
    auto_game_mode_enabled: false,
    minimize_to_tray: true,
    active_mode_id: "",
    game_modes: [],
  });
  const [savedProfiles, setSavedProfiles] = useState<SavedProfile[]>([]);
  const [activePcProfileId, setActivePcProfileId] = useState<string | null>(null);
  const suppressPcAutoSaveRef = useRef<boolean>(false);
  const pcAutoSaveTimerRef = useRef<number | null>(null);
  const [autostartEnabled, setAutostartEnabled] = useState(false);
  const [profileModal, setProfileModal] = useState<ProfileModalState | null>(null);
  const [profileModalBusy, setProfileModalBusy] = useState(false);
  const [backupInfo, setBackupInfo] = useState<BackupInfo | null>(null);
  const [restoringBackup, setRestoringBackup] = useState(false);
  const [appVersion, setAppVersion] = useState("1.0.0");
  const [updateStatus, setUpdateStatus] = useState<
    "idle" | "checking" | "available" | "up_to_date" | "downloading" | "error"
  >("idle");
  const [availableUpdate, setAvailableUpdate] = useState<AppUpdateInfo | null>(null);
  const [updateProgress, setUpdateProgress] = useState(0);
  const [updateError, setUpdateError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [applyingModeId, setApplyingModeId] = useState<string | null>(null);

  const [tab, setTab] = useState<NavTab>(() => {
    const p = getPreviewParams().get("tab") as NavTab | null;
    if (isPreviewMode() && p) return p;
    return "lighting";
  });
  const [lightSubTab, setLightSubTab] = useState<LightingSubTab>(() => {
    const p = getPreviewParams().get("subtab") as LightingSubTab | null;
    if (isPreviewMode() && p) return p;
    return "main";
  });
  const [advInitialEditor] = useState<EditorKind>(() => {
    const p = getPreviewParams().get("adv") as EditorKind;
    if (isPreviewMode() && p) return p;
    return "socd";
  });
  const [gameInitialEditId] = useState<string | null>(() => {
    if (!isPreviewMode()) return null;
    return getPreviewParams().get("editgame");
  });
  const [keymapInitCat, setKeymapInitCat] = useState<"basic" | "macro">("basic");
  const [activeLayer, setActiveLayer] = useState(0);
  const [selectedPositions, setSelectedPositions] = useState<number[]>([]);
  const [brushColor, setBrushColor] = useState<Rgb>({ r: 56, g: 189, b: 248 });
  const [macros, setMacros] = useState<MacroDef[]>([]);

  const [travelRunning, setTravelRunning] = useState(false);
  const [travelMap, setTravelMap] = useState<Map<number, TravelSample>>(new Map());
  const [calibrateRunning, setCalibrateRunning] = useState(false);
  const [calibrateMap, setCalibrateMap] = useState<Map<number, CalibrateSample>>(new Map());

  const [toast, setToast] = useState<ToastMsg | null>(null);
  const toastTimer = useRef<number | null>(null);
  const debounceRefs = useRef<Record<string, number>>({});
  const throttleState = useRef<Record<string, { last: number; pending?: () => void }>>({});
  const lastLightWriteAtRef = useRef<number>(0);

  const showToast = useCallback((text: string, type: "ok" | "err" = "ok") => {
    setToast({ id: Date.now(), text, type });
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 2600);
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem("aula-theme", theme);
  }, [theme]);

  const schedule = useCallback((key: string, fn: () => void, ms = 80) => {
    if (debounceRefs.current[key]) window.clearTimeout(debounceRefs.current[key]);
    debounceRefs.current[key] = window.setTimeout(fn, ms);
  }, []);

  // Leading + trailing throttle so lighting drags update immediately AND smoothly
  const sendThrottled = useCallback((key: string, fn: () => void, ms = 45, immediate = false) => {
    if (immediate) {
      if (debounceRefs.current[key]) {
        window.clearTimeout(debounceRefs.current[key]);
        delete debounceRefs.current[key];
      }
      throttleState.current[key] = { last: performance.now() };
      fn();
      return;
    }
    const now = performance.now();
    const st = throttleState.current[key] ?? { last: 0 };
    if (now - st.last >= ms) {
      st.last = now;
      st.pending = undefined;
      throttleState.current[key] = st;
      fn();
    } else {
      st.pending = fn;
      throttleState.current[key] = st;
      if (!debounceRefs.current[key]) {
        debounceRefs.current[key] = window.setTimeout(() => {
          delete debounceRefs.current[key];
          const cur = throttleState.current[key];
          if (cur?.pending) {
            const p = cur.pending;
            cur.pending = undefined;
            cur.last = performance.now();
            p();
          }
        }, Math.max(10, ms - (now - st.last)));
      }
    }
  }, []);

  const connect = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const [m, savedMacros, settings, backup, pcProfiles, autoStart] = await Promise.all([
        safeInvoke<LayoutMetadata>("get_layout_metadata"),
        safeInvoke<MacroDef[]>("load_macros"),
        safeInvoke<AppSettings>("get_app_settings"),
        safeInvoke<BackupInfo | null>("get_profile_backup_info"),
        safeInvoke<SavedProfile[]>("list_saved_profiles"),
        safeInvoke<boolean>("get_autostart_enabled"),
      ]);
      setMeta(m);
      setMacros(savedMacros);
      setAppSettings(settings);
      setBackupInfo(backup ?? null);
      setSavedProfiles(pcProfiles ?? []);
      setAutostartEnabled(Boolean(autoStart));
      const state = await safeInvoke<KeyboardState>("connect_and_sync");
      setKb(state);
      await safeSetTitle(state.device_name);
      if (isPreviewMode() && getPreviewParams().get("travel") === "1") {
        await safeInvoke("start_travel_test");
        setTravelRunning(true);
      } else if (!isPreviewMode()) {
        showToast(`Подключено: ${state.device_name} (${state.firmware_version})`);
      }
    } catch (e) {
      setErrorMsg(String(e));
      setKb(null);
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    connect();
  }, [connect]);

  useEffect(() => {
    if (isPreviewMode()) return;
    getAppVersion().then((v) => setAppVersion(v)).catch(() => {});
    const timer = window.setTimeout(async () => {
      try {
        const upd = await checkForAppUpdate();
        if (upd) {
          setAvailableUpdate(upd);
          setUpdateStatus("available");
          showToast(`Доступно обновление v${upd.version} — откройте «Настройки»`);
        }
      } catch {
        // Offline-first: ignore startup check failures silently
      }
    }, 2000);
    return () => window.clearTimeout(timer);
  }, [showToast]);

  const handleCheckUpdates = useCallback(async () => {
    setUpdateStatus("checking");
    setUpdateError(null);
    try {
      const upd = await checkForAppUpdate();
      if (upd) {
        setAvailableUpdate(upd);
        setUpdateStatus("available");
        showToast(`Найдена новая версия v${upd.version}`);
      } else {
        setAvailableUpdate(null);
        setUpdateStatus("up_to_date");
      }
    } catch (e) {
      setUpdateStatus("error");
      setUpdateError(String(e));
    }
  }, [showToast]);

  const handleInstallUpdate = useCallback(async () => {
    if (!availableUpdate) return;
    setUpdateStatus("downloading");
    setUpdateProgress(0);
    setUpdateError(null);
    try {
      await availableUpdate.downloadAndInstall((pct) => setUpdateProgress(pct));
    } catch (e) {
      setUpdateStatus("error");
      setUpdateError(`Не удалось установить обновление: ${String(e)}`);
      showToast(`Ошибка обновления: ${String(e)}`, "err");
    }
  }, [availableUpdate, showToast]);

  useEffect(() => {
    let unlistenTravel: (() => void) | undefined;
    let unlistenCal: (() => void) | undefined;
    let unlistenGame: (() => void) | undefined;

    safeListen<TravelSample[]>("travel:update", (ev) => {
      setTravelMap((prev) => {
        const next = new Map(prev);
        for (const s of ev.payload) next.set(s.pos, s);
        return next;
      });
    }).then((fn) => { unlistenTravel = fn; });

    safeListen<CalibrateSample[]>("calibrate:update", (ev) => {
      setCalibrateMap((prev) => {
        const next = new Map(prev);
        for (const s of ev.payload) next.set(s.pos, s);
        return next;
      });
    }).then((fn) => { unlistenCal = fn; });

    safeListen<GameModeChangedEvent>("game-mode:changed", (ev) => {
      setKb(ev.payload.state);
      setAppSettings((prev) => ({ ...prev, active_mode_id: ev.payload.mode_id }));
      safeInvoke<BackupInfo | null>("get_profile_backup_info")
        .then((b) => setBackupInfo(b ?? null))
        .catch(() => {});
      showToast(
        ev.payload.matched_process
          ? `Игра обнаружена (${ev.payload.matched_process}) → ${ev.payload.mode_name}`
          : ev.payload.mode_name
      );
    }).then((fn) => { unlistenGame = fn; });

    return () => {
      unlistenTravel?.();
      unlistenCal?.();
      unlistenGame?.();
    };
  }, [showToast]);

  useEffect(() => {
    if (tab !== "actuation") {
      if (travelRunning) {
        safeInvoke("stop_travel_test");
        setTravelRunning(false);
      }
      if (calibrateRunning) {
        safeInvoke("stop_calibration");
        setCalibrateRunning(false);
      }
    }
  }, [tab, travelRunning, calibrateRunning]);

  const handleSyncLightingFromDevice = useCallback(
    async (silent = false) => {
      if (!kb) return;
      try {
        const snap = await safeInvoke<LightingSnapshot>("read_lighting_state");
        if (!snap) return;
        const mlChanged =
          snap.main_light.mode !== kb.main_light.mode ||
          snap.main_light.mix_color !== kb.main_light.mix_color ||
          snap.main_light.brightness !== kb.main_light.brightness ||
          snap.main_light.speed !== kb.main_light.speed ||
          snap.main_light.color.r !== kb.main_light.color.r ||
          snap.main_light.color.g !== kb.main_light.color.g ||
          snap.main_light.color.b !== kb.main_light.color.b;
        const slChanged =
          snap.side_light.mode !== kb.side_light.mode ||
          snap.side_light.mix_color !== kb.side_light.mix_color ||
          snap.side_light.brightness !== kb.side_light.brightness ||
          snap.side_light.speed !== kb.side_light.speed ||
          snap.side_light.color.r !== kb.side_light.color.r ||
          snap.side_light.color.g !== kb.side_light.color.g ||
          snap.side_light.color.b !== kb.side_light.color.b;
        if (mlChanged || slChanged) {
          setKb((prev) =>
            prev
              ? { ...prev, main_light: snap.main_light, side_light: snap.side_light }
              : prev
          );
        }
        if (!silent) {
          showToast("Подсветка считана с клавиатуры");
        }
      } catch (e) {
        if (!silent) {
          showToast(`Не удалось считать подсветку: ${String(e)}`, "err");
        }
      }
    },
    [kb, showToast]
  );

  // Read-only poll of lighting parameters every 1.5s while Lighting tab is open (outside preview mode)
  useEffect(() => {
    if (tab !== "lighting" || !kb || isPreviewMode()) return;
    const id = window.setInterval(() => {
      if (document.hidden) return;
      if (performance.now() - lastLightWriteAtRef.current < 1000) return;
      void handleSyncLightingFromDevice(true);
    }, 1500);
    return () => window.clearInterval(id);
  }, [tab, kb, handleSyncLightingFromDevice]);

  // ---------------- Handlers ----------------

  const handleUpdateMainLight = (cfg: MainLightConfig, immediate = false) => {
    if (!kb) return;
    lastLightWriteAtRef.current = performance.now();
    setKb({ ...kb, main_light: cfg });
    sendThrottled("main_light", async () => {
      try {
        lastLightWriteAtRef.current = performance.now();
        await safeInvoke("set_main_light", { cfg });
      } catch (e) {
        showToast(`Ошибка подсветки: ${String(e)}`, "err");
      }
    }, 45, immediate);
  };

  const handleUpdateSideLight = (cfg: SideLightConfig, immediate = false) => {
    if (!kb) return;
    lastLightWriteAtRef.current = performance.now();
    setKb({ ...kb, side_light: cfg });
    sendThrottled("side_light", async () => {
      try {
        lastLightWriteAtRef.current = performance.now();
        await safeInvoke("set_side_light", { cfg });
      } catch (e) {
        showToast(`Ошибка боковой подсветки: ${String(e)}`, "err");
      }
    }, 45, immediate);
  };

  const handleApplyCustomBatch = async (items: KeyRgb[]) => {
    if (!kb) return;
    const map = new Map(items.map((i) => [i.pos, i.color]));
    setKb({
      ...kb,
      keys: kb.keys.map((k) => (map.has(k.pos) ? { ...k, color: map.get(k.pos)! } : k)),
    });
    try {
      await safeInvoke("set_custom_light", { colors: items });
    } catch (e) {
      showToast(`Ошибка поклавишной подсветки: ${String(e)}`, "err");
    }
  };

  const handlePaintKey = (pos: number, erase: boolean) => {
    if (!kb) return;
    const color = erase ? { r: 0, g: 0, b: 0 } : brushColor;
    if (kb.main_light.mode !== 19) handleUpdateMainLight({ ...kb.main_light, mode: 19 }, true);
    handleApplyCustomBatch([{ pos, color }]);
  };

  const handleSaveDistances = (items: KeyDistance[]) => {
    if (!kb) return;
    const map = new Map(items.map((i) => [i.pos, i]));
    setKb({
      ...kb,
      keys: kb.keys.map((k) => {
        const u = map.get(k.pos);
        return u ? { ...k, distance: u.distance, distance_global: u.is_global } : k;
      }),
    });
    schedule("distances", async () => {
      try {
        await safeInvoke("set_distances", { items });
      } catch (e) {
        showToast(`Ошибка сохранения хода: ${String(e)}`, "err");
      }
    }, 100);
  };

  const handleSaveRt = (items: KeyRapidTrigger[]) => {
    if (!kb) return;
    const map = new Map(items.map((i) => [i.pos, i]));
    setKb({
      ...kb,
      keys: kb.keys.map((k) => {
        const u = map.get(k.pos);
        return u ? { ...k, rt_enabled: u.enabled, rt_up: u.rt_up, rt_down: u.rt_down, rt_global: u.is_global } : k;
      }),
    });
    schedule("rt", async () => {
      try {
        await safeInvoke("set_rt", { items });
      } catch (e) {
        showToast(`Ошибка Rapid Trigger: ${String(e)}`, "err");
      }
    }, 100);
  };

  const handleSaveSafeAreas = (items: KeySafeArea[]) => {
    if (!kb) return;
    const map = new Map(items.map((i) => [i.pos, i]));
    setKb({
      ...kb,
      keys: kb.keys.map((k) => {
        const u = map.get(k.pos);
        return u ? { ...k, safe_up: u.up, safe_down: u.down, safe_global: u.is_global, safe_enabled: u.enabled } : k;
      }),
    });
    schedule("safe", async () => {
      try {
        await safeInvoke("set_safe_areas", { items });
      } catch (e) {
        showToast(`Ошибка мёртвых зон: ${String(e)}`, "err");
      }
    }, 100);
  };

  const handleSaveSwitches = async (items: KeySwitchType[]) => {
    if (!kb) return;
    const map = new Map(items.map((i) => [i.pos, i.switch_id]));
    setKb({
      ...kb,
      keys: kb.keys.map((k) => (map.has(k.pos) ? { ...k, switch_id: map.get(k.pos)! } : k)),
    });
    try {
      await safeInvoke("set_key_types", { items });
      showToast("Тип переключателя применён");
    } catch (e) {
      showToast(`Ошибка переключателя: ${String(e)}`, "err");
    }
  };

  const handleToggleTravel = async () => {
    if (travelRunning) {
      await safeInvoke("stop_travel_test");
      setTravelRunning(false);
      setTravelMap(new Map());
    } else {
      try {
        setCalibrateRunning(false);
        setTravelMap(new Map());
        await safeInvoke("start_travel_test");
        setTravelRunning(true);
      } catch (e) {
        showToast(`Не удалось запустить тест хода: ${String(e)}`, "err");
      }
    }
  };

  const handleToggleCalibrate = async () => {
    if (calibrateRunning) {
      await safeInvoke("stop_calibration");
      setCalibrateRunning(false);
      showToast("Калибровка завершена");
    } else {
      try {
        setTravelRunning(false);
        setCalibrateMap(new Map());
        await safeInvoke("start_calibration");
        setCalibrateRunning(true);
      } catch (e) {
        showToast(`Не удалось начать калибровку: ${String(e)}`, "err");
      }
    }
  };

  const handleBindKeys = async (layer: number, mappings: KeyMapping[]) => {
    if (!kb) return;
    const map = new Map(mappings.map((m) => [m.pos, m.value]));
    setKb({
      ...kb,
      keys: kb.keys.map((k) => {
        const v = map.get(k.pos);
        if (!v) return k;
        const bindings: [typeof k.layer_bindings[0], typeof k.layer_bindings[1], typeof k.layer_bindings[2]] = [
          ...k.layer_bindings,
        ];
        bindings[layer] = v;
        return { ...k, layer_bindings: bindings };
      }),
    });
    try {
      await safeInvoke("set_keys", { layer, mappings });
      showToast("Назначение клавиши сохранено");
    } catch (e) {
      showToast(`Ошибка сохранения клавиши: ${String(e)}`, "err");
    }
  };

  const handleResetLayer = async (layer: number) => {
    try {
      await safeInvoke("reset_layer", { layer });
      const fresh = await safeInvoke<KeyboardState>("connect_and_sync");
      setKb(fresh);
      showToast("Слой сброшен по умолчанию");
    } catch (e) {
      showToast(`Ошибка сброса слоя: ${String(e)}`, "err");
    }
  };

  const handleSaveMacros = async (next: MacroDef[], syncToDevice: boolean) => {
    setMacros(next);
    try {
      await safeInvoke("save_and_sync_macros", { macros: next, syncToDevice });
      if (syncToDevice) showToast("Макросы сохранены в память клавиатуры");
    } catch (e) {
      showToast(`Ошибка макросов: ${String(e)}`, "err");
    }
  };

  const handleSaveAdvKey = async (cfg: AdvancedKeyConfig) => {
    if (!kb) return;
    try {
      await safeInvoke("set_advanced_key", { layer: 0, cfg });
      const filtered = kb.advanced_keys.filter((item) => {
        if (cfg.type === "socd" && item.type === "socd") {
          return [...cfg.keys].sort().join(",") !== [...item.keys].sort().join(",");
        }
        if (cfg.type !== "socd" && item.type !== "socd") return item.pos !== cfg.pos;
        return true;
      });
      setKb({ ...kb, advanced_keys: [...filtered, cfg] });
      showToast("Игровая функция сохранена");
    } catch (e) {
      showToast(`Ошибка функции: ${String(e)}`, "err");
    }
  };

  const handleDeleteAdvKey = async (positions: number[]) => {
    if (!kb) return;
    try {
      await safeInvoke("delete_advanced_key", { layer: 0, positions });
      const delSet = new Set(positions);
      setKb({
        ...kb,
        advanced_keys: kb.advanced_keys.filter((item) =>
          item.type === "socd"
            ? !item.keys.some((p) => delSet.has(p))
            : !delSet.has(item.pos)
        ),
      });
      showToast("Функция удалена");
    } catch (e) {
      showToast(`Ошибка удаления: ${String(e)}`, "err");
    }
  };

  const handleUpdateAppSettings = async (next: AppSettings) => {
    setAppSettings(next);
    try {
      const saved = await safeInvoke<AppSettings>("save_app_settings", { settings: next });
      setAppSettings(saved);
    } catch (e) {
      showToast(`Ошибка сохранения настроек: ${String(e)}`, "err");
    }
  };

  const handleApplyGameMode = async (modeId: string) => {
    setApplyingModeId(modeId);
    try {
      const fresh = await safeInvoke<KeyboardState>("apply_game_mode_now", { modeId });
      setKb(fresh);
      setAppSettings((prev) => ({ ...prev, active_mode_id: modeId }));
      const backup = await safeInvoke<BackupInfo | null>("get_profile_backup_info").catch(() => null);
      setBackupInfo(backup ?? null);
      const name = appSettings.game_modes.find((m) => m.id === modeId)?.name ?? modeId;
      showToast(`Применено правило: ${name}`);
    } catch (e) {
      showToast(`Ошибка режима: ${String(e)}`, "err");
    } finally {
      setApplyingModeId(null);
    }
  };

  const handleRestoreBackup = async () => {
    setRestoringBackup(true);
    try {
      const fresh = await safeInvoke<KeyboardState>("restore_profile_backup_now");
      setKb(fresh);
      setBackupInfo(null);
      setAppSettings((prev) => ({ ...prev, active_mode_id: "" }));
      showToast("Исходный профиль клавиатуры восстановлен");
    } catch (e) {
      showToast(`Ошибка восстановления: ${String(e)}`, "err");
    } finally {
      setRestoringBackup(false);
    }
  };

  const handleSetPollingRate = async (rate: PollingRate) => {
    if (!kb) return;
    setKb({ ...kb, polling_rate: rate });
    try {
      await safeInvoke("set_polling_rate", { rate });
      showToast("Частота опроса обновлена");
    } catch (e) {
      showToast(`Ошибка частоты опроса: ${String(e)}`, "err");
    }
  };

  const handleSwitchProfile = async (idx: number) => {
    if (!kb) return;
    if (kb.current_profile_idx === idx && !activePcProfileId) return;
    setLoading(true);
    try {
      suppressPcAutoSaveRef.current = true;
      setActivePcProfileId(null);
      if (kb.current_profile_idx !== idx) {
        const next = await safeInvoke<KeyboardState>("switch_profile", { idx });
        setKb(next);
        setAppSettings((prev) => (prev.active_mode_id ? { ...prev, active_mode_id: "" } : prev));
        showToast(`Активен слот ${idx + 1}: ${next.profiles[idx]?.name ?? `Профиль ${idx + 1}`}`);
      } else {
        showToast(`Возврат к слоту ${idx + 1}: ${kb.profiles[idx]?.name ?? `Профиль ${idx + 1}`}`);
      }
    } catch (e) {
      showToast(`Ошибка смены профиля: ${String(e)}`, "err");
    } finally {
      setLoading(false);
      window.setTimeout(() => {
        suppressPcAutoSaveRef.current = false;
      }, 80);
    }
  };

  const handleToggleAutostart = async (enabled: boolean) => {
    try {
      const next = await safeInvoke<boolean>("set_autostart_enabled", { enabled });
      setAutostartEnabled(Boolean(next));
      showToast(next ? "Автозапуск с Windows включён" : "Автозапуск с Windows выключен");
    } catch (e) {
      showToast(`Ошибка автозапуска: ${String(e)}`, "err");
    }
  };

  // Auto-save live keyboard edits back to the currently edited PC profile
  useEffect(() => {
    if (!activePcProfileId || !kb || loading || suppressPcAutoSaveRef.current) return;
    const target = savedProfiles.find((p) => p.id === activePcProfileId);
    if (!target) return;
    if (pcAutoSaveTimerRef.current) window.clearTimeout(pcAutoSaveTimerRef.current);
    pcAutoSaveTimerRef.current = window.setTimeout(async () => {
      if (suppressPcAutoSaveRef.current) return;
      const updatedSaved: SavedProfile = {
        ...target,
        profile: {
          version: 1,
          model: kb.device_name,
          name: target.name,
          polling_rate: kb.polling_rate,
          win_lock: kb.win_lock,
          mac_mode: kb.mac_mode,
          auto_calibrate: kb.auto_calibrate,
          debounce_combo: kb.debounce_combo,
          main_light: structuredClone(kb.main_light),
          side_light: structuredClone(kb.side_light),
          keys: structuredClone(kb.keys),
          advanced_keys: structuredClone(kb.advanced_keys),
          macros: structuredClone(macros),
        },
      };
      try {
        const list = await safeInvoke<SavedProfile[]>("save_pc_profile", { saved: updatedSaved });
        setSavedProfiles(list ?? []);
      } catch {
        // silent background autosave
      }
    }, 450);
    return () => {
      if (pcAutoSaveTimerRef.current) {
        window.clearTimeout(pcAutoSaveTimerRef.current);
        pcAutoSaveTimerRef.current = null;
      }
    };
  }, [activePcProfileId, kb, macros, loading]);

  const handleEditPcProfile = async (id: string, targetSlot?: number) => {
    setLoading(true);
    suppressPcAutoSaveRef.current = true;
    if (pcAutoSaveTimerRef.current) {
      window.clearTimeout(pcAutoSaveTimerRef.current);
      pcAutoSaveTimerRef.current = null;
    }
    try {
      const next = await safeInvoke<KeyboardState>("apply_pc_profile", {
        id,
        targetSlot: targetSlot ?? null,
      });
      setKb(next);
      setActivePcProfileId(id);
      setAppSettings((prev) => ({
        ...prev,
        active_mode_id: "",
        hidden_profiles:
          targetSlot !== undefined
            ? prev.hidden_profiles.filter((p) => p !== targetSlot)
            : prev.hidden_profiles,
      }));
      const found = savedProfiles.find((p) => p.id === id);
      showToast(
        targetSlot !== undefined
          ? `Записан «${found?.name ?? "ПК"}» в Слот ${targetSlot + 1} (автосохранение включено)`
          : `Редактирование профиля «${found?.name ?? "ПК"}» (автосохранение включено)`
      );
    } catch (e) {
      showToast(`Ошибка загрузки профиля: ${String(e)}`, "err");
    } finally {
      setLoading(false);
      window.setTimeout(() => {
        suppressPcAutoSaveRef.current = false;
      }, 120);
    }
  };

  const handleRenamePcProfile = async (id: string, name: string) => {
    try {
      const updated = await safeInvoke<SavedProfile[]>("rename_pc_profile", { id, name });
      setSavedProfiles(updated ?? []);
      if (activePcProfileId === id && kb) {
        await safeInvoke("rename_profile", { idx: kb.current_profile_idx, name }).catch(() => {});
        setKb({
          ...kb,
          profiles: kb.profiles.map((p) =>
            p.index === kb.current_profile_idx ? { ...p, name } : p
          ),
        });
      }
      showToast("Название профиля сохранено");
    } catch (e) {
      showToast(`Ошибка переименования: ${String(e)}`, "err");
    }
  };

  const handleOverwritePcProfileFromCurrent = async (id: string) => {
    if (!kb) return;
    const target = savedProfiles.find((p) => p.id === id);
    if (!target) return;
    const updatedSaved: SavedProfile = {
      ...target,
      profile: {
        version: 1,
        model: kb.device_name,
        name: target.name,
        polling_rate: kb.polling_rate,
        win_lock: kb.win_lock,
        mac_mode: kb.mac_mode,
        auto_calibrate: kb.auto_calibrate,
        debounce_combo: kb.debounce_combo,
        main_light: structuredClone(kb.main_light),
        side_light: structuredClone(kb.side_light),
        keys: structuredClone(kb.keys),
        advanced_keys: structuredClone(kb.advanced_keys),
        macros: structuredClone(macros),
      },
    };
    try {
      const list = await safeInvoke<SavedProfile[]>("save_pc_profile", { saved: updatedSaved });
      setSavedProfiles(list ?? []);
      showToast(`Профиль «${target.name}» обновлён с клавиатуры`);
    } catch (e) {
      showToast(`Ошибка обновления: ${String(e)}`, "err");
    }
  };

  const handleDuplicatePcProfileQuick = async (saved: SavedProfile) => {
    const copyName = `${saved.name} (копия)`;
    const copy: SavedProfile = {
      id: `pc_${Date.now()}`,
      name: copyName,
      created_at_unix: Math.floor(Date.now() / 1000),
      profile: { ...structuredClone(saved.profile), name: copyName },
    };
    try {
      const updated = await safeInvoke<SavedProfile[]>("save_pc_profile", { saved: copy });
      setSavedProfiles(updated ?? []);
      showToast(`Создана копия «${copyName}»`);
    } catch (e) {
      showToast(`Ошибка дублирования: ${String(e)}`, "err");
    }
  };

  const handleReplacePcProfileWithBlank = async (id: string) => {
    if (!kb) return;
    try {
      const updated = await safeInvoke<SavedProfile[]>("replace_pc_profile_with_blank", {
        id,
        model: kb.device_name,
        pollingRate: kb.polling_rate,
      });
      setSavedProfiles(updated ?? []);
      if (activePcProfileId === id) {
        await handleEditPcProfile(id);
      } else {
        showToast("Профиль заменён на чистый стандартный");
      }
    } catch (e) {
      showToast(`Ошибка замены: ${String(e)}`, "err");
    }
  };

  const handleDeletePcProfile = async (id: string) => {
    try {
      const updated = await safeInvoke<SavedProfile[]>("delete_pc_profile", { id });
      setSavedProfiles(updated ?? []);
      if (activePcProfileId === id) setActivePcProfileId(null);
      showToast("Профиль удалён с ПК");
    } catch (e) {
      showToast(`Ошибка удаления: ${String(e)}`, "err");
    }
  };

  const handleRemoveOnboardSlot = async (idx: number) => {
    setLoading(true);
    suppressPcAutoSaveRef.current = true;
    try {
      const res = await safeInvoke<RemoveSlotResult>("remove_onboard_profile_slot", { idx });
      setKb(res.state);
      setAppSettings(res.settings);
      setActivePcProfileId(null);
      showToast(`Слот ${idx + 1} очищен и убран из памяти`);
    } catch (e) {
      showToast(`Ошибка очистки слота: ${String(e)}`, "err");
    } finally {
      setLoading(false);
      window.setTimeout(() => {
        suppressPcAutoSaveRef.current = false;
      }, 100);
    }
  };

  const handleRestoreHiddenSlot = (idx: number) => {
    handleUpdateAppSettings({
      ...appSettings,
      hidden_profiles: appSettings.hidden_profiles.filter((p) => p !== idx),
    });
    showToast(`Слот ${idx + 1} возвращён в список`);
  };

  const handleConfirmProfileModal = async (opts: {
    name: string;
    destination: "pc" | "onboard";
    targetSlotIdx: number;
  }) => {
    if (!kb || !profileModal || !meta) return;
    setProfileModalBusy(true);
    try {
      if (opts.destination === "pc") {
        let baseProfile: ExportedProfile;
        if (profileModal.mode === "new") {
          baseProfile = {
            version: 1,
            model: kb.device_name,
            name: opts.name,
            polling_rate: kb.polling_rate,
            win_lock: false,
            mac_mode: false,
            auto_calibrate: true,
            debounce_combo: true,
            main_light: { mode: 11, mix_color: true, color: { r: 56, g: 189, b: 248 }, brightness: 16, speed: 2 },
            side_light: { mode: 1, mix_color: true, color: { r: 56, g: 189, b: 248 }, brightness: 4, speed: 2 },
            keys: meta.keys.map((def) => ({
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
            })),
            advanced_keys: [],
            macros: [],
          };
        } else if (profileModal.sourceKind === "pc" && profileModal.sourcePcId) {
          const src = savedProfiles.find((p) => p.id === profileModal.sourcePcId);
          if (!src) throw new Error("Исходный профиль не найден");
          baseProfile = { ...structuredClone(src.profile), name: opts.name };
        } else {
          baseProfile = {
            version: 1,
            model: kb.device_name,
            name: opts.name,
            polling_rate: kb.polling_rate,
            win_lock: kb.win_lock,
            mac_mode: kb.mac_mode,
            auto_calibrate: kb.auto_calibrate,
            debounce_combo: kb.debounce_combo,
            main_light: structuredClone(kb.main_light),
            side_light: structuredClone(kb.side_light),
            keys: structuredClone(kb.keys),
            advanced_keys: structuredClone(kb.advanced_keys),
            macros: structuredClone(macros),
          };
        }
        const saved: SavedProfile = {
          id: `pc_${Date.now()}`,
          name: opts.name,
          created_at_unix: Math.floor(Date.now() / 1000),
          profile: baseProfile,
        };
        const updated = await safeInvoke<SavedProfile[]>("save_pc_profile", { saved });
        setSavedProfiles(updated ?? []);
        suppressPcAutoSaveRef.current = true;
        if (profileModal.mode === "new") {
          const next = await safeInvoke<KeyboardState>("apply_pc_profile", {
            id: saved.id,
            targetSlot: null,
          });
          setKb(next);
        }
        setActivePcProfileId(saved.id);
        window.setTimeout(() => {
          suppressPcAutoSaveRef.current = false;
        }, 120);
        showToast(`Создан профиль «${opts.name}» на ПК (автосохранение включено)`);
      } else {
        let nextState: KeyboardState;
        suppressPcAutoSaveRef.current = true;
        if (profileModal.mode === "new") {
          nextState = await safeInvoke<KeyboardState>("create_new_onboard_profile", {
            targetIdx: opts.targetSlotIdx,
            newName: opts.name,
          });
        } else if (profileModal.sourceKind === "pc" && profileModal.sourcePcId) {
          nextState = await safeInvoke<KeyboardState>("apply_pc_profile", {
            id: profileModal.sourcePcId,
            targetSlot: opts.targetSlotIdx,
          });
          await safeInvoke("rename_profile", { idx: opts.targetSlotIdx, name: opts.name });
          nextState = {
            ...nextState,
            profiles: nextState.profiles.map((p) =>
              p.index === opts.targetSlotIdx ? { ...p, name: opts.name } : p
            ),
          };
        } else {
          nextState = await safeInvoke<KeyboardState>("duplicate_onboard_profile", {
            sourceIdx: profileModal.sourceOnboardIdx ?? kb.current_profile_idx,
            targetIdx: opts.targetSlotIdx,
            newName: opts.name,
          });
        }
        setKb(nextState);
        setActivePcProfileId(null);
        setAppSettings((prev) => ({
          ...prev,
          hidden_profiles: prev.hidden_profiles.filter((p) => p !== opts.targetSlotIdx),
          active_mode_id: "",
        }));
        window.setTimeout(() => {
          suppressPcAutoSaveRef.current = false;
        }, 120);
        showToast(`Записано в слот ${opts.targetSlotIdx + 1}: «${opts.name}»`);
      }
      setProfileModal(null);
    } catch (e) {
      showToast(`Ошибка профиля: ${String(e)}`, "err");
    } finally {
      setProfileModalBusy(false);
    }
  };

  const handleRenameProfile = async (idx: number, name: string) => {
    if (!kb) return;
    try {
      await safeInvoke("rename_profile", { idx, name });
      setKb({
        ...kb,
        profiles: kb.profiles.map((p) => (p.index === idx ? { ...p, name } : p)),
      });
      showToast("Название профиля сохранено");
    } catch (e) {
      showToast(`Ошибка переименования: ${String(e)}`, "err");
    }
  };

  const handleResetProfileSlot = async (idx: number) => {
    setLoading(true);
    suppressPcAutoSaveRef.current = true;
    try {
      const fresh = await safeInvoke<KeyboardState>("reset_active_profile_slot", { idx });
      setKb(fresh);
      setActivePcProfileId(null);
      setAppSettings((prev) => ({
        ...prev,
        hidden_profiles: prev.hidden_profiles.filter((p) => p !== idx),
        active_mode_id: "",
      }));
      showToast(`Слот ${idx + 1} заменён на чистый профиль`);
    } catch (e) {
      showToast(`Ошибка очистки слота: ${String(e)}`, "err");
    } finally {
      setLoading(false);
      window.setTimeout(() => {
        suppressPcAutoSaveRef.current = false;
      }, 100);
    }
  };

  const handleExportProfile = async () => {
    if (!kb) return;
    try {
      const path = await save({
        defaultPath: `hero68-profile-${kb.current_profile_idx + 1}.json`,
        filters: [{ name: "JSON профиль", extensions: ["json"] }],
      });
      if (!path) return;
      const payload: ExportedProfile = {
        version: 1,
        model: kb.device_name,
        name: kb.profiles[kb.current_profile_idx]?.name ?? `Профиль ${kb.current_profile_idx + 1}`,
        polling_rate: kb.polling_rate,
        win_lock: kb.win_lock,
        mac_mode: kb.mac_mode,
        auto_calibrate: kb.auto_calibrate,
        debounce_combo: kb.debounce_combo,
        main_light: kb.main_light,
        side_light: kb.side_light,
        keys: kb.keys,
        advanced_keys: kb.advanced_keys,
        macros,
      };
      await writeTextFile(path, JSON.stringify(payload, null, 2));
      showToast("Профиль экспортирован в JSON");
    } catch (e) {
      showToast(`Ошибка экспорта: ${String(e)}`, "err");
    }
  };

  const handleImportProfile = async () => {
    try {
      const path = await open({
        multiple: false,
        filters: [{ name: "JSON профиль", extensions: ["json"] }],
      });
      if (typeof path !== "string" || !path) return;
      const content = await readTextFile(path);
      const parsed = JSON.parse(content) as ExportedProfile;
      setLoading(true);
      const next = await safeInvoke<KeyboardState>("apply_imported_profile", { profile: parsed });
      setKb(next);
      if (parsed.macros) setMacros(parsed.macros);
      showToast("Профиль успешно импортирован");
    } catch (e) {
      showToast(`Ошибка импорта: ${String(e)}`, "err");
    } finally {
      setLoading(false);
    }
  };

  const handleFactoryReset = async () => {
    setLoading(true);
    try {
      const fresh = await safeInvoke<KeyboardState>("factory_reset");
      setKb(fresh);
      showToast("Клавиатура сброшена к заводским настройкам");
    } catch (e) {
      showToast(`Ошибка сброса: ${String(e)}`, "err");
    } finally {
      setLoading(false);
    }
  };

  const kbMode: KeyboardMode = useMemo(() => {
    if (tab === "lighting") {
      if (lightSubTab === "side") return "lighting_side";
      if (lightSubTab === "custom") return "lighting_custom";
      return "lighting_main";
    }
    if (tab === "actuation") return "actuation";
    if (tab === "keymap") return "keymap";
    if (tab === "advanced") return "advanced";
    return "lighting_main";
  }, [tab, lightSubTab]);

  const visibleProfiles = useMemo(() => {
    if (!kb) return [];
    const list = kb.profiles.filter((p) => !appSettings.hidden_profiles.includes(p.index));
    return list.length > 0 ? list : kb.profiles;
  }, [kb, appSettings.hidden_profiles]);

  return (
    <div className="h-screen w-screen flex bg-[var(--bg-app)] text-[var(--text-primary)] overflow-hidden">
      {/* Sidebar */}
      <aside className="w-[252px] shrink-0 h-full bg-[var(--bg-sidebar)] border-r border-[var(--border-subtle)] flex flex-col">
        <div className="px-4 py-3.5 border-b border-[var(--border-subtle)] flex items-center gap-2.5">
          <div className="h-9 w-9 rounded-xl bg-gradient-to-br from-[var(--accent)] to-[var(--accent-2)] flex items-center justify-center shadow-md shrink-0">
            <Keyboard className="w-5 h-5 text-white" />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-bold tracking-tight leading-tight truncate">
              {kb?.device_name ?? "AULA Hub"}
            </div>
            {kb && (
              <div className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[var(--success)] leading-tight mt-0.5">
                <span className="w-1.5 h-1.5 rounded-full bg-[var(--success)]" />
                Подключена
              </div>
            )}
          </div>
        </div>

        <nav className="flex-1 p-2.5 space-y-1 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const active = tab === item.id;
            const isGames = item.id === "games";
            const activeGameMode = appSettings.auto_game_mode_enabled
              ? appSettings.game_modes.find(
                  (m) => m.id === appSettings.active_mode_id && !m.is_default_office
                ) ?? null
              : null;
            return (
              <div
                key={item.id}
                role="button"
                tabIndex={0}
                onClick={() => {
                  setTab(item.id);
                  setSelectedPositions([]);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    setTab(item.id);
                    setSelectedPositions([]);
                  }
                }}
                className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-left transition-all cursor-pointer ${
                  active
                    ? "bg-[var(--accent-soft)] text-[var(--accent)] border border-[var(--accent)]/30"
                    : "text-[var(--text-secondary)] border border-transparent hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
                }`}
              >
                <span className="shrink-0 relative">
                  {item.icon}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="text-[13px] font-semibold leading-tight flex items-center justify-between gap-1.5">
                    <span className="truncate">{item.label}</span>
                  </div>
                  {isGames && activeGameMode && (
                    <div className="text-[10.5px] text-[var(--text-muted)] leading-snug mt-0.5 truncate">
                      {activeGameMode.name}
                    </div>
                  )}
                </div>
                {isGames && (
                  <button
                    type="button"
                    role="switch"
                    aria-checked={appSettings.auto_game_mode_enabled}
                    title={appSettings.auto_game_mode_enabled ? "Выключить автопереключение игр" : "Включить автопереключение игр"}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleUpdateAppSettings({
                        ...appSettings,
                        auto_game_mode_enabled: !appSettings.auto_game_mode_enabled,
                      });
                    }}
                    className={`relative inline-flex h-4 w-7 shrink-0 rounded-full border transition-colors cursor-pointer ${
                      appSettings.auto_game_mode_enabled
                        ? "bg-emerald-500 border-transparent"
                        : "bg-[var(--bg-surface-2)] border-[var(--border-strong)]"
                    }`}
                  >
                    <span
                      className={`inline-block h-3 w-3 rounded-full bg-white shadow transition-transform mt-[1px] ${
                        appSettings.auto_game_mode_enabled ? "translate-x-[13px]" : "translate-x-[1px]"
                      }`}
                    />
                  </button>
                )}
              </div>
            );
          })}
        </nav>

        {/* Sleek Profile Dropdown Selector */}
        {kb && (
          <div className="p-3 border-t border-[var(--border-subtle)] space-y-2">
            <label className="block text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)] px-0.5">
              Активный профиль
            </label>
            <div className="relative">
              <select
                value={activePcProfileId ? `pc:${activePcProfileId}` : `onboard:${kb.current_profile_idx}`}
                onChange={(e) => {
                  const v = e.target.value;
                  if (v.startsWith("onboard:")) {
                    void handleSwitchProfile(Number(v.slice(8)));
                  } else if (v.startsWith("pc:")) {
                    void handleEditPcProfile(v.slice(3));
                  }
                }}
                className="w-full appearance-none h-9 pl-3 pr-8 rounded-xl bg-[var(--bg-surface-2)] border border-[var(--border-strong)] text-xs font-semibold text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)] cursor-pointer"
              >
                <optgroup label="Память клавиатуры (3 слота)">
                  {visibleProfiles.map((p) => (
                    <option key={`onboard:${p.index}`} value={`onboard:${p.index}`}>
                      {p.name}
                    </option>
                  ))}
                </optgroup>
                {savedProfiles.length > 0 && (
                  <optgroup label="Сохранённые на ПК">
                    {savedProfiles.map((sp) => (
                      <option key={`pc:${sp.id}`} value={`pc:${sp.id}`}>
                        {sp.name}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
              <ChevronDown className="w-3.5 h-3.5 text-[var(--text-muted)] absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>
            {activePcProfileId && (
              <div className="flex items-center justify-between gap-1 px-2 py-1 rounded-lg bg-emerald-500/12 border border-emerald-500/35 text-[10.5px] text-emerald-400">
                <span className="flex items-center gap-1.5 min-w-0 truncate">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0 animate-pulse" />
                  <span className="truncate">Автосохранение на ПК</span>
                </span>
                <button
                  type="button"
                  onClick={() => setActivePcProfileId(null)}
                  title="Вернуться к обычному слоту клавиатуры"
                  className="text-emerald-300 hover:text-white font-bold px-1 cursor-pointer shrink-0"
                >
                  ×
                </button>
              </div>
            )}
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() =>
                  setProfileModal({
                    mode: "new",
                    sourceKind: "onboard",
                    sourceOnboardIdx: kb.current_profile_idx,
                  })
                }
                className="inline-flex items-center justify-center gap-1 h-7 rounded-lg bg-[var(--bg-surface-2)] border border-[var(--border-subtle)] hover:border-[var(--accent)] text-[11px] font-semibold cursor-pointer"
              >
                <Plus className="w-3 h-3" />
                Новый
              </button>
              <button
                type="button"
                onClick={() => {
                  if (activePcProfileId) {
                    const sp = savedProfiles.find((x) => x.id === activePcProfileId);
                    if (sp) {
                      void handleDuplicatePcProfileQuick(sp);
                      return;
                    }
                  }
                  setProfileModal({
                    mode: "duplicate",
                    sourceKind: "onboard",
                    sourceOnboardIdx: kb.current_profile_idx,
                    sourceName:
                      kb.profiles[kb.current_profile_idx]?.name ??
                      `Профиль ${kb.current_profile_idx + 1}`,
                  });
                }}
                className="inline-flex items-center justify-center gap-1 h-7 rounded-lg bg-[var(--bg-surface-2)] border border-[var(--border-subtle)] hover:border-[var(--accent)] text-[11px] font-semibold cursor-pointer"
              >
                <Copy className="w-3 h-3" />
                Дублировать
              </button>
            </div>
          </div>
        )}
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0 h-full">
        <header className="h-13 shrink-0 px-5 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]/80 backdrop-blur flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <h1 className="text-[15px] font-bold truncate">
              {NAV_ITEMS.find((n) => n.id === tab)?.label}
            </h1>
            {!kb && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[var(--danger-soft)] text-[var(--danger)] text-[11.5px] font-medium shrink-0">
                <PlugZap className="w-3.5 h-3.5" />
                Не подключена
              </span>
            )}
            {kb && !kb.layout_supported && (
              <span className="text-[11px] px-2 py-0.5 rounded-full bg-[var(--warning-soft)] text-[var(--warning)]">
                Универсальный режим (схема показана для 68%)
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={connect}
              disabled={loading}
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-[var(--bg-surface-2)] border border-[var(--border-subtle)] hover:border-[var(--accent)] text-xs font-medium disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
              Переподключить
            </button>
            <button
              type="button"
              onClick={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
              title="Переключить тему"
              className="h-8 w-8 rounded-lg bg-[var(--bg-surface-2)] border border-[var(--border-subtle)] hover:border-[var(--accent)] flex items-center justify-center cursor-pointer"
            >
              {theme === "dark" ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </header>

        <main className={`flex-1 p-4 space-y-3.5 ${tab === "lighting" ? "overflow-hidden" : "overflow-y-auto"}`}>
          {!kb || !meta ? (
            <div className="h-full flex items-center justify-center">
              <div className="max-w-md w-full rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-6 text-center space-y-4">
                <div className="h-12 w-12 mx-auto rounded-2xl bg-[var(--accent-soft)] flex items-center justify-center text-[var(--accent)]">
                  {loading ? <RefreshCw className="w-6 h-6 animate-spin" /> : <PlugZap className="w-6 h-6" />}
                </div>
                <div>
                  <h2 className="text-base font-bold">
                    {loading ? "Подключение к клавиатуре..." : "Клавиатура не обнаружена"}
                  </h2>
                  <p className="text-xs text-[var(--text-muted)] mt-1.5 leading-relaxed">
                    {errorMsg || "Подключите клавиатуру по кабелю USB и закройте официальный Aula Hub."}
                  </p>
                </div>
                {!loading && (
                  <button
                    type="button"
                    onClick={connect}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-[var(--accent)] to-[var(--accent-2)] text-white text-xs font-semibold cursor-pointer"
                  >
                    <RefreshCw className="w-4 h-4" />
                    Повторить подключение
                  </button>
                )}
              </div>
            </div>
          ) : (
            <>
              {tab === "lighting" && lightSubTab === "side" && (
                <SideLightCanvas sideLight={kb.side_light} deviceName={kb.device_name} />
              )}

              {((tab === "lighting" && lightSubTab !== "side") ||
                tab === "actuation" ||
                tab === "keymap" ||
                tab === "advanced") && (
                <KeyboardCanvas
                  layout={meta.keys}
                  widthU={meta.width_u}
                  heightU={meta.height_u}
                  deviceName={kb.device_name}
                  keysState={kb.keys}
                  keycodes={meta.keycodes}
                  macros={macros}
                  precisionDistance={kb.precision_distance}
                  mode={kbMode}
                  activeLayer={activeLayer}
                  mainLight={kb.main_light}
                  sideLight={kb.side_light}
                  selectedPositions={selectedPositions}
                  onSelectionChange={setSelectedPositions}
                  onPaintKey={handlePaintKey}
                  advancedKeys={kb.advanced_keys}
                  travelMap={travelMap}
                  compact={tab === "lighting" || tab === "advanced" || tab === "keymap"}
                />
              )}

              {tab === "lighting" && (
                <LightingView
                  state={kb}
                  subTab={lightSubTab}
                  onSubTabChange={setLightSubTab}
                  brushColor={brushColor}
                  onBrushColorChange={setBrushColor}
                  onUpdateMainLight={handleUpdateMainLight}
                  onUpdateSideLight={handleUpdateSideLight}
                  onApplyCustomBatch={handleApplyCustomBatch}
                  onSyncLightingFromDevice={() => void handleSyncLightingFromDevice(false)}
                />
              )}

              {tab === "actuation" && (
                <ActuationView
                  state={kb}
                  switchesCatalog={meta.switches}
                  selectedPositions={selectedPositions}
                  onSelectionChange={setSelectedPositions}
                  onSaveDistances={handleSaveDistances}
                  onSaveRt={handleSaveRt}
                  onSaveSafeAreas={handleSaveSafeAreas}
                  onSaveSwitches={handleSaveSwitches}
                  travelRunning={travelRunning}
                  onToggleTravel={handleToggleTravel}
                  travelMap={travelMap}
                  calibrateRunning={calibrateRunning}
                  onToggleCalibrate={handleToggleCalibrate}
                  calibrateMap={calibrateMap}
                />
              )}

              {tab === "games" && (
                <GameModesView
                  settings={appSettings}
                  profiles={kb.profiles}
                  currentProfileIdx={kb.current_profile_idx}
                  backupInfo={backupInfo}
                  autostartEnabled={autostartEnabled}
                  onToggleAutostart={(v) => void handleToggleAutostart(v)}
                  onUpdateSettings={handleUpdateAppSettings}
                  onApplyMode={handleApplyGameMode}
                  onRestoreBackup={handleRestoreBackup}
                  applyingId={applyingModeId}
                  restoringBackup={restoringBackup}
                  initialEditId={gameInitialEditId}
                />
              )}

              {tab === "keymap" && (
                <KeymapView
                  state={kb}
                  layout={meta.keys}
                  keycodes={meta.keycodes}
                  macros={macros}
                  activeLayer={activeLayer}
                  onLayerChange={setActiveLayer}
                  selectedPositions={selectedPositions}
                  onBindKeys={handleBindKeys}
                  onResetLayer={handleResetLayer}
                  initialCategory={keymapInitCat}
                />
              )}

              {tab === "advanced" && (
                <AdvancedKeysView
                  state={kb}
                  layout={meta.keys}
                  keycodes={meta.keycodes}
                  selectedPositions={selectedPositions}
                  onSelectionChange={setSelectedPositions}
                  onSaveAdvKey={handleSaveAdvKey}
                  onDeleteAdvKey={handleDeleteAdvKey}
                  initialEditor={advInitialEditor}
                />
              )}

              {tab === "macros" && (
                <MacrosView
                  macros={macros}
                  macroScancodes={meta.macro_scancodes}
                  onSaveMacros={handleSaveMacros}
                  onAssignMacroShortcut={() => {
                    setKeymapInitCat("macro");
                    setTab("keymap");
                  }}
                />
              )}

              {tab === "settings" && (
                <SettingsView
                  state={kb}
                  appSettings={appSettings}
                  savedProfiles={savedProfiles}
                  activePcProfileId={activePcProfileId}
                  autostartEnabled={autostartEnabled}
                  onToggleAutostart={(v) => void handleToggleAutostart(v)}
                  onToggleMinimizeToTray={(v) =>
                    void handleUpdateAppSettings({ ...appSettings, minimize_to_tray: v })
                  }
                  onSetPollingRate={handleSetPollingRate}
                  onSetWinLock={async (v) => {
                    setKb({ ...kb, win_lock: v });
                    await safeInvoke("set_win_lock", { enabled: v });
                  }}
                  onSetOsMode={async (mac) => {
                    setKb({ ...kb, mac_mode: mac });
                    await safeInvoke("set_os_mode", { macMode: mac });
                  }}
                  onSetAutoCalibrate={async (v) => {
                    setKb({ ...kb, auto_calibrate: v });
                    await safeInvoke("set_auto_calibrate", { enabled: v });
                  }}
                  onSetDebounce={async (v) => {
                    setKb({ ...kb, debounce_combo: v });
                    await safeInvoke("set_debounce", { enabled: v });
                  }}
                  onSwitchProfile={handleSwitchProfile}
                  onRenameProfile={handleRenameProfile}
                  onRestoreHiddenSlot={handleRestoreHiddenSlot}
                  onRemoveOnboardSlot={(idx) => void handleRemoveOnboardSlot(idx)}
                  onReplaceOnboardSlotWithNew={handleResetProfileSlot}
                  onOpenNewProfileModal={(opts) =>
                    setProfileModal({
                      mode: "new",
                      sourceKind: "onboard",
                      sourceOnboardIdx: kb.current_profile_idx,
                      defaultDestination: opts?.destination,
                      defaultTargetSlotIdx: opts?.targetSlotIdx,
                    })
                  }
                  onOpenDuplicateOnboardModal={(sourceIdx) =>
                    setProfileModal({
                      mode: "duplicate",
                      sourceKind: "onboard",
                      sourceOnboardIdx: sourceIdx,
                      sourceName:
                        kb.profiles[sourceIdx]?.name ?? `Профиль ${sourceIdx + 1}`,
                    })
                  }
                  onEditPcProfile={(id, targetSlot) => void handleEditPcProfile(id, targetSlot)}
                  onRenamePcProfile={(id, name) => void handleRenamePcProfile(id, name)}
                  onOverwritePcProfileFromCurrent={(id) =>
                    void handleOverwritePcProfileFromCurrent(id)
                  }
                  onDuplicatePcProfileQuick={(saved) =>
                    void handleDuplicatePcProfileQuick(saved)
                  }
                  onReplacePcProfileWithBlank={(id) =>
                    void handleReplacePcProfileWithBlank(id)
                  }
                  onDeletePcProfile={(id) => void handleDeletePcProfile(id)}
                  onExportProfile={handleExportProfile}
                  onImportProfile={handleImportProfile}
                  onFactoryReset={handleFactoryReset}
                  appVersion={appVersion}
                  updateStatus={updateStatus}
                  availableUpdateVersion={availableUpdate?.version ?? null}
                  updateProgress={updateProgress}
                  updateError={updateError}
                  onCheckUpdates={() => void handleCheckUpdates()}
                  onInstallUpdate={() => void handleInstallUpdate()}
                />
              )}
            </>
          )}
        </main>
      </div>

      {/* Profile New / Duplicate Modal */}
      {kb && (
        <ProfileActionModal
          modal={profileModal}
          profiles={kb.profiles}
          hiddenProfiles={appSettings.hidden_profiles}
          currentProfileIdx={kb.current_profile_idx}
          busy={profileModalBusy}
          onClose={() => setProfileModal(null)}
          onConfirm={(opts) => void handleConfirmProfileModal(opts)}
        />
      )}

      {/* Toast */}
      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-50 flex items-center gap-2 px-4 py-2.5 rounded-xl border shadow-2xl text-xs font-medium ${
            toast.type === "err"
              ? "bg-[var(--bg-surface)] border-[var(--danger)] text-[var(--danger)]"
              : "bg-[var(--bg-surface)] border-[var(--border-strong)] text-[var(--text-primary)]"
          }`}
        >
          {toast.type === "err" ? (
            <AlertCircle className="w-4 h-4 text-[var(--danger)]" />
          ) : (
            <CheckCircle2 className="w-4 h-4 text-[var(--success)]" />
          )}
          <span>{toast.text}</span>
        </div>
      )}
    </div>
  );
}

export default App;
