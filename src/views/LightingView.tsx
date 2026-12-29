import React, { useEffect, useRef } from "react";
import { Sparkles, PanelLeft, Paintbrush, Eraser, PaintBucket, RefreshCw } from "lucide-react";
import {
  KeyRgb,
  KeyboardState,
  MainLightConfig,
  Rgb,
  SideLightConfig,
} from "../types";
import {
  ALWAYS_RAINBOW_MAIN_MODES,
  ALWAYS_RAINBOW_SIDE_MODES,
  DEFAULT_VISIBLE_RGB,
  MAIN_LIGHT_MODES,
  SIDE_LIGHT_MODES,
  SPEED_DISABLED_MAIN_MODES,
  SPEED_DISABLED_SIDE_MODES,
  WASD_POSITIONS,
  isBlackRgb,
} from "../constants";
import { ColorPicker } from "../components/ColorPicker";
import { Toggle } from "../components/Toggle";
import { InfoTip } from "../components/InfoTip";

export type LightingSubTab = "main" | "side" | "custom";

interface LightingViewProps {
  state: KeyboardState;
  subTab: LightingSubTab;
  onSubTabChange: (tab: LightingSubTab) => void;
  brushColor: Rgb;
  onBrushColorChange: (c: Rgb) => void;
  onUpdateMainLight: (cfg: MainLightConfig, immediate?: boolean) => void;
  onUpdateSideLight: (cfg: SideLightConfig, immediate?: boolean) => void;
  onApplyCustomBatch: (items: KeyRgb[]) => void;
  onSyncLightingFromDevice: () => void;
}

export const LightingView: React.FC<LightingViewProps> = ({
  state,
  subTab,
  onSubTabChange,
  brushColor,
  onBrushColorChange,
  onUpdateMainLight,
  onUpdateSideLight,
  onApplyCustomBatch,
  onSyncLightingFromDevice,
}) => {
  const ml = state.main_light;
  const sl = state.side_light;

  // Remember the last non-black colors so disabling Rainbow NEVER sends black (0,0,0) to the keyboard
  const lastMainColorRef = useRef<Rgb>(
    isBlackRgb(ml.color) ? DEFAULT_VISIBLE_RGB : ml.color
  );
  const lastSideColorRef = useRef<Rgb>(
    isBlackRgb(sl.color) ? DEFAULT_VISIBLE_RGB : sl.color
  );
  const lastMainModeRef = useRef<number>(ml.mode > 0 ? ml.mode : 11);
  const lastSideModeRef = useRef<number>(sl.mode > 0 ? sl.mode : 1);
  // Remember user's rainbow preference outside always-rainbow modes so visiting mode 3/15/16 never clobbers single-color!
  const lastUserMainMixRef = useRef<boolean>(ml.mix_color);
  const lastUserSideMixRef = useRef<boolean>(sl.mix_color);

  useEffect(() => {
    if (!isBlackRgb(ml.color)) lastMainColorRef.current = ml.color;
    if (ml.mode > 0) lastMainModeRef.current = ml.mode;
    if (ml.mode > 0 && ml.mode !== 19 && !ALWAYS_RAINBOW_MAIN_MODES.has(ml.mode)) {
      lastUserMainMixRef.current = ml.mix_color;
    }
  }, [ml.color, ml.mode, ml.mix_color]);

  useEffect(() => {
    if (!isBlackRgb(sl.color)) lastSideColorRef.current = sl.color;
    if (sl.mode > 0) lastSideModeRef.current = sl.mode;
    if (sl.mode > 0 && !ALWAYS_RAINBOW_SIDE_MODES.has(sl.mode)) {
      lastUserSideMixRef.current = sl.mix_color;
    }
  }, [sl.color, sl.mode, sl.mix_color]);

  const tabs: Array<{ id: LightingSubTab; label: string; icon: React.ReactNode }> = [
    { id: "main", label: "Основная", icon: <Sparkles className="w-3.5 h-3.5" /> },
    { id: "side", label: "Лайтбокс", icon: <PanelLeft className="w-3.5 h-3.5" /> },
    { id: "custom", label: "Поклавишная", icon: <Paintbrush className="w-3.5 h-3.5" /> },
  ];

  const isSide = subTab === "side";
  const powerOn = isSide ? sl.mode !== 0 : ml.mode !== 0;
  const mainAlwaysRainbow = ALWAYS_RAINBOW_MAIN_MODES.has(ml.mode);
  const sideAlwaysRainbow = ALWAYS_RAINBOW_SIDE_MODES.has(sl.mode);
  const alwaysRainbow = isSide ? sideAlwaysRainbow : mainAlwaysRainbow;
  const rainbowOn = isSide
    ? sl.mix_color || sideAlwaysRainbow
    : ml.mix_color || mainAlwaysRainbow;

  const displayedMainColor = isBlackRgb(ml.color) ? lastMainColorRef.current : ml.color;
  const displayedSideColor = isBlackRgb(sl.color) ? lastSideColorRef.current : sl.color;

  const handleToggleRainbow = (nextRainbow: boolean) => {
    if (isSide) {
      if (sideAlwaysRainbow) return;
      lastUserSideMixRef.current = nextRainbow;
      const nextColor = nextRainbow ? sl.color : displayedSideColor;
      onUpdateSideLight({ ...sl, mix_color: nextRainbow, color: nextColor }, true);
    } else {
      if (mainAlwaysRainbow || ml.mode === 19) return;
      lastUserMainMixRef.current = nextRainbow;
      const nextColor = nextRainbow ? ml.color : displayedMainColor;
      onUpdateMainLight({ ...ml, mix_color: nextRainbow, color: nextColor }, true);
    }
  };

  return (
    <div className="space-y-3">
      {/* Unified compact top bar: sub-tabs left, Power + Rainbow toggles right */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {tabs.map((t) => {
            const active = subTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => onSubTabChange(t.id)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold border transition-all cursor-pointer ${
                  active
                    ? "bg-[var(--accent-soft)] text-[var(--accent)] border-[var(--accent)]/40"
                    : "bg-[var(--bg-surface)] text-[var(--text-secondary)] border-[var(--border-subtle)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)]"
                }`}
              >
                {t.icon}
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        {subTab !== "custom" && (
          <div className="flex items-center gap-3 px-3 py-1.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
            <button
              type="button"
              title="Считать подсветку с клавиатуры"
              aria-label="Считать подсветку с клавиатуры"
              onClick={onSyncLightingFromDevice}
              className="h-7 w-7 flex items-center justify-center rounded-lg bg-[var(--bg-surface-2)] border border-[var(--border-subtle)] hover:border-[var(--accent)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
            <div className="h-4 w-px bg-[var(--border-subtle)]" />
            <div className="flex items-center gap-2 text-xs">
              <span className="text-[var(--text-secondary)] font-medium">
                Разноцветный режим
              </span>
              <Toggle
                checked={rainbowOn}
                disabled={!powerOn || alwaysRainbow || (!isSide && ml.mode === 19)}
                onChange={handleToggleRainbow}
              />
            </div>
            <div className="h-4 w-px bg-[var(--border-subtle)]" />
            <div className="flex items-center gap-2 text-xs">
              <span className="text-[var(--text-secondary)] font-medium">
                {isSide ? "Подсветка лайтбокса" : "Подсветка клавиш"}
              </span>
              <Toggle
                checked={powerOn}
                onChange={(on) =>
                  isSide
                    ? onUpdateSideLight(
                        { ...sl, mode: on ? (sl.mode === 0 ? lastSideModeRef.current : sl.mode) : 0 },
                        true
                      )
                    : onUpdateMainLight(
                        { ...ml, mode: on ? (ml.mode === 0 ? lastMainModeRef.current : ml.mode) : 0 },
                        true
                      )
                }
              />
            </div>
          </div>
        )}
      </div>

      {/* MAIN LIGHTING (compact static grid — zero scrolling!) */}
      {subTab === "main" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
          <div className="lg:col-span-7 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)] shrink-0">
                Эффекты
              </h3>
              <span className="text-[11px] text-[var(--text-secondary)] truncate">
                {MAIN_LIGHT_MODES.find((m) => m.id === ml.mode)?.desc}
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
              {MAIN_LIGHT_MODES.map((m) => {
                const active = ml.mode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    title={m.desc}
                    onClick={() => {
                      const nextMix = ALWAYS_RAINBOW_MAIN_MODES.has(m.id)
                        ? true
                        : m.id === 19 || m.id === 0
                        ? ml.mix_color
                        : lastUserMainMixRef.current;
                      const nextColor = !nextMix && isBlackRgb(ml.color) ? lastMainColorRef.current : ml.color;
                      onUpdateMainLight({ ...ml, mode: m.id, mix_color: nextMix, color: nextColor }, true);
                    }}
                    className={`px-2.5 py-2 rounded-lg border text-left transition-all cursor-pointer ${
                      active
                        ? "bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--accent)]"
                        : "bg-[var(--bg-surface-2)] border-[var(--border-subtle)] text-[var(--text-primary)] hover:border-[var(--border-strong)]"
                    }`}
                  >
                    <div className="text-[11.5px] font-semibold leading-tight truncate">{m.name}</div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="lg:col-span-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-3.5 space-y-3">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="text-[var(--text-secondary)]">Яркость</span>
                  <span className="font-mono font-semibold">
                    {Math.round((ml.brightness / 20) * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={20}
                  step={1}
                  disabled={ml.mode === 0}
                  value={ml.brightness}
                  onChange={(e) => onUpdateMainLight({ ...ml, brightness: Number(e.target.value) })}
                  className="aula-slider"
                />
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="text-[var(--text-secondary)]">Скорость</span>
                  <span className="font-mono font-semibold">{ml.speed + 1} / 5</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={4}
                  step={1}
                  disabled={SPEED_DISABLED_MAIN_MODES.has(ml.mode)}
                  value={ml.speed}
                  onChange={(e) => onUpdateMainLight({ ...ml, speed: Number(e.target.value) })}
                  className="aula-slider"
                />
              </div>
            </div>

            <div className="pt-2.5 border-t border-[var(--border-subtle)] space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold">Цвет свечения</span>
                {mainAlwaysRainbow ? (
                  <span className="text-[11px] px-2 py-0.5 rounded-md bg-[var(--accent-soft)] text-[var(--accent)] font-medium">
                    Всегда радуга на клавиатуре
                  </span>
                ) : ml.mix_color ? (
                  <span className="text-[11px] text-[var(--text-muted)]">
                    Выбор цвета выключит радугу
                  </span>
                ) : null}
              </div>
              <ColorPicker
                color={displayedMainColor}
                disabled={ml.mode === 0 || ml.mode === 19 || mainAlwaysRainbow}
                onChange={(c) => {
                  lastMainColorRef.current = c;
                  lastUserMainMixRef.current = false;
                  onUpdateMainLight({ ...ml, mix_color: false, color: c });
                }}
              />
            </div>
          </div>
        </div>
      )}

      {/* SIDE LIGHTING / AMBIENT LIGHTBOX */}
      {subTab === "side" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
          <div className="lg:col-span-7 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-3.5 space-y-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)] flex items-center">
              Эффекты лайтбокса
              <InfoTip text="Управляет широкой RGB-полосой (лайтбоксом) на верхнем краю корпуса AULA HERO 68 HE. Работает независимо от подсветки клавиш." />
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {SIDE_LIGHT_MODES.map((m) => {
                const active = sl.mode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      const nextMix = ALWAYS_RAINBOW_SIDE_MODES.has(m.id)
                        ? true
                        : m.id === 0
                        ? sl.mix_color
                        : lastUserSideMixRef.current;
                      const nextColor = !nextMix && isBlackRgb(sl.color) ? lastSideColorRef.current : sl.color;
                      onUpdateSideLight({ ...sl, mode: m.id, mix_color: nextMix, color: nextColor }, true);
                    }}
                    className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                      active
                        ? "bg-[var(--accent-soft)] border-[var(--accent)]"
                        : "bg-[var(--bg-surface-2)] border-[var(--border-subtle)] hover:border-[var(--border-strong)]"
                    }`}
                  >
                    <div
                      className={`text-xs font-semibold ${
                        active ? "text-[var(--accent)]" : "text-[var(--text-primary)]"
                      }`}
                    >
                      {m.name}
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)] mt-0.5 leading-snug">
                      {m.desc}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="lg:col-span-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-3.5 space-y-3">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="text-[var(--text-secondary)]">Яркость</span>
                  <span className="font-mono font-semibold">{sl.brightness} / 4</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={4}
                  step={1}
                  disabled={sl.mode === 0}
                  value={sl.brightness}
                  onChange={(e) => onUpdateSideLight({ ...sl, brightness: Number(e.target.value) })}
                  className="aula-slider"
                />
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="text-[var(--text-secondary)]">Скорость</span>
                  <span className="font-mono font-semibold">{sl.speed + 1} / 5</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={4}
                  step={1}
                  disabled={SPEED_DISABLED_SIDE_MODES.has(sl.mode)}
                  value={sl.speed}
                  onChange={(e) => onUpdateSideLight({ ...sl, speed: Number(e.target.value) })}
                  className="aula-slider"
                />
              </div>
            </div>

            <div className="pt-2.5 border-t border-[var(--border-subtle)] space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold">Цвет лайтбокса</span>
                {sideAlwaysRainbow ? (
                  <span className="text-[11px] px-2 py-0.5 rounded-md bg-[var(--accent-soft)] text-[var(--accent)] font-medium">
                    Всегда радуга
                  </span>
                ) : sl.mix_color ? (
                  <span className="text-[11px] font-mono text-[var(--text-muted)]">
                    Радуга
                  </span>
                ) : null}
              </div>
              <ColorPicker
                color={displayedSideColor}
                disabled={sl.mode === 0 || sideAlwaysRainbow}
                onChange={(c) => {
                  lastSideColorRef.current = c;
                  lastUserSideMixRef.current = false;
                  onUpdateSideLight({ ...sl, mix_color: false, color: c });
                }}
              />
            </div>
          </div>
        </div>
      )}

      {/* PER-KEY CUSTOM RGB */}
      {subTab === "custom" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
          <div className="lg:col-span-6 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-3.5 space-y-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Цвет кисти
            </h3>
            <ColorPicker color={brushColor} onChange={onBrushColorChange} />
          </div>

          <div className="lg:col-span-6 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-3.5 space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Быстрая заливка и яркость
            </h3>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => {
                  if (ml.mode !== 19) onUpdateMainLight({ ...ml, mode: 19 }, true);
                  onApplyCustomBatch(state.keys.map((k) => ({ pos: k.pos, color: brushColor })));
                }}
                className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-[var(--bg-surface-2)] border border-[var(--border-subtle)] hover:border-[var(--accent)] text-xs font-semibold cursor-pointer"
              >
                <PaintBucket className="w-4 h-4 text-[var(--accent)]" />
                Все
              </button>
              <button
                type="button"
                onClick={() => {
                  if (ml.mode !== 19) onUpdateMainLight({ ...ml, mode: 19 }, true);
                  onApplyCustomBatch(WASD_POSITIONS.map((pos) => ({ pos, color: brushColor })));
                }}
                className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-[var(--bg-surface-2)] border border-[var(--border-subtle)] hover:border-[var(--accent)] text-xs font-semibold cursor-pointer"
              >
                <Paintbrush className="w-4 h-4 text-emerald-400" />
                WASD
              </button>
              <button
                type="button"
                onClick={() => {
                  if (ml.mode !== 19) onUpdateMainLight({ ...ml, mode: 19 }, true);
                  onApplyCustomBatch(
                    state.keys.map((k) => ({ pos: k.pos, color: { r: 0, g: 0, b: 0 } }))
                  );
                }}
                className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-[var(--bg-surface-2)] border border-[var(--border-subtle)] hover:border-[var(--danger)] text-xs font-semibold cursor-pointer"
              >
                <Eraser className="w-4 h-4 text-[var(--danger)]" />
                Очистить
              </button>
            </div>
            <div className="space-y-1 pt-1 border-t border-[var(--border-subtle)]">
              <div className="flex justify-between text-xs">
                <span className="text-[var(--text-secondary)]">Яркость подсветки</span>
                <span className="font-mono font-semibold">
                  {ml.mode === 0 ? "Выкл" : `${Math.round((ml.brightness / 20) * 100)}%`}
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={20}
                step={1}
                disabled={ml.mode === 0}
                value={ml.brightness}
                onChange={(e) => onUpdateMainLight({ ...ml, brightness: Number(e.target.value) })}
                className="aula-slider"
              />
            </div>
            {ml.mode !== 19 && (
              <div className="p-2.5 rounded-xl bg-[var(--warning-soft)] border border-[var(--warning)]/30 text-xs text-[var(--warning)] flex items-center justify-between gap-2">
                <span>Включите поклавишный режим, чтобы видеть раскраску на клавиатуре</span>
                <button
                  type="button"
                  onClick={() => onUpdateMainLight({ ...ml, mode: 19 }, true)}
                  className="shrink-0 px-3 py-1 rounded-lg bg-[var(--warning)] text-black font-semibold cursor-pointer"
                >
                  Включить
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
