import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Gamepad2,
  Briefcase,
  Plus,
  Play,
  Trash2,
  RefreshCw,
  Pencil,
  X,
  Check,
  Sparkles,
  ShieldCheck,
  RotateCcw,
  Layers,
  Sliders,
} from "lucide-react";
import {
  AppSettings,
  BackupInfo,
  GameModeAction,
  GameModePreset,
  ProfileInfo,
  SocdMode,
} from "../types";
import { Toggle } from "../components/Toggle";
import { InfoTip } from "../components/InfoTip";
import { safeInvoke } from "../tauriBridge";

interface GameModesViewProps {
  settings: AppSettings;
  profiles: ProfileInfo[];
  currentProfileIdx: number;
  backupInfo: BackupInfo | null;
  autostartEnabled: boolean;
  onToggleAutostart: (v: boolean) => void;
  onUpdateSettings: (next: AppSettings) => void;
  onApplyMode: (modeId: string) => void;
  onRestoreBackup: () => void;
  applyingId: string | null;
  restoringBackup: boolean;
  initialEditId?: string | null;
}

const SYSTEM_PROCESS_NOISE = new Set([
  "audiodg.exe",
  "backgroundtaskhost.exe",
  "conhost.exe",
  "csrss.exe",
  "ctfmon.exe",
  "dashost.exe",
  "dllhost.exe",
  "dwm.exe",
  "explorer.exe",
  "fontdrvhost.exe",
  "lsass.exe",
  "memory compression",
  "msedgewebview2.exe",
  "msmpeng.exe",
  "nissrv.exe",
  "registry",
  "runtimebroker.exe",
  "searchhost.exe",
  "searchindexer.exe",
  "securityhealthservice.exe",
  "securityhealthsystray.exe",
  "services.exe",
  "shellexperiencehost.exe",
  "sihost.exe",
  "smartscreen.exe",
  "smss.exe",
  "spoolsv.exe",
  "startmenuexperiencehost.exe",
  "svchost.exe",
  "system",
  "taskhostw.exe",
  "textinputhost.exe",
  "wininit.exe",
  "winlogon.exe",
  "wmiprvse.exe",
  "wudfhost.exe",
]);

export interface ProcessValidationResult {
  processes: string[];
  error: string | null;
}

/**
 * Validates and parses comma-separated `.exe` process names for a game mode rule:
 * - Rejects empty process lists for non-office game rules.
 * - Rejects entries missing `.exe` suffix.
 * - Rejects duplicate processes within the same rule or already bound to another rule.
 */
export function validateGameModeProcesses(
  rawText: string,
  isDefaultOffice: boolean,
  otherModes: Array<{ id: string; name: string; is_default_office: boolean; processes: string[] }>,
  currentId: string
): ProcessValidationResult {
  const processes = rawText
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  if (isDefaultOffice) {
    return { processes: [], error: null };
  }

  if (processes.length === 0) {
    return {
      processes,
      error: "Укажите хотя бы один .exe процесс игры (например, Overwatch.exe)",
    };
  }

  const seen = new Set<string>();
  for (const proc of processes) {
    if (/[\\/]/.test(proc)) {
      return {
        processes,
        error: `Укажите только имя файла без пути (например, Overwatch.exe вместо «${proc}»)`,
      };
    }
    if (/[:*?"<>|]/.test(proc)) {
      return {
        processes,
        error: `Имя процесса «${proc}» содержит недопустимые символы`,
      };
    }
    const lower = proc.toLowerCase();
    if (!lower.endsWith(".exe") || lower.length <= 4) {
      return {
        processes,
        error: `«${proc}» не похоже на имя файла .exe (например, game.exe)`,
      };
    }
    if (seen.has(lower)) {
      return {
        processes,
        error: `Процесс «${proc}» указан дважды в этом правиле`,
      };
    }
    seen.add(lower);

    for (const other of otherModes) {
      if (other.id === currentId || other.is_default_office) continue;
      const conflict = other.processes.find((p) => p.trim().toLowerCase() === lower);
      if (conflict) {
        return {
          processes,
          error: `Процесс «${proc}» уже привязан к правилу «${other.name}»`,
        };
      }
    }
  }

  return { processes, error: null };
}

const EMPTY_PRESET: GameModePreset = {
  id: "",
  name: "",
  description: "Пользовательское правило для игры",
  is_builtin: false,
  is_default_office: false,
  enabled: true,
  processes: [],
  action_type: "switch_profile",
  target_profile_idx: 1,
  wasd_actuation_mm: 0.4,
  ability_actuation_mm: 1.2,
  jump_actuation_mm: 1.5,
  other_actuation_mm: 1.5,
  wasd_rt_enabled: true,
  wasd_rt_down_mm: 0.15,
  wasd_rt_up_mm: 0.15,
  deadzone_up_mm: 0.1,
  deadzone_down_mm: 0.1,
  socd_ad_enabled: false,
  socd_mode: "last_input",
  win_lock: true,
};

const QUICK_TEMPLATES: Array<Omit<GameModePreset, "id" | "is_builtin" | "is_default_office" | "enabled">> = [
  {
    name: "Marvel Rivals",
    description: "Быстрые стрейфы (WASD 0.4 мм + RT + SOCD), спокойные способности Q/E/Shift.",
    processes: ["Marvel-Win64-Shipping.exe"],
    action_type: "apply_preset",
    target_profile_idx: 1,
    wasd_actuation_mm: 0.4,
    ability_actuation_mm: 1.3,
    jump_actuation_mm: 1.5,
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
    name: "Apex Legends",
    description: "Резкий стрейф без аппаратного SOCD (безопасно для турниров).",
    processes: ["r5apex.exe", "r5apex_dx12.exe"],
    action_type: "apply_preset",
    target_profile_idx: 1,
    wasd_actuation_mm: 0.35,
    ability_actuation_mm: 1.2,
    jump_actuation_mm: 1.2,
    other_actuation_mm: 1.5,
    wasd_rt_enabled: true,
    wasd_rt_down_mm: 0.12,
    wasd_rt_up_mm: 0.12,
    deadzone_up_mm: 0.1,
    deadzone_down_mm: 0.1,
    socd_ad_enabled: false,
    socd_mode: "neutral",
    win_lock: true,
  },
  {
    name: "osu! (Ритм)",
    description: "Сверхчувствительный Rapid Trigger 0.10 мм для стримов без залипаний.",
    processes: ["osu!.exe"],
    action_type: "apply_preset",
    target_profile_idx: 2,
    wasd_actuation_mm: 0.25,
    ability_actuation_mm: 0.25,
    jump_actuation_mm: 1.5,
    other_actuation_mm: 0.3,
    wasd_rt_enabled: true,
    wasd_rt_down_mm: 0.1,
    wasd_rt_up_mm: 0.1,
    deadzone_up_mm: 0.08,
    deadzone_down_mm: 0.08,
    socd_ad_enabled: false,
    socd_mode: "neutral",
    win_lock: true,
  },
  {
    name: "Dota 2 / LoL",
    description: "Надёжный ход 1.0 мм без случайных ультимейтов, Win Lock включён.",
    processes: ["dota2.exe", "League of Legends.exe"],
    action_type: "apply_preset",
    target_profile_idx: 2,
    wasd_actuation_mm: 1.0,
    ability_actuation_mm: 1.0,
    jump_actuation_mm: 1.4,
    other_actuation_mm: 1.4,
    wasd_rt_enabled: false,
    wasd_rt_down_mm: 0.2,
    wasd_rt_up_mm: 0.2,
    deadzone_up_mm: 0.15,
    deadzone_down_mm: 0.15,
    socd_ad_enabled: false,
    socd_mode: "neutral",
    win_lock: true,
  },
];

const ZoneBar: React.FC<{ label: string; mm: number; color: string }> = ({ label, mm, color }) => {
  const pct = Math.max(8, Math.min(100, (mm / 3.4) * 100));
  return (
    <div className="flex items-center gap-2 text-[11px]">
      <span className="w-20 text-[var(--text-muted)] shrink-0 truncate">{label}</span>
      <div className="flex-1 h-2 rounded-full bg-[var(--bg-surface-2)] overflow-hidden border border-[var(--border-subtle)]">
        <div className="h-full rounded-full" style={{ width: `${pct}%`, background: color }} />
      </div>
      <span className="w-10 text-right font-mono font-semibold text-[var(--text-primary)] shrink-0">
        {mm.toFixed(2)}
      </span>
    </div>
  );
};

export const GameModesView: React.FC<GameModesViewProps> = ({
  settings,
  profiles,
  currentProfileIdx,
  backupInfo,
  autostartEnabled,
  onToggleAutostart,
  onUpdateSettings,
  onApplyMode,
  onRestoreBackup,
  applyingId,
  restoringBackup,
  initialEditId = null,
}) => {
  const [editing, setEditing] = useState<GameModePreset | null>(() => {
    if (!initialEditId) return null;
    const found = settings.game_modes.find((m) => m.id === initialEditId);
    return found ? { ...found, enabled: found.enabled ?? true, processes: [...found.processes] } : null;
  });
  const [procText, setProcText] = useState(() => {
    if (!initialEditId) return "";
    return settings.game_modes.find((m) => m.id === initialEditId)?.processes.join(", ") ?? "";
  });
  const [runningProcs, setRunningProcs] = useState<string[]>([]);
  const [loadingProcs, setLoadingProcs] = useState(false);
  const [showSystemProcs, setShowSystemProcs] = useState(false);
  const editorRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (editing) {
      requestAnimationFrame(() => {
        editorRef.current?.scrollIntoView({ behavior: "auto", block: "end" });
      });
    }
  }, [editing?.id]);

  const loadProcs = useCallback(async () => {
    setLoadingProcs(true);
    try {
      const list = await safeInvoke<string[]>("get_running_processes");
      setRunningProcs(list ?? []);
    } catch {
      setRunningProcs([]);
    } finally {
      setLoadingProcs(false);
    }
  }, []);

  useEffect(() => {
    loadProcs();
  }, [loadProcs]);

  const runningSet = useMemo(
    () => new Set(runningProcs.map((p) => p.toLowerCase())),
    [runningProcs]
  );

  const filteredProcs = useMemo(() => {
    if (showSystemProcs) return runningProcs;
    return runningProcs.filter((p) => !SYSTEM_PROCESS_NOISE.has(p.toLowerCase()));
  }, [runningProcs, showSystemProcs]);

  const procValidation = useMemo(() => {
    if (!editing) return { processes: [], error: null };
    return validateGameModeProcesses(
      procText,
      editing.is_default_office,
      settings.game_modes,
      editing.id
    );
  }, [editing, procText, settings.game_modes]);

  const profileName = (idx: number) =>
    profiles.find((p) => p.index === idx)?.name ?? `Профиль ${idx + 1}`;

  const toggleRuleEnabled = (id: string, nextEnabled: boolean) => {
    const nextModes = settings.game_modes.map((m) =>
      m.id === id ? { ...m, enabled: nextEnabled } : m
    );
    onUpdateSettings({ ...settings, game_modes: nextModes });
  };

  const openEditor = (preset?: GameModePreset) => {
    if (preset) {
      setEditing({
        ...preset,
        enabled: preset.enabled ?? true,
        action_type: preset.action_type ?? "apply_preset",
        target_profile_idx: preset.target_profile_idx ?? 1,
        processes: [...preset.processes],
      });
      setProcText(preset.processes.join(", "));
    } else {
      setEditing({ ...EMPTY_PRESET, id: `custom_${Date.now()}` });
      setProcText("");
    }
    loadProcs();
  };

  const applyTemplate = (tpl: (typeof QUICK_TEMPLATES)[number]) => {
    setEditing({
      ...tpl,
      id: `custom_${Date.now()}`,
      is_builtin: false,
      is_default_office: false,
      enabled: true,
      processes: [...tpl.processes],
    });
    setProcText(tpl.processes.join(", "));
  };

  const saveEditor = () => {
    if (!editing || !editing.name.trim() || procValidation.error) return;
    const updated: GameModePreset = {
      ...editing,
      name: editing.name.trim(),
      processes: procValidation.processes,
    };
    const exists = settings.game_modes.some((m) => m.id === updated.id);
    const nextModes = exists
      ? settings.game_modes.map((m) => (m.id === updated.id ? updated : m))
      : [...settings.game_modes, updated];
    onUpdateSettings({ ...settings, game_modes: nextModes });
    setEditing(null);
  };

  const deleteMode = (id: string) => {
    const nextModes = settings.game_modes.filter((m) => m.id !== id);
    onUpdateSettings({
      ...settings,
      game_modes: nextModes,
      active_mode_id: settings.active_mode_id === id ? "" : settings.active_mode_id,
    });
  };

  const autoOn = settings.auto_game_mode_enabled;

  return (
    <div className="space-y-4">
      {/* Master Auto-Detect Card */}
      <div
        className={`rounded-2xl border p-4 space-y-3 transition-colors ${
          autoOn
            ? "bg-[var(--bg-surface)] border-[var(--accent)]/50"
            : "bg-[var(--bg-surface)] border-[var(--border-subtle)]"
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-sm font-bold flex items-center">
              Автопереключение по запущенной игре
              <InfoTip text="Когда тумблер выключен, фоновый монитор полностью остановлен и НИКОГДА не меняет профили клавиатуры. При включении монитор реагирует только на запуск игры и автоматически возвращает исходный профиль после её закрытия." />
            </h2>
            {autoOn ? (
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-[var(--success-soft)] text-[var(--success)] text-[11px] font-semibold">
                Активен
              </span>
            ) : (
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-[var(--bg-surface-2)] text-[var(--text-muted)] text-[11px] font-medium">
                Выключен
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={loadProcs}
              disabled={loadingProcs}
              title="Проверить запущенные процессы"
              aria-label="Проверить запущенные процессы"
              className="h-9 w-9 flex items-center justify-center rounded-xl bg-[var(--bg-surface-2)] border border-[var(--border-subtle)] hover:border-[var(--accent)] cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingProcs ? "animate-spin" : ""}`} />
            </button>
            <button
              type="button"
              onClick={() => openEditor()}
              className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl bg-gradient-to-r from-[var(--accent)] to-[var(--accent-2)] text-white text-xs font-semibold cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Добавить игру
            </button>
            <div className="flex items-center gap-2 pl-2 border-l border-[var(--border-subtle)] text-xs">
              <span className="text-[var(--text-secondary)] font-medium">Авторежим</span>
              <Toggle
                checked={autoOn}
                onChange={(v) => onUpdateSettings({ ...settings, auto_game_mode_enabled: v })}
              />
            </div>
          </div>
        </div>

        {/* Background Tray & Windows Autostart Strip */}
        <div className="pt-3 border-t border-[var(--border-subtle)] flex flex-wrap items-center justify-end gap-4 text-xs">
          <div className="flex items-center gap-2">
            <span className="text-[var(--text-secondary)] font-medium">В трей при закрытии</span>
            <Toggle
              checked={settings.minimize_to_tray}
              onChange={(v) => onUpdateSettings({ ...settings, minimize_to_tray: v })}
            />
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[var(--text-secondary)] font-medium">Автозапуск с Windows</span>
            <Toggle checked={autostartEnabled} onChange={onToggleAutostart} />
          </div>
        </div>
      </div>

      {/* Automatic Backup Restore Banner (shown whenever a preset was applied over a user profile) */}
      {backupInfo && (
        <div className="rounded-2xl bg-[var(--warning-soft)] border border-[var(--warning)]/40 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs">
            <ShieldCheck className="w-4 h-4 text-[var(--warning)] shrink-0" />
            <span className="text-[var(--text-primary)] font-medium">
              Резервная копия слота {backupInfo.profile_idx + 1} сохранена до «{backupInfo.applied_mode_name}»
            </span>
          </div>
          <button
            type="button"
            disabled={restoringBackup}
            onClick={onRestoreBackup}
            className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-xl bg-[var(--warning)] text-black text-xs font-bold cursor-pointer disabled:opacity-50"
          >
            <RotateCcw className={`w-3.5 h-3.5 ${restoringBackup ? "animate-spin" : ""}`} />
            Вернуть исходные настройки
          </button>
        </div>
      )}

      {/* Mode Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
        {settings.game_modes.map((mode) => {
          const actionType: GameModeAction = mode.action_type ?? "apply_preset";
          const isSwitchProfile = actionType === "switch_profile";
          const isRuleEnabled = mode.enabled !== false;
          const isAutoActive = autoOn && isRuleEnabled && Boolean(settings.active_mode_id) && settings.active_mode_id === mode.id;
          const isManualActive = !autoOn && Boolean(settings.active_mode_id) && settings.active_mode_id === mode.id;
          const isBusy = applyingId === mode.id;
          const matchedExe = mode.processes.find((p) => runningSet.has(p.trim().toLowerCase()));
          const rtEqual = Math.abs(mode.wasd_rt_down_mm - mode.wasd_rt_up_mm) < 0.005;
          const dzEqual = Math.abs(mode.deadzone_up_mm - mode.deadzone_down_mm) < 0.005;
          const cleanDesc = mode.description.replace(/\.$/, "");

          return (
            <div
              key={mode.id}
              className={`rounded-2xl border p-4 flex flex-col justify-between gap-3.5 transition-all ${
                !isRuleEnabled
                  ? "bg-[var(--bg-surface)]/70 border-[var(--border-subtle)] opacity-75"
                  : isAutoActive
                  ? "bg-[var(--accent-soft)]/45 border-[var(--accent)]"
                  : isManualActive
                  ? "bg-[var(--bg-surface)] border-[var(--accent)]/60"
                  : "bg-[var(--bg-surface)] border-[var(--border-subtle)]"
              }`}
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className={`h-9 w-9 rounded-xl flex items-center justify-center shrink-0 ${
                        mode.is_default_office
                          ? "bg-slate-500/20 text-[var(--text-secondary)]"
                          : isSwitchProfile
                          ? "bg-emerald-500/20 text-emerald-400"
                          : "bg-gradient-to-br from-[var(--accent)] to-[var(--accent-2)] text-white"
                      }`}
                    >
                      {mode.is_default_office ? (
                        <Briefcase className="w-4 h-4" />
                      ) : isSwitchProfile ? (
                        <Layers className="w-4 h-4" />
                      ) : (
                        <Gamepad2 className="w-4 h-4" />
                      )}
                    </span>
                    <div className="min-w-0">
                      <div className="text-sm font-bold leading-snug">{mode.name}</div>
                      {mode.processes.length > 0 ? (
                        <div className="text-[11px] font-mono text-[var(--accent)] leading-snug break-words mt-0.5">
                          {mode.processes.join(", ")}
                        </div>
                      ) : (
                        <div className="text-[11px] text-[var(--text-muted)]">Ручной шаблон</div>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {matchedExe && isRuleEnabled && (
                      <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-[var(--success-soft)] text-[var(--success)] text-[10px] font-bold">
                        Запущена
                      </span>
                    )}
                    <div
                      className="flex items-center gap-1"
                      title={isRuleEnabled ? "Правило участвует в автопереключении" : "Правило отключено для автопереключения"}
                    >
                      <Toggle
                        checked={isRuleEnabled}
                        onChange={(v) => toggleRuleEnabled(mode.id, v)}
                      />
                    </div>
                  </div>
                </div>

                {/* Clear Action Mode Badge */}
                <div className="flex flex-wrap items-center gap-1.5">
                  {isSwitchProfile ? (
                    <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/35 text-emerald-400 text-[10.5px] font-semibold">
                      Слот {mode.target_profile_idx + 1} · {profileName(mode.target_profile_idx)}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[var(--bg-surface-2)] border border-[var(--border-subtle)] text-[var(--text-secondary)] text-[10.5px] font-medium">
                      <Sliders className="w-3 h-3 text-[var(--accent)]" />
                      Пресет хода / RT
                    </span>
                  )}
                </div>

                <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                  {cleanDesc}
                </p>

                {!isSwitchProfile && (
                  <>
                    {/* Color-coded actuation zone bars */}
                    <div className="space-y-1.5 pt-2 border-t border-[var(--border-subtle)]">
                      <ZoneBar label="WASD" mm={mode.wasd_actuation_mm} color="linear-gradient(90deg, #10b981, #34d399)" />
                      <ZoneBar label="Способности" mm={mode.ability_actuation_mm} color="linear-gradient(90deg, #38bdf8, #818cf8)" />
                      <ZoneBar label="Прыжок/Прис." mm={mode.jump_actuation_mm} color="linear-gradient(90deg, #f59e0b, #fbbf24)" />
                      <ZoneBar label="Остальные" mm={mode.other_actuation_mm} color="linear-gradient(90deg, #64748b, #94a3b8)" />
                    </div>

                    {/* Feature pills (active options only, collapsed equal pairs) */}
                    <div className="flex flex-wrap gap-1.5 text-[10.5px]">
                      {mode.wasd_rt_enabled && (
                        <span className="px-2 py-0.5 rounded-md border font-mono bg-emerald-500/15 border-emerald-500/40 text-emerald-500">
                          {rtEqual
                            ? `RT ${mode.wasd_rt_down_mm.toFixed(2)} мм`
                            : `RT ${mode.wasd_rt_down_mm.toFixed(2)}/${mode.wasd_rt_up_mm.toFixed(2)} мм`}
                        </span>
                      )}
                      {mode.socd_ad_enabled && (
                        <span className="px-2 py-0.5 rounded-md border bg-pink-500/15 border-pink-500/40 text-pink-500 font-semibold">
                          SOCD A↔D
                        </span>
                      )}
                      <span className="px-2 py-0.5 rounded-md bg-[var(--bg-surface-2)] border border-[var(--border-subtle)] text-[var(--text-secondary)] font-mono">
                        {dzEqual
                          ? `DZ ${mode.deadzone_up_mm.toFixed(2)} мм`
                          : `DZ ${mode.deadzone_up_mm.toFixed(2)}/${mode.deadzone_down_mm.toFixed(2)} мм`}
                      </span>
                      {mode.win_lock && (
                        <span className="px-2 py-0.5 rounded-md bg-[var(--bg-surface-2)] border border-[var(--border-subtle)] text-[var(--text-secondary)]">
                          Win Lock
                        </span>
                      )}
                    </div>
                  </>
                )}
              </div>

              <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--border-subtle)]">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => onApplyMode(mode.id)}
                  className={`flex-1 inline-flex items-center justify-center gap-1.5 h-8 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                    isAutoActive
                      ? "bg-[var(--accent)] text-white"
                      : isManualActive
                      ? "bg-[var(--accent-soft)] text-[var(--accent)] border border-[var(--accent)]/50"
                      : "bg-[var(--bg-surface-2)] border border-[var(--border-strong)] hover:border-[var(--accent)]"
                  }`}
                >
                  {isBusy ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  ) : isAutoActive || isManualActive ? (
                    <Check className="w-3.5 h-3.5" />
                  ) : (
                    <Play className="w-3.5 h-3.5" />
                  )}
                  {isAutoActive
                    ? "Активен (авто)"
                    : isManualActive
                    ? "Применён вручную"
                    : isSwitchProfile
                    ? `Включить Слот ${mode.target_profile_idx + 1}`
                    : "Применить вручную"}
                </button>
                <button
                  type="button"
                  onClick={() => openEditor(mode)}
                  title="Настроить правило"
                  className="h-8 w-8 rounded-lg bg-[var(--bg-surface-2)] border border-[var(--border-subtle)] hover:border-[var(--accent)] flex items-center justify-center cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
                {!mode.is_builtin && (
                  <button
                    type="button"
                    onClick={() => deleteMode(mode.id)}
                    title="Удалить правило"
                    className="h-8 w-8 rounded-lg bg-[var(--bg-surface-2)] border border-[var(--border-subtle)] hover:border-[var(--danger)] hover:text-[var(--danger)] flex items-center justify-center cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Add/Edit Rule Editor */}
      {editing && (
        <div
          ref={editorRef}
          className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--accent)] p-3.5 space-y-2.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold">
              {settings.game_modes.some((m) => m.id === editing.id)
                ? `Настройка правила: ${editing.name}`
                : "Новое правило для игры"}
            </h3>
            <button
              type="button"
              onClick={() => setEditing(null)}
              className="p-1 rounded-lg hover:bg-[var(--bg-surface-2)] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {!settings.game_modes.some((m) => m.id === editing.id) && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="inline-flex items-center gap-1 text-[var(--text-muted)]">
                <Sparkles className="w-3.5 h-3.5 text-[var(--accent)]" />
                Быстрые шаблоны:
              </span>
              {QUICK_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.name}
                  type="button"
                  onClick={() => applyTemplate(tpl)}
                  className="px-2.5 py-1 rounded-lg bg-[var(--bg-surface-2)] border border-[var(--border-subtle)] hover:border-[var(--accent)] font-medium cursor-pointer"
                >
                  {tpl.name}
                </button>
              ))}
            </div>
          )}

          {/* Action Type Selector: Switch Profile Slot (Safe) vs Apply Preset (With Backup) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => setEditing({ ...editing, action_type: "switch_profile" })}
              className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                editing.action_type === "switch_profile"
                  ? "bg-emerald-500/12 border-emerald-500"
                  : "bg-[var(--bg-surface-2)] border-[var(--border-subtle)] hover:border-[var(--border-strong)]"
              }`}
            >
              <div className="flex items-center gap-2 text-xs font-bold">
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
                <span>Переключить слот памяти (рекомендуется)</span>
              </div>
              <p className="text-[11px] text-[var(--text-muted)] mt-1 leading-snug">
                Просто переключает встроенный профиль #1 / #2 / #3 без перезаписи настроек
              </p>
            </button>

            <button
              type="button"
              onClick={() => setEditing({ ...editing, action_type: "apply_preset" })}
              className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                editing.action_type === "apply_preset"
                  ? "bg-[var(--accent-soft)] border-[var(--accent)]"
                  : "bg-[var(--bg-surface-2)] border-[var(--border-subtle)] hover:border-[var(--border-strong)]"
              }`}
            >
              <div className="flex items-center gap-2 text-xs font-bold">
                <Sliders className="w-4 h-4 text-[var(--accent)]" />
                <span>Применить пресет хода / RT / SOCD</span>
              </div>
              <p className="text-[11px] text-[var(--text-muted)] mt-1 leading-snug">
                Автоматически делает резервную копию текущего профиля и восстанавливает её при выходе из игры
              </p>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-[var(--text-secondary)] block mb-1">Название</label>
              <input
                type="text"
                value={editing.name}
                onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                placeholder="Например, Marvel Rivals"
                className="w-full h-9 px-3 rounded-lg bg-[var(--bg-surface-2)] border border-[var(--border-strong)] text-xs"
              />
            </div>

            {!editing.is_default_office && (
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs text-[var(--text-secondary)]">
                    Процесс (.exe) через запятую
                  </label>
                  <label className="inline-flex items-center gap-1 text-[10.5px] text-[var(--text-muted)] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={showSystemProcs}
                      onChange={(e) => setShowSystemProcs(e.target.checked)}
                    />
                    Показать системные
                  </label>
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={procText}
                    onChange={(e) => setProcText(e.target.value)}
                    placeholder="Overwatch.exe"
                    className={`flex-1 h-9 px-3 rounded-lg bg-[var(--bg-surface-2)] border text-xs font-mono ${
                      procValidation.error ? "border-[var(--danger)]" : "border-[var(--border-strong)]"
                    }`}
                  />
                  <select
                    value=""
                    onChange={(e) => {
                      if (!e.target.value) return;
                      const list = procText.split(",").map((s) => s.trim()).filter(Boolean);
                      if (!list.some((p) => p.toLowerCase() === e.target.value.toLowerCase())) {
                        list.push(e.target.value);
                      }
                      setProcText(list.join(", "));
                    }}
                    className="w-44 h-9 px-2 rounded-lg bg-[var(--bg-surface-2)] border border-[var(--border-strong)] text-xs"
                  >
                    <option value="">
                      {loadingProcs ? "Загрузка" : `Из запущенных (${filteredProcs.length})`}
                    </option>
                    {filteredProcs.map((p) => (
                      <option key={p} value={p}>{p}</option>
                    ))}
                  </select>
                </div>
                {procValidation.error && (
                  <p className="text-[11px] text-[var(--danger)] mt-1">{procValidation.error}</p>
                )}
              </div>
            )}
          </div>

          <div>
            <label className="text-xs text-[var(--text-secondary)] block mb-1">Краткое описание</label>
            <input
              type="text"
              value={editing.description}
              onChange={(e) => setEditing({ ...editing, description: e.target.value })}
              placeholder="Например, WASD 0.4 мм + Rapid Trigger для быстрых стрейфов"
              className="w-full h-9 px-3 rounded-lg bg-[var(--bg-surface-2)] border border-[var(--border-strong)] text-xs"
            />
          </div>

          {editing.action_type === "switch_profile" ? (
            <div className="p-3.5 rounded-xl bg-[var(--bg-surface-2)] border border-[var(--border-subtle)] space-y-2">
              <label className="text-xs font-semibold block">
                Какой встроенный профиль клавиатуры включать для этой игры:
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {profiles.map((p) => {
                  const active = editing.target_profile_idx === p.index;
                  return (
                    <button
                      key={p.index}
                      type="button"
                      onClick={() => setEditing({ ...editing, target_profile_idx: p.index })}
                      className={`p-2.5 rounded-xl border text-left cursor-pointer transition-all ${
                        active
                          ? "bg-emerald-500/15 border-emerald-500 text-emerald-400 font-bold"
                          : "bg-[var(--bg-surface)] border-[var(--border-subtle)] hover:border-[var(--border-strong)]"
                      }`}
                    >
                      <div className="text-[10.5px] font-mono opacity-75">Слот {p.index + 1}</div>
                      <div className="text-xs truncate mt-0.5">{p.name}</div>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
                {[
                  { label: "WASD ход", key: "wasd_actuation_mm" as const, min: 0.1, max: 3.4 },
                  { label: "Способности Q/E/Shift", key: "ability_actuation_mm" as const, min: 0.1, max: 3.4 },
                  { label: "Прыжок / Присед", key: "jump_actuation_mm" as const, min: 0.1, max: 3.4 },
                  { label: "Остальные клавиши", key: "other_actuation_mm" as const, min: 0.1, max: 3.4 },
                ].map((f) => (
                  <div key={f.key} className="space-y-1">
                    <div className="flex justify-between">
                      <span className="text-[var(--text-secondary)]">{f.label}</span>
                      <span className="font-mono font-semibold">{editing[f.key].toFixed(2)} мм</span>
                    </div>
                    <input
                      type="range"
                      min={f.min}
                      max={f.max}
                      step={0.05}
                      value={editing[f.key]}
                      onChange={(e) => setEditing({ ...editing, [f.key]: Number(e.target.value) })}
                      className="aula-slider"
                    />
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-2 md:grid-cols-4 gap-3 pt-2 border-t border-[var(--border-subtle)] text-xs">
                {[
                  { label: "RT нажатие (вниз)", key: "wasd_rt_down_mm" as const, min: 0.05, max: 1.5, disabled: !editing.wasd_rt_enabled },
                  { label: "RT отпускание (вверх)", key: "wasd_rt_up_mm" as const, min: 0.05, max: 1.5, disabled: !editing.wasd_rt_enabled },
                  { label: "Верхняя мёртв. зона", key: "deadzone_up_mm" as const, min: 0.0, max: 0.8, disabled: false },
                  { label: "Нижняя мёртв. зона", key: "deadzone_down_mm" as const, min: 0.0, max: 0.8, disabled: false },
                ].map((f) => (
                  <div key={f.key} className={`space-y-1 ${f.disabled ? "opacity-45" : ""}`}>
                    <div className="flex justify-between">
                      <span className="text-[var(--text-secondary)]">{f.label}</span>
                      <span className="font-mono font-semibold">{editing[f.key].toFixed(2)} мм</span>
                    </div>
                    <input
                      type="range"
                      min={f.min}
                      max={f.max}
                      step={0.01}
                      disabled={f.disabled}
                      value={editing[f.key]}
                      onChange={(e) => setEditing({ ...editing, [f.key]: Number(e.target.value) })}
                      className="aula-slider"
                    />
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-6 pt-2 border-t border-[var(--border-subtle)] text-xs">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <Toggle
                    checked={editing.wasd_rt_enabled}
                    onChange={(v) => setEditing({ ...editing, wasd_rt_enabled: v })}
                  />
                  <span>Rapid Trigger на WASD</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <Toggle
                    checked={editing.socd_ad_enabled}
                    onChange={(v) => setEditing({ ...editing, socd_ad_enabled: v })}
                  />
                  <span>SOCD (A ↔ D)</span>
                </label>
                {editing.socd_ad_enabled && (
                  <select
                    value={editing.socd_mode}
                    onChange={(e) => setEditing({ ...editing, socd_mode: e.target.value as SocdMode })}
                    className="h-8 px-2 rounded-lg bg-[var(--bg-surface-2)] border border-[var(--border-strong)]"
                  >
                    <option value="last_input">Последнее нажатие (Snap Tap)</option>
                    <option value="neutral">Нейтраль</option>
                    <option value="key1_priority">Приоритет A</option>
                    <option value="key2_priority">Приоритет D</option>
                  </select>
                )}
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <Toggle
                    checked={editing.win_lock}
                    onChange={(v) => setEditing({ ...editing, win_lock: v })}
                  />
                  <span>Блокировать Win</span>
                </label>
              </div>
            </>
          )}

          <div className="flex justify-end gap-2 pt-2 border-t border-[var(--border-subtle)]">
            <button
              type="button"
              onClick={() => setEditing(null)}
              className="px-4 py-1.5 rounded-xl bg-[var(--bg-surface-2)] text-xs font-medium cursor-pointer"
            >
              Отмена
            </button>
            <button
              type="button"
              disabled={!editing.name.trim() || Boolean(procValidation.error)}
              onClick={saveEditor}
              className="px-4 py-1.5 rounded-xl bg-gradient-to-r from-[var(--accent)] to-[var(--accent-2)] text-white text-xs font-semibold disabled:opacity-40 cursor-pointer"
            >
              Сохранить правило
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
