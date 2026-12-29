import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AdvancedKeyConfig,
  KeyBindingValue,
  KeyDef,
  KeyFullState,
  KeycodeInfo,
  MacroDef,
  MainLightConfig,
  SideLightConfig,
  TravelSample,
} from "../types";
import { unitsToMm } from "../constants";
import {
  ReactivePulse,
  computeCustomLightingFrame,
  computeMainLightingFrame,
  computeSideLightGradient,
} from "../utils/lightingEngine";

export type KeyboardMode =
  | "lighting_main"
  | "lighting_side"
  | "lighting_custom"
  | "actuation"
  | "keymap"
  | "advanced";

interface KeyboardCanvasProps {
  layout: KeyDef[];
  widthU: number;
  heightU: number;
  deviceName?: string;
  keysState: KeyFullState[];
  keycodes: KeycodeInfo[];
  macros: MacroDef[];
  precisionDistance: number;
  mode: KeyboardMode;
  activeLayer?: number;
  mainLight: MainLightConfig;
  sideLight: SideLightConfig;
  selectedPositions: number[];
  onSelectionChange?: (positions: number[]) => void;
  onPaintKey?: (pos: number, erase: boolean) => void;
  advancedKeys: AdvancedKeyConfig[];
  travelMap?: Map<number, TravelSample>;
  maxTravelMm?: number;
  compact?: boolean;
}

const ADV_COLORS: Record<AdvancedKeyConfig["type"], { bg: string; label: string }> = {
  socd: { bg: "#ec4899", label: "SOCD" },
  dks: { bg: "#8b5cf6", label: "DKS" },
  mpt: { bg: "#f59e0b", label: "MPT" },
  mt: { bg: "#10b981", label: "MT" },
  tgl: { bg: "#06b6d4", label: "TGL" },
  end: { bg: "#f97316", label: "END" },
};

// Map browser KeyboardEvent.code -> ARM32_HID_68 physical pos for reactive lighting demo
const EVENT_CODE_TO_POS: Record<string, number> = {
  Escape: 1, Digit1: 15, Digit2: 16, Digit3: 17, Digit4: 18, Digit5: 19,
  Digit6: 20, Digit7: 21, Digit8: 22, Digit9: 23, Digit0: 24, Minus: 25,
  Equal: 26, Backspace: 27, Insert: 98, Tab: 28, KeyQ: 29, KeyW: 30,
  KeyE: 31, KeyR: 32, KeyT: 33, KeyY: 34, KeyU: 35, KeyI: 36, KeyO: 37,
  KeyP: 38, BracketLeft: 39, BracketRight: 40, Backslash: 41, Delete: 99,
  CapsLock: 42, KeyA: 43, KeyS: 44, KeyD: 45, KeyF: 46, KeyG: 47, KeyH: 48,
  KeyJ: 49, KeyK: 50, KeyL: 51, Semicolon: 52, Quote: 53, Enter: 54,
  PageUp: 102, ShiftLeft: 55, KeyZ: 56, KeyX: 57, KeyC: 58, KeyV: 59,
  KeyB: 60, KeyN: 61, KeyM: 62, Comma: 63, Period: 64, Slash: 65,
  ShiftRight: 66, ArrowUp: 74, PageDown: 103, ControlLeft: 67, MetaLeft: 68,
  AltLeft: 69, Space: 70, AltRight: 71, ControlRight: 73, ArrowLeft: 76,
  ArrowDown: 75, ArrowRight: 77,
};

export const KeyboardCanvas: React.FC<KeyboardCanvasProps> = ({
  layout,
  widthU,
  heightU,
  keysState,
  keycodes,
  macros,
  precisionDistance,
  mode,
  activeLayer = 0,
  mainLight,
  sideLight,
  selectedPositions,
  onSelectionChange,
  onPaintKey,
  advancedKeys,
  travelMap,
  maxTravelMm = 3.4,
  compact = false,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const pulsesRef = useRef<ReactivePulse[]>([]);
  const clockStartRef = useRef<number>(performance.now());
  const [painting, setPainting] = useState<null | "draw" | "erase">(null);
  const [dragBox, setDragBox] = useState<null | { x0: number; y0: number; x1: number; y1: number }>(null);
  const [animTime, setAnimTime] = useState(0);

  const isLightingTab =
    mode === "lighting_main" || mode === "lighting_side" || mode === "lighting_custom";

  // Live animation clock for lighting preview
  useEffect(() => {
    if (!isLightingTab) return;
    let rafId = 0;
    clockStartRef.current = performance.now();
    let lastPush = -100;
    const tick = (now: number) => {
      if (now - lastPush >= 33) { // smooth ~30fps
        const sec = Math.max(0, (now - clockStartRef.current) / 1000);
        pulsesRef.current = pulsesRef.current.filter((p) => sec - p.startedAt < 2.4);
        setAnimTime(sec);
        lastPush = now;
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isLightingTab]);

  // Trigger reactive ripples when user presses keys on their real keyboard!
  useEffect(() => {
    if (!isLightingTab) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const pos = EVENT_CODE_TO_POS[e.code];
      if (!pos) return;
      const def = layout.find((k) => k.pos === pos);
      if (!def) return;
      pulsesRef.current.push({
        pos,
        x: def.x + def.w * 0.5,
        y: def.y + def.h * 0.5,
        row: def.row,
        startedAt: Math.max(0, (performance.now() - clockStartRef.current) / 1000),
        hue: (pulsesRef.current.length * 67 + pos * 19) % 360,
      });
      if (pulsesRef.current.length > 10) pulsesRef.current.shift();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isLightingTab, layout]);

  const keyStateMap = useMemo(() => {
    const m = new Map<number, KeyFullState>();
    keysState.forEach((k) => m.set(k.pos, k));
    return m;
  }, [keysState]);

  const keycodeLabelMap = useMemo(() => {
    const m = new Map<number, string>();
    keycodes.forEach((k) => m.set(k.code, k.short_label));
    return m;
  }, [keycodes]);

  const advBadgeMap = useMemo(() => {
    const m = new Map<number, { bg: string; label: string }>();
    for (const adv of advancedKeys) {
      if (adv.type === "socd") {
        adv.keys.forEach((p) => m.set(p, ADV_COLORS.socd));
      } else {
        m.set(adv.pos, ADV_COLORS[adv.type]);
      }
    }
    return m;
  }, [advancedKeys]);

  const selectedSet = useMemo(() => new Set(selectedPositions), [selectedPositions]);

  // Real-time animated key colors & side-light gradient
  const liveColors = useMemo(() => {
    if (!isLightingTab) return null;
    if (mode === "lighting_custom") {
      return computeCustomLightingFrame(layout, keysState, mainLight);
    }
    return computeMainLightingFrame(
      layout,
      widthU,
      heightU,
      keysState,
      mainLight,
      animTime,
      pulsesRef.current
    );
  }, [isLightingTab, mode, layout, widthU, heightU, keysState, mainLight, animTime]);

  const sideGrad = useMemo(() => {
    return computeSideLightGradient(sideLight, animTime, 90);
  }, [sideLight, animTime]);

  const bindingLabel = (b: KeyBindingValue | undefined, fallback: string): string => {
    if (!b) return fallback;
    if (b.kind === "macro") {
      return macros[b.macro_idx]?.name?.slice(0, 6) || `M${b.macro_idx + 1}`;
    }
    return keycodeLabelMap.get(b.code) ?? fallback;
  };

  const handlePointerDownChassis = (e: React.PointerEvent<HTMLDivElement>) => {
    if (mode === "lighting_custom") return;
    if ((e.target as HTMLElement).closest("[data-key-pos]")) return;
    if (!onSelectionChange || mode !== "actuation") return;
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    setDragBox({
      x0: e.clientX - rect.left,
      y0: e.clientY - rect.top,
      x1: e.clientX - rect.left,
      y1: e.clientY - rect.top,
    });
  };

  const handlePointerMoveChassis = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragBox || !containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    setDragBox({
      ...dragBox,
      x1: e.clientX - rect.left,
      y1: e.clientY - rect.top,
    });
  };

  const handlePointerUpChassis = () => {
    setPainting(null);
    if (!dragBox || !containerRef.current || !onSelectionChange) {
      setDragBox(null);
      return;
    }
    const minX = Math.min(dragBox.x0, dragBox.x1);
    const maxX = Math.max(dragBox.x0, dragBox.x1);
    const minY = Math.min(dragBox.y0, dragBox.y1);
    const maxY = Math.max(dragBox.y0, dragBox.y1);
    if (maxX - minX > 8 || maxY - minY > 8) {
      const cRect = containerRef.current.getBoundingClientRect();
      const hits: number[] = [];
      containerRef.current.querySelectorAll<HTMLElement>("[data-key-pos]").forEach((el) => {
        const kr = el.getBoundingClientRect();
        if (
          kr.right - cRect.left >= minX &&
          kr.left - cRect.left <= maxX &&
          kr.bottom - cRect.top >= minY &&
          kr.top - cRect.top <= maxY
        ) {
          hits.push(Number(el.dataset.keyPos));
        }
      });
      if (hits.length > 0) onSelectionChange(hits);
    }
    setDragBox(null);
  };

  const handleKeyPointerDown = (e: React.PointerEvent, def: KeyDef) => {
    if (isLightingTab && mode !== "lighting_custom") {
      // Trigger live reactive pulse on click!
      pulsesRef.current.push({
        pos: def.pos,
        x: def.x + def.w * 0.5,
        y: def.y + def.h * 0.5,
        row: def.row,
        startedAt: animTime,
        hue: (pulsesRef.current.length * 67 + def.pos * 19) % 360,
      });
    }
    if (mode === "lighting_custom" && onPaintKey) {
      e.preventDefault();
      const erase = e.button === 2;
      setPainting(erase ? "erase" : "draw");
      onPaintKey(def.pos, erase);
      return;
    }
    if (!onSelectionChange) return;
    if (e.ctrlKey || e.metaKey || e.shiftKey) {
      const next = selectedSet.has(def.pos)
        ? selectedPositions.filter((p) => p !== def.pos)
        : [...selectedPositions, def.pos];
      onSelectionChange(next);
    } else if (mode === "keymap" || mode === "advanced") {
      onSelectionChange([def.pos]);
    } else {
      const next = selectedSet.has(def.pos)
        ? selectedPositions.filter((p) => p !== def.pos)
        : [...selectedPositions, def.pos];
      onSelectionChange(next);
    }
  };

  const handleKeyPointerEnter = (pos: number) => {
    if (mode === "lighting_custom" && painting && onPaintKey) {
      onPaintKey(pos, painting === "erase");
    }
  };

  const precision = Math.max(1, precisionDistance);

  return (
    <div
      className={`w-full rounded-2xl border relative ${compact ? "p-2.5 sm:p-3" : "p-3 sm:p-4"}`}
      style={{
        background: isLightingTab
          ? "linear-gradient(180deg, #111520 0%, #090c12 100%)"
          : "var(--kb-chassis)",
        borderColor: isLightingTab ? "#242c3f" : "var(--kb-chassis-border)",
        boxShadow: "var(--shadow-card)",
      }}
      onContextMenu={(e) => e.preventDefault()}
      onPointerUp={handlePointerUpChassis}
      onPointerLeave={handlePointerUpChassis}
    >
      <div
        className={`flex flex-col gap-2 mx-auto ${
          compact ? "max-w-[780px]" : "max-w-[880px]"
        }`}
      >
        {/* Top Horizontal RGB Ambient Lightbox Bar (actual HERO 68 HE top-bezel lightbox — shown on Lighting tabs) */}
        {isLightingTab && (
          <div
            className="relative h-2.5 w-full rounded-full overflow-hidden border border-white/15"
            style={{
              background: sideGrad.isOff ? "#151a26" : sideGrad.background,
              boxShadow: sideGrad.isOff ? "inset 0 1px 3px rgba(0,0,0,0.6)" : sideGrad.glow,
            }}
            title="Верхний RGB-лайтбокс корпуса (Side Light)"
          >
            {!sideGrad.isOff && (
              <div className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/35 to-transparent" />
            )}
          </div>
        )}

        {/* Keycap Matrix */}
        <div
          ref={containerRef}
          className="relative w-full select-none rounded-xl p-1"
          style={{
            aspectRatio: `${widthU} / ${heightU}`,
            background: isLightingTab ? "#07090e" : "transparent",
          }}
          onPointerDown={handlePointerDownChassis}
          onPointerMove={handlePointerMoveChassis}
        >
          {layout.map((def) => {
            const ks = keyStateMap.get(def.pos);
            const isSelected = selectedSet.has(def.pos);
            const travel = travelMap?.get(def.pos);
            const travelMm = travel
              ? Math.min(maxTravelMm, (travel.distance * precision) / 1000)
              : 0;
            const travelPct = travel ? Math.min(100, (travelMm / maxTravelMm) * 100) : 0;
            const adv = advBadgeMap.get(def.pos);
            const led = liveColors?.get(def.pos) ?? null;
            const ledPeak = led ? Math.max(led.r, led.g, led.b) : 0;
            const hasLed = led !== null && ledPeak > 3;

            const activeBinding = ks?.layer_bindings[activeLayer];
            const defCode =
              activeLayer === 0
                ? def.default_win
                : activeLayer === 1
                ? def.default_fn1
                : def.default_fn2;
            const isModified =
              mode === "keymap" &&
              activeBinding &&
              (activeBinding.kind === "macro" || activeBinding.code !== defCode);

            const showFullColor = hasLed && isLightingTab;
            const glowStrength = Math.min(1, ledPeak / 255);

            // True-color LED rendering WITHOUT double-dimming or slate-blue washout:
            // `led` already contains exact perceptual brightness & chromaticity from lightingEngine.ts.
            // Center renders at 100% pure `led` RGB; edge uses subtle 0.88 keycap bevel shading.
            // Dark floor lifts only faint fade tails (ledPeak < 85) so bright Yellow/White have zero grey/blue shift.
            const floor = led ? Math.max(0, 1 - ledPeak / 85) : 1;
            const centerR = led ? Math.min(255, Math.round(led.r + 20 * floor)) : 20;
            const centerG = led ? Math.min(255, Math.round(led.g + 23 * floor)) : 23;
            const centerB = led ? Math.min(255, Math.round(led.b + 30 * floor)) : 30;
            const edgeScale = mode === "lighting_custom" ? 0.92 : 0.88;
            const edgeR = led ? Math.min(255, Math.round(led.r * edgeScale + 16 * floor)) : 16;
            const edgeG = led ? Math.min(255, Math.round(led.g * edgeScale + 19 * floor)) : 19;
            const edgeB = led ? Math.min(255, Math.round(led.b * edgeScale + 26 * floor)) : 26;

            const ledSurface = showFullColor
              ? `radial-gradient(circle at 50% 34%, rgb(${centerR},${centerG},${centerB}) 0%, rgb(${edgeR},${edgeG},${edgeB}) 100%)`
              : isLightingTab
              ? "linear-gradient(180deg, #1b1f2a 0%, #13161e 100%)"
              : "var(--keycap-bg)";

            // High-contrast backlit legend text computed from actual rendered keycap luminance
            const renderedLum = showFullColor
              ? (0.299 * centerR + 0.587 * centerG + 0.114 * centerB) / 255
              : 0;
            const legendColor = showFullColor
              ? renderedLum > 0.52
                ? "#0b0e14"
                : "#ffffff"
              : isLightingTab
              ? "#64748b"
              : undefined;

            return (
              <button
                key={def.pos}
                type="button"
                data-key-pos={def.pos}
                onPointerDown={(e) => handleKeyPointerDown(e, def)}
                onPointerEnter={() => handleKeyPointerEnter(def.pos)}
                className="group absolute p-[2.5px] focus:outline-none cursor-pointer"
                style={{
                  left: `${(def.x / widthU) * 100}%`,
                  top: `${(def.y / heightU) * 100}%`,
                  width: `${(def.w / widthU) * 100}%`,
                  height: `${(def.h / heightU) * 100}%`,
                }}
              >
                <div
                  className={`relative w-full h-full rounded-[6px] border flex flex-col items-center justify-center overflow-hidden ${
                    isSelected
                      ? "ring-2 ring-[var(--accent)] border-[var(--accent)] z-10"
                      : "hover:border-[var(--accent)]/70"
                  }`}
                  style={{
                    background: ledSurface,
                    borderColor: isSelected
                      ? "var(--accent)"
                      : isModified
                      ? "var(--warning)"
                      : showFullColor
                      ? `rgb(${led.r},${led.g},${led.b})`
                      : isLightingTab
                      ? "#252c3d"
                      : "var(--keycap-border)",
                    boxShadow: showFullColor
                      ? `0 0 ${Math.round(6 + glowStrength * 10)}px rgba(${led.r},${led.g},${led.b},${(0.45 + glowStrength * 0.45).toFixed(2)}), inset 0 0 8px rgba(${led.r},${led.g},${led.b},${(0.25 + glowStrength * 0.35).toFixed(2)})`
                      : "inset 0 -2px 0 rgba(0,0,0,0.24)",
                  }}
                >
                  {/* Live travel fill meter — zero CSS transition for instant physical feedback */}
                  {mode === "actuation" && travelPct > 0.5 && (
                    <div
                      className="absolute bottom-0 left-0 right-0"
                      style={{
                        height: `${travelPct}%`,
                        background: travel?.pressed
                          ? "linear-gradient(180deg, rgba(16,185,129,0.92), rgba(56,189,248,0.72))"
                          : "linear-gradient(180deg, rgba(56,189,248,0.62), rgba(99,102,241,0.45))",
                      }}
                    />
                  )}

                  {/* Pure RGB LED diode emitter bar */}
                  {showFullColor && mode !== "lighting_custom" && (
                    <span
                      className="absolute bottom-0 left-1 right-1 h-[3px] rounded-t-full"
                      style={{
                        backgroundColor: `rgb(${led.r},${led.g},${led.b})`,
                        boxShadow: `0 0 8px rgb(${led.r},${led.g},${led.b})`,
                      }}
                    />
                  )}

                  {/* Primary label */}
                  <span
                    className={`relative z-10 text-[10px] font-semibold leading-none truncate max-w-full px-0.5 ${
                      !legendColor ? "text-[var(--keycap-text)]" : ""
                    }`}
                    style={
                      legendColor
                        ? {
                            color: legendColor,
                            textShadow:
                              showFullColor && legendColor === "#ffffff"
                                ? `0 0 6px rgba(${led.r},${led.g},${led.b},0.9), 0 1px 2px rgba(0,0,0,0.85)`
                                : undefined,
                          }
                        : undefined
                    }
                  >
                    {mode === "keymap" ? bindingLabel(activeBinding, def.label) : def.label}
                  </span>

                  {/* Actuation sub-label */}
                  {mode === "actuation" && ks && (
                    <span className="relative z-10 text-[8px] font-mono leading-none mt-0.5 text-[var(--text-secondary)]">
                      {travel && travelMm > 0.04
                        ? `${travelMm.toFixed(2)}`
                        : `${unitsToMm(ks.distance, precision).toFixed(2)}`}
                    </span>
                  )}

                  {/* Rapid Trigger dot */}
                  {mode === "actuation" && ks?.rt_enabled && (
                    <span
                      className="absolute top-[2.5px] right-[2.5px] w-1.5 h-1.5 rounded-full bg-emerald-400 shadow-[0_0_5px_#34d399]"
                      title="Rapid Trigger включён"
                    />
                  )}

                  {/* Advanced badge */}
                  {mode === "advanced" && adv && (
                    <span
                      className="relative z-10 mt-0.5 px-1 py-[1px] rounded text-[7px] font-bold text-white leading-none"
                      style={{ backgroundColor: adv.bg }}
                    >
                      {adv.label}
                    </span>
                  )}

                  {/* Modified binding dot */}
                  {isModified && (
                    <span className="absolute top-[2.5px] right-[2.5px] w-1.5 h-1.5 rounded-full bg-amber-400" />
                  )}
                </div>
              </button>
            );
          })}

          {dragBox && (
            <div
              className="pointer-events-none absolute border border-[var(--accent)] bg-[var(--accent)]/15 rounded"
              style={{
                left: Math.min(dragBox.x0, dragBox.x1),
                top: Math.min(dragBox.y0, dragBox.y1),
                width: Math.abs(dragBox.x1 - dragBox.x0),
                height: Math.abs(dragBox.y1 - dragBox.y0),
              }}
            />
          )}
        </div>
      </div>

      {/* Subtle footer line (only for custom painting and actuation legend) */}
      {(mode === "lighting_custom" || mode === "actuation") && (
        <div
          className={`mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] px-2 ${
            isLightingTab ? "text-slate-400" : "text-[var(--text-muted)]"
          }`}
        >
          {mode === "lighting_custom" && "ЛКМ — покрасить · ПКМ — стереть"}
          {mode === "actuation" && (
            <span className="inline-flex items-center gap-1.5 text-[var(--text-secondary)]">
              <span className="w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_5px_#34d399]" />
              Rapid Trigger
            </span>
          )}
        </div>
      )}
    </div>
  );
};
