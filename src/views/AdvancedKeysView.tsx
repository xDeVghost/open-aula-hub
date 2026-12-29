import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeftRight,
  Layers,
  ListOrdered,
  MousePointerClick,
  Repeat,
  CornerUpRight,
  Trash2,
  Play,
  Square,
  RotateCcw,
  Plus,
  Check,
  Zap,
} from "lucide-react";
import {
  AdvancedKeyConfig,
  DksAction,
  KeyDef,
  KeycodeInfo,
  KeyboardState,
  MptPoint,
  SocdMode,
} from "../types";
import { SOCD_OPTIONS, mmToUnits, unitsToMm } from "../constants";

interface AdvancedKeysViewProps {
  state: KeyboardState;
  layout: KeyDef[];
  keycodes: KeycodeInfo[];
  selectedPositions: number[];
  onSelectionChange?: (positions: number[]) => void;
  onSaveAdvKey: (cfg: AdvancedKeyConfig) => void;
  onDeleteAdvKey: (positions: number[]) => void;
  initialEditor?: EditorKind;
}

export type EditorKind = "socd" | "dks" | "mpt" | "mt" | "tgl" | "end";

/**
 * Decodes AULA DKS `sets` ([u8; 4], UI encoding matching `dks_sets_ui_to_wire` in Rust)
 * into per-stage active booleans `[↓1, ↓2, ↑1, ↑2]`.
 * - `sets[0] === 12`: hold across ↓1, ↓2, ↑1
 * - `sets[0] === 8`: hold across ↓1, ↓2
 * - `sets[1] === 8`: hold across ↓2, ↑1
 * - `1` or `4`: active at that stage
 */
export function dksSetsToStageFlags(
  sets: [number, number, number, number]
): [boolean, boolean, boolean, boolean] {
  if (sets[0] === 12) return [true, true, true, sets[3] !== 0];
  if (sets[0] === 8) return [true, true, sets[2] !== 0, sets[3] !== 0];
  if (sets[1] === 8) return [sets[0] !== 0, true, true, sets[3] !== 0];
  return [sets[0] !== 0, sets[1] !== 0, sets[2] !== 0, sets[3] !== 0];
}

/**
 * Encodes per-stage active booleans `[↓1, ↓2, ↑1, ↑2]` into valid AULA DKS UI `sets`
 * that round-trip cleanly through `dks_sets_ui_to_wire` / `dks_sets_wire_to_ui`.
 */
export function stageFlagsToDksSets(
  flags: [boolean, boolean, boolean, boolean]
): [number, number, number, number] {
  const [f0, f1, f2, f3] = flags;
  const s3 = f3 ? 1 : 0;
  if (f0 && f1 && f2) return [12, 0, 0, s3];
  if (f0 && f1 && !f2) return [8, 0, 0, s3];
  if (!f0 && f1 && f2) return [0, 8, 0, s3];
  return [f0 ? 1 : 0, f1 ? 1 : 0, f2 ? 1 : 0, s3];
}

export interface DksTransitionState {
  stage: number; // -1=rest, 0=↓1, 1=↓2, 2=↑1, 3=↑2
  reachedShallow: boolean;
  reachedDeep: boolean;
  triggeredStages?: number[];
}

/**
 * Pure DKS press/release stage transition:
 * - Pulling back up before ever crossing `shallowMm` MUST NOT trigger ↑1 or ↑2.
 * - Reaching shallow (but not deep) and releasing transitions ↓1 -> ↑2 without falsely hitting ↑1.
 * - Full press & release transitions -1 -> ↓1 (0) -> ↓2 (1) -> ↑1 (2) -> ↑2 (3) -> -1.
 * - Fast slider drags (e.g. 1.1 -> 0.00 or 0.00 -> 3.4) emit every crossed stage in `triggeredStages`.
 */
export function computeNextDksState(
  prevMm: number,
  nextMm: number,
  shallowMm: number,
  deepMm: number,
  prev: DksTransitionState
): DksTransitionState {
  const goingDown = nextMm >= prevMm;

  if (goingDown) {
    if (nextMm <= 0.05) {
      return { stage: -1, reachedShallow: false, reachedDeep: false, triggeredStages: [] };
    }
    const triggered: number[] = [];
    let reachedShallow = prev.reachedShallow;
    let reachedDeep = prev.reachedDeep;
    let stage = prev.stage;

    if (nextMm >= shallowMm) {
      if (!reachedShallow || stage < 0) {
        triggered.push(0);
      }
      reachedShallow = true;
      if (stage < 0) stage = 0;
    }
    if (nextMm >= deepMm) {
      if (!reachedDeep || stage < 1) {
        triggered.push(1);
      }
      reachedShallow = true;
      reachedDeep = true;
      stage = 1;
    }
    return { stage, reachedShallow, reachedDeep, triggeredStages: triggered };
  }

  // Going up (release)
  if (!prev.reachedShallow) {
    return { stage: -1, reachedShallow: false, reachedDeep: false, triggeredStages: [] };
  }

  const triggered: number[] = [];
  let stage = prev.stage;
  if (prev.reachedDeep && stage < 2 && nextMm <= deepMm) {
    triggered.push(2);
    stage = 2;
  }
  if (prev.reachedShallow && stage < 3 && nextMm <= shallowMm) {
    triggered.push(3);
    stage = 3;
  }

  if (nextMm <= 0.05) {
    return { stage: -1, reachedShallow: false, reachedDeep: false, triggeredStages: triggered };
  }

  return {
    stage,
    reachedShallow: true,
    reachedDeep: prev.reachedDeep,
    triggeredStages: triggered,
  };
}

/**
 * Updates one MPT point depth while strictly preserving ascending order and a minimum gap
 * (`minGapMm`, default 0.2 мм) so points never collide or cross each other.
 */
export function updateOrderedMptDepths(
  depthsMm: number[],
  index: number,
  nextMm: number,
  minGapMm = 0.2,
  minMm = 0.1,
  maxMm = 3.4
): number[] {
  const n = depthsMm.length;
  if (index < 0 || index >= n) return [...depthsMm];
  const out = [...depthsMm];
  const lo = minMm + index * minGapMm;
  const hi = maxMm - (n - 1 - index) * minGapMm;
  const clamped = Number(Math.max(lo, Math.min(hi, nextMm)).toFixed(1));
  out[index] = clamped;
  // Push subsequent points deeper if needed
  for (let i = index + 1; i < n; i++) {
    if (out[i] < out[i - 1] + minGapMm) {
      out[i] = Number(Math.min(maxMm - (n - 1 - i) * minGapMm, out[i - 1] + minGapMm).toFixed(1));
    }
  }
  // Push preceding points shallower if needed
  for (let i = index - 1; i >= 0; i--) {
    if (out[i] > out[i + 1] - minGapMm) {
      out[i] = Number(Math.max(minMm + i * minGapMm, out[i + 1] - minGapMm).toFixed(1));
    }
  }
  return out;
}

/**
 * Computes non-overlapping vertical percentages (8%..92%) for switch depth markers
 * so close thresholds (e.g., 1.0 мм & 1.2 мм) never collide visually.
 */
export function computeSpacedLabelTops(depthsMm: number[], maxMm = 3.4, minGapPct = 15): number[] {
  const indexed = depthsMm.map((mm, idx) => ({
    idx,
    top: Math.max(8, Math.min(92, (Math.max(0, Math.min(maxMm, mm)) / maxMm) * 100)),
  }));
  indexed.sort((a, b) => a.top - b.top);
  for (let i = 1; i < indexed.length; i++) {
    if (indexed[i].top - indexed[i - 1].top < minGapPct) {
      indexed[i].top = Math.min(92, indexed[i - 1].top + minGapPct);
    }
  }
  for (let i = indexed.length - 2; i >= 0; i--) {
    if (indexed[i + 1].top - indexed[i].top < minGapPct) {
      indexed[i].top = Math.max(8, indexed[i + 1].top - minGapPct);
    }
  }
  const out = new Array<number>(depthsMm.length);
  indexed.forEach((item) => {
    out[item.idx] = item.top;
  });
  return out;
}

function matchesPhysicalKey(ev: KeyboardEvent, lbl: string): boolean {
  const u = lbl.toUpperCase();
  if (u.length === 1 && u >= "A" && u <= "Z" && ev.code === `Key${u}`) return true;
  if (u.length === 1 && u >= "0" && u <= "9" && ev.code === `Digit${u}`) return true;
  if (u === "SPACE" && ev.code === "Space") return true;
  if (u === "ESC" && ev.code === "Escape") return true;
  if (u === "TAB" && ev.code === "Tab") return true;
  if (u === "CAPS" && ev.code === "CapsLock") return true;
  if (u === "LSHIFT" && ev.code === "ShiftLeft") return true;
  if (u === "RSHIFT" && ev.code === "ShiftRight") return true;
  if (u === "LCTRL" && ev.code === "ControlLeft") return true;
  if (u === "LALT" && ev.code === "AltLeft") return true;
  if (u === "←" && ev.code === "ArrowLeft") return true;
  if (u === "→" && ev.code === "ArrowRight") return true;
  if (u === "↑" && ev.code === "ArrowUp") return true;
  if (u === "↓" && ev.code === "ArrowDown") return true;
  return false;
}

interface FeatureMeta {
  id: EditorKind;
  short: string;
  name: string;
  subtitle: string;
  explain: string;
  color: string;
  icon: React.ReactNode;
}

const FEATURES: FeatureMeta[] = [
  {
    id: "socd",
    short: "SOCD",
    name: "Стрейф (Snap Tap)",
    subtitle: "Мгновенная смена направления",
    explain:
      "Разрешает конфликт двух противоположных клавиш (например A и D): персонаж не замирает при одновременном нажатии, а сразу меняет направление",
    color: "#ec4899",
    icon: <ArrowLeftRight className="w-4 h-4" />,
  },
  {
    id: "dks",
    short: "DKS",
    name: "4 действия по ходу",
    subtitle: "Нажатие + отпускание",
    explain:
      "Одна клавиша срабатывает в 4 точках: при лёгком нажатии, при нажатии до упора, при начале отпускания и при полном отпускании (например: шаг → бег)",
    color: "#8b5cf6",
    icon: <Layers className="w-4 h-4" />,
  },
  {
    id: "mpt",
    short: "MPT",
    name: "3 точки глубины",
    subtitle: "Последовательность на 1 клавише",
    explain:
      "При одном нажатии отправляет до 3 разных клавиш по очереди на заданной глубине (например: лёгкое нажатие — прицел, глубже — выстрел)",
    color: "#f59e0b",
    icon: <ListOrdered className="w-4 h-4" />,
  },
  {
    id: "mt",
    short: "MT",
    name: "Тап / Удержание",
    subtitle: "Две роли по времени",
    explain:
      "Короткое нажатие (быстрее порога) отправляет одну клавишу, а удержание дольше порога — другую",
    color: "#10b981",
    icon: <MousePointerClick className="w-4 h-4" />,
  },
  {
    id: "tgl",
    short: "TGL",
    name: "Фиксация (Toggle)",
    subtitle: "Удержание одним кликом",
    explain:
      "Первое нажатие «залипает» клавишу и держит её нажатой за вас, повторное нажатие отпускает. Удобно для авто-бега, приседа или прицела",
    color: "#06b6d4",
    icon: <Repeat className="w-4 h-4" />,
  },
  {
    id: "end",
    short: "END",
    name: "При отпускании",
    subtitle: "Сигнал на подъёме клавиши",
    explain:
      "Отправляет заданную клавишу в момент, когда вы отпускаете физическую клавишу — полезно для отмены анимаций или быстрой смены оружия",
    color: "#f97316",
    icon: <CornerUpRight className="w-4 h-4" />,
  },
];

// =============================================================================
// Interactive Live Playgrounds — synced 1:1 with user's actual selected config
// =============================================================================

interface PlaygroundProps {
  kind: EditorKind;
  socdKey1Label: string;
  socdKey2Label: string;
  socdMode: SocdMode;
  hardwareSocdActive: boolean;
  targetKeyLabel: string;
  tapLabel: string;
  holdLabel: string;
  delayMs: number;
  mptItems: Array<{ label: string; mm: number }>;
  dksShallowMm: number;
  dksDeepMm: number;
  dksItems: Array<{ label: string; sets: [number, number, number, number] }>;
}

const LivePlayground: React.FC<PlaygroundProps> = ({
  kind,
  socdKey1Label,
  socdKey2Label,
  socdMode,
  hardwareSocdActive,
  targetKeyLabel,
  tapLabel,
  holdLabel,
  delayMs,
  mptItems,
  dksShallowMm,
  dksDeepMm,
  dksItems,
}) => {
  const [autoPlaying, setAutoPlaying] = useState(false);
  const autoTimersRef = useRef<number[]>([]);
  const rafRef = useRef<number>(0);
  const manualHoldRef = useRef<"none" | "mt" | "tgl" | "end">("none");
  const mptSeqRef = useRef<number>(1);
  const dksSeqRef = useRef<number>(1);

  // SOCD state
  const [hold1, setHold1] = useState(false);
  const [hold2, setHold2] = useState(false);
  const [lastPressed, setLastPressed] = useState<1 | 2 | null>(null);
  const [socdStepNote, setSocdStepNote] = useState<string>("");
  const [hwSocdIntercepted, setHwSocdIntercepted] = useState(false);
  const lastKeyUpRef = useRef<{ k1: number; k2: number }>({ k1: 0, k2: 0 });
  const hwInterceptTimerRef = useRef<number | null>(null);
  const [normalX, setNormalX] = useState(50);
  const [socdX, setSocdX] = useState(50);

  // DKS & MPT depth state
  const [depthMm, setDepthMm] = useState(0);
  const [depthDir, setDepthDir] = useState<"down" | "up">("down");
  const prevDepthRef = useRef(0);
  const [mptFired, setMptFired] = useState<Array<{ id: number; idx: number; label: string; mm: number }>>([]);
  const [dksStage, setDksStage] = useState<number>(-1); // 0=↓1, 1=↓2, 2=↑1, 3=↑2
  const dksStateRef = useRef<DksTransitionState>({ stage: -1, reachedShallow: false, reachedDeep: false });
  const [dksHistory, setDksHistory] = useState<Array<{ id: number; stage: number; stageLabel: string; outputs: string[] }>>([]);
  const dksItemsRef = useRef(dksItems);
  dksItemsRef.current = dksItems;

  // MT state
  const [mtDown, setMtDown] = useState(false);
  const [mtElapsed, setMtElapsed] = useState(0);
  const [mtResult, setMtResult] = useState<"idle" | "tap" | "hold">("idle");
  const mtStartRef = useRef(0);
  const mtIntRef = useRef<number | null>(null);

  // TGL state (supports real delayMs: quick click < delayMs toggles latch; hold >= delayMs acts as normal hold!)
  const [tglDown, setTglDown] = useState(false);
  const [tglElapsed, setTglElapsed] = useState(0);
  const [tglLatched, setTglLatched] = useState(false);
  const [tglLastAction, setTglLastAction] = useState<"idle" | "latched" | "unlatched" | "normal_hold">("idle");
  const [tglClicks, setTglClicks] = useState(0);
  const tglStartRef = useRef(0);
  const tglIntRef = useRef<number | null>(null);

  // END state
  const [endDown, setEndDown] = useState(false);
  const [endFlashCount, setEndFlashCount] = useState(0);
  const [endJustFired, setEndJustFired] = useState(false);

  const stopAuto = (releaseAutoVirtualKeys = true) => {
    autoTimersRef.current.forEach((id) => window.clearTimeout(id));
    autoTimersRef.current = [];
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
    if (releaseAutoVirtualKeys && manualHoldRef.current === "none") {
      setHold1(false);
      setHold2(false);
      setMtDown(false);
      setTglDown(false);
      setEndDown(false);
    }
    setAutoPlaying(false);
  };

  const resetAll = () => {
    manualHoldRef.current = "none";
    stopAuto(false);
    setHold1(false);
    setHold2(false);
    setLastPressed(null);
    setSocdStepNote("");
    setHwSocdIntercepted(false);
    if (hwInterceptTimerRef.current) {
      window.clearTimeout(hwInterceptTimerRef.current);
      hwInterceptTimerRef.current = null;
    }
    setNormalX(50);
    setSocdX(50);
    setDepthMm(0);
    setDepthDir("down");
    prevDepthRef.current = 0;
    setMptFired([]);
    setDksStage(-1);
    dksStateRef.current = { stage: -1, reachedShallow: false, reachedDeep: false };
    setDksHistory([]);
    setMtDown(false);
    setMtElapsed(0);
    setMtResult("idle");
    if (mtIntRef.current) {
      window.clearInterval(mtIntRef.current);
      mtIntRef.current = null;
    }
    setTglDown(false);
    setTglElapsed(0);
    setTglLatched(false);
    setTglLastAction("idle");
    setTglClicks(0);
    if (tglIntRef.current) {
      window.clearInterval(tglIntRef.current);
      tglIntRef.current = null;
    }
    setEndDown(false);
    setEndJustFired(false);
  };

  // Reset cleanly when switching function tab
  useEffect(() => {
    resetAll();
    return () => {
      manualHoldRef.current = "none";
      stopAuto(false);
      if (mtIntRef.current) window.clearInterval(mtIntRef.current);
      if (tglIntRef.current) window.clearInterval(tglIntRef.current);
      if (hwInterceptTimerRef.current) window.clearTimeout(hwInterceptTimerRef.current);
    };
  }, [kind]);

  // Real keyboard support for SOCD, MT, TGL, END when not typing in an input/select
  useEffect(() => {
    const isFormTarget = (t: EventTarget | null) =>
      t instanceof HTMLInputElement || t instanceof HTMLSelectElement || t instanceof HTMLTextAreaElement;

    if (kind === "socd") {
      const triggerHwIntercept = () => {
        setHwSocdIntercepted(true);
        if (hwInterceptTimerRef.current) window.clearTimeout(hwInterceptTimerRef.current);
        hwInterceptTimerRef.current = window.setTimeout(() => {
          setHwSocdIntercepted(false);
          hwInterceptTimerRef.current = null;
        }, 1800);
      };
      const onDown = (e: KeyboardEvent) => {
        if (isFormTarget(e.target) || e.repeat) return;
        const now = performance.now();
        if (matchesPhysicalKey(e, socdKey1Label)) {
          stopAuto(false);
          if (hardwareSocdActive && lastKeyUpRef.current.k2 > 0 && now - lastKeyUpRef.current.k2 < 40) {
            triggerHwIntercept();
          }
          setHold1(true);
          setLastPressed(1);
          setSocdStepNote("");
        }
        if (matchesPhysicalKey(e, socdKey2Label)) {
          stopAuto(false);
          if (hardwareSocdActive && lastKeyUpRef.current.k1 > 0 && now - lastKeyUpRef.current.k1 < 40) {
            triggerHwIntercept();
          }
          setHold2(true);
          setLastPressed(2);
          setSocdStepNote("");
        }
      };
      const onUp = (e: KeyboardEvent) => {
        const now = performance.now();
        if (matchesPhysicalKey(e, socdKey1Label)) {
          lastKeyUpRef.current.k1 = now;
          setHold1(false);
        }
        if (matchesPhysicalKey(e, socdKey2Label)) {
          lastKeyUpRef.current.k2 = now;
          setHold2(false);
        }
      };
      window.addEventListener("keydown", onDown);
      window.addEventListener("keyup", onUp);
      return () => {
        window.removeEventListener("keydown", onDown);
        window.removeEventListener("keyup", onUp);
      };
    }

    if (kind === "mt") {
      const onDown = (e: KeyboardEvent) => {
        if (isFormTarget(e.target) || e.repeat) return;
        if (matchesPhysicalKey(e, targetKeyLabel)) {
          if (e.code === "Space" || e.code.startsWith("Arrow") || e.code === "Tab") e.preventDefault();
          startMtManual();
        }
      };
      const onUp = (e: KeyboardEvent) => {
        if (manualHoldRef.current === "mt" && matchesPhysicalKey(e, targetKeyLabel)) {
          finishMtManual();
        }
      };
      window.addEventListener("keydown", onDown);
      window.addEventListener("keyup", onUp);
      return () => {
        window.removeEventListener("keydown", onDown);
        window.removeEventListener("keyup", onUp);
      };
    }

    if (kind === "tgl") {
      const onDown = (e: KeyboardEvent) => {
        if (isFormTarget(e.target) || e.repeat) return;
        if (matchesPhysicalKey(e, targetKeyLabel)) {
          if (e.code === "Space" || e.code.startsWith("Arrow") || e.code === "Tab") e.preventDefault();
          startTglManual();
        }
      };
      const onUp = (e: KeyboardEvent) => {
        if (manualHoldRef.current === "tgl" && matchesPhysicalKey(e, targetKeyLabel)) {
          finishTglManual();
        }
      };
      window.addEventListener("keydown", onDown);
      window.addEventListener("keyup", onUp);
      return () => {
        window.removeEventListener("keydown", onDown);
        window.removeEventListener("keyup", onUp);
      };
    }

    if (kind === "end") {
      const onDown = (e: KeyboardEvent) => {
        if (isFormTarget(e.target) || e.repeat) return;
        if (matchesPhysicalKey(e, targetKeyLabel)) {
          if (e.code === "Space" || e.code.startsWith("Arrow") || e.code === "Tab") e.preventDefault();
          startEndManual();
        }
      };
      const onUp = (e: KeyboardEvent) => {
        if (manualHoldRef.current === "end" && matchesPhysicalKey(e, targetKeyLabel)) {
          finishEndManual();
        }
      };
      window.addEventListener("keydown", onDown);
      window.addEventListener("keyup", onUp);
      return () => {
        window.removeEventListener("keydown", onDown);
        window.removeEventListener("keyup", onUp);
      };
    }
  }, [kind, socdKey1Label, socdKey2Label, targetKeyLabel, delayMs, hardwareSocdActive]);

  // Smooth rAF runner for SOCD comparison bars
  const normalDir = hold1 && !hold2 ? -1 : hold2 && !hold1 ? 1 : 0;
  const socdDir = (() => {
    if (hold1 && !hold2) return -1;
    if (hold2 && !hold1) return 1;
    if (hold1 && hold2) {
      if (socdMode === "last_input") return lastPressed === 2 ? 1 : -1;
      if (socdMode === "key1_priority") return -1;
      if (socdMode === "key2_priority") return 1;
      return 0;
    }
    return 0;
  })();

  useEffect(() => {
    if (kind !== "socd") return;
    let id = 0;
    let last = performance.now();
    const step = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (normalDir !== 0) {
        setNormalX((x) => Math.max(8, Math.min(92, x + normalDir * 58 * dt)));
      }
      if (socdDir !== 0) {
        setSocdX((x) => Math.max(8, Math.min(92, x + socdDir * 58 * dt)));
      }
      id = requestAnimationFrame(step);
    };
    id = requestAnimationFrame(step);
    return () => cancelAnimationFrame(id);
  }, [kind, normalDir, socdDir]);

  // Depth update handler (tracks real direction & triggers MPT / DKS stages)
  const applyDepth = (nextRaw: number) => {
    const next = Math.max(0, Math.min(3.4, Number(nextRaw.toFixed(2))));
    const prev = prevDepthRef.current;
    const goingDown = next >= prev;
    if (Math.abs(next - prev) > 0.005) {
      setDepthDir(goingDown ? "down" : "up");
    }

    if (kind === "mpt") {
      if (goingDown) {
        const newlyFired: Array<{ id: number; idx: number; label: string; mm: number }> = [];
        mptItems.forEach((pt, idx) => {
          if (prev < pt.mm && next >= pt.mm) {
            mptSeqRef.current += 1;
            newlyFired.push({ id: mptSeqRef.current, idx, label: pt.label, mm: pt.mm });
          }
        });
        if (newlyFired.length > 0) {
          setMptFired((old) => [...old, ...newlyFired].slice(-6));
        }
      } else if (next <= 0.05) {
        setMptFired([]);
      } else {
        // Release points that are now deeper than current plunger position so re-pressing feels crisp
        setMptFired((old) => old.filter((item) => item.mm <= next + 0.01));
      }
    }

    if (kind === "dks") {
      const prevSt = dksStateRef.current;
      // Starting a brand-new press cycle clears previous cycle history
      if (prev <= 0.05 && next > 0.05) {
        setDksHistory([]);
      }
      const nextSt = computeNextDksState(prev, next, dksShallowMm, dksDeepMm, prevSt);
      dksStateRef.current = nextSt;
      setDksStage(nextSt.stage);
      const fired = nextSt.triggeredStages ?? [];
      if (fired.length > 0) {
        const stageLabels = ["↓1", "↓2", "↑1", "↑2"];
        const newEntries = fired.map((stIdx) => {
          const outputs = dksItemsRef.current
            .filter((item) => dksSetsToStageFlags(item.sets)[stIdx])
            .map((item) => item.label);
          dksSeqRef.current += 1;
          return {
            id: dksSeqRef.current,
            stage: stIdx,
            stageLabel: stageLabels[stIdx],
            outputs,
          };
        });
        setDksHistory((old) => [...old, ...newEntries].slice(-6));
      }
    }

    prevDepthRef.current = next;
    setDepthMm(next);
  };

  const finishTglManual = () => {
    if (manualHoldRef.current !== "tgl") return;
    manualHoldRef.current = "none";
    const dt = performance.now() - tglStartRef.current;
    setTglDown(false);
    setTglElapsed(dt);
    if (tglIntRef.current) {
      window.clearInterval(tglIntRef.current);
      tglIntRef.current = null;
    }
    if (dt < delayMs) {
      setTglLatched((prev) => {
        const next = !prev;
        setTglLastAction(next ? "latched" : "unlatched");
        return next;
      });
      setTglClicks((c) => c + 1);
    } else {
      // Held >= delayMs => normal temporary hold, releases on lift
      setTglLatched(false);
      setTglLastAction("normal_hold");
      setTglClicks((c) => c + 1);
    }
  };

  const startTglManual = () => {
    stopAuto(false);
    manualHoldRef.current = "tgl";
    setTglDown(true);
    setTglElapsed(0);
    tglStartRef.current = performance.now();
    if (tglIntRef.current) window.clearInterval(tglIntRef.current);
    tglIntRef.current = window.setInterval(() => {
      if (manualHoldRef.current !== "tgl") return;
      const dt = performance.now() - tglStartRef.current;
      setTglElapsed(dt);
      if (dt >= delayMs) setTglLastAction("normal_hold");
    }, 16);
  };

  const finishMtManual = () => {
    if (manualHoldRef.current !== "mt") return;
    manualHoldRef.current = "none";
    const dt = performance.now() - mtStartRef.current;
    setMtDown(false);
    setMtElapsed(dt);
    if (mtIntRef.current) {
      window.clearInterval(mtIntRef.current);
      mtIntRef.current = null;
    }
    setMtResult(dt < delayMs ? "tap" : "hold");
  };

  const startMtManual = () => {
    stopAuto(false);
    manualHoldRef.current = "mt";
    setMtDown(true);
    setMtResult("idle");
    setMtElapsed(0);
    mtStartRef.current = performance.now();
    if (mtIntRef.current) window.clearInterval(mtIntRef.current);
    mtIntRef.current = window.setInterval(() => {
      if (manualHoldRef.current !== "mt") return;
      const dt = performance.now() - mtStartRef.current;
      setMtElapsed(dt);
      if (dt >= delayMs) setMtResult("hold");
    }, 16);
  };

  const finishEndManual = () => {
    if (manualHoldRef.current !== "end") return;
    manualHoldRef.current = "none";
    setEndDown(false);
    setEndFlashCount((c) => c + 1);
    setEndJustFired(true);
    const tid = window.setTimeout(() => setEndJustFired(false), 1100);
    autoTimersRef.current.push(tid);
  };

  const startEndManual = () => {
    stopAuto(false);
    manualHoldRef.current = "end";
    setEndDown(true);
    setEndJustFired(false);
  };

  // Safe window pointerup ONLY when user manually initiated a pointer hold (NEVER during auto-demo!)
  useEffect(() => {
    if (!mtDown || manualHoldRef.current !== "mt") return;
    window.addEventListener("pointerup", finishMtManual);
    return () => window.removeEventListener("pointerup", finishMtManual);
  }, [mtDown, delayMs]);

  useEffect(() => {
    if (!tglDown || manualHoldRef.current !== "tgl") return;
    window.addEventListener("pointerup", finishTglManual);
    return () => window.removeEventListener("pointerup", finishTglManual);
  }, [tglDown, delayMs]);

  useEffect(() => {
    if (!endDown || manualHoldRef.current !== "end") return;
    window.addEventListener("pointerup", finishEndManual);
    return () => window.removeEventListener("pointerup", finishEndManual);
  }, [endDown]);

  // 1-Click Guided Auto-Demo for EVERY feature!
  const runAutoDemo = () => {
    if (autoPlaying) {
      stopAuto(true);
      return;
    }
    resetAll();
    setAutoPlaying(true);

    const schedule = (ms: number, fn: () => void) => {
      const id = window.setTimeout(fn, ms);
      autoTimersRef.current.push(id);
    };

    if (kind === "socd") {
      setSocdStepNote(`1/3: Зажали ${socdKey1Label} — оба двигаются влево`);
      setHold1(true);
      setLastPressed(1);
      schedule(1100, () => {
        setSocdStepNote(`2/3: Нажали ${socdKey2Label}, НЕ отпуская ${socdKey1Label}! Сравните результат:`);
        setHold2(true);
        setLastPressed(2);
      });
      schedule(2600, () => {
        setSocdStepNote(`3/3: Отпустили ${socdKey2Label} — возврат к ${socdKey1Label}`);
        setHold2(false);
      });
      schedule(3600, () => {
        setHold1(false);
        setSocdStepNote("Готово! Попробуйте сами кнопками или клавишами на клавиатуре.");
        setAutoPlaying(false);
      });
    } else if (kind === "dks" || kind === "mpt") {
      const start = performance.now();
      const durationMs = 2600;
      const animate = (now: number) => {
        const p = Math.min(1, (now - start) / durationMs);
        // Smooth press down (0 -> 0.55) then release up (0.55 -> 1.0)
        const d = p < 0.55 ? (p / 0.55) * 3.4 : (1 - (p - 0.55) / 0.45) * 3.4;
        applyDepth(d);
        if (p < 1) {
          rafRef.current = requestAnimationFrame(animate);
        } else {
          applyDepth(0);
          setAutoPlaying(false);
        }
      };
      rafRef.current = requestAnimationFrame(animate);
    } else if (kind === "mt") {
      // Demo 1: quick tap, then Demo 2: long hold
      const tapDur = Math.max(40, Math.min(110, Math.round(delayMs * 0.45)));
      const holdDur = Math.round(delayMs + 160);
      setMtDown(true);
      setMtResult("idle");
      const t0 = performance.now();
      const animTap = (now: number) => {
        const dt = now - t0;
        if (dt < tapDur) {
          setMtElapsed(dt);
          rafRef.current = requestAnimationFrame(animTap);
        } else {
          setMtDown(false);
          setMtElapsed(tapDur);
          setMtResult("tap");
          schedule(950, () => {
            setMtDown(true);
            setMtResult("idle");
            setMtElapsed(0);
            const t1 = performance.now();
            const animHold = (now2: number) => {
              const dt2 = now2 - t1;
              setMtElapsed(dt2);
              if (dt2 >= delayMs) setMtResult("hold");
              if (dt2 < holdDur) {
                rafRef.current = requestAnimationFrame(animHold);
              } else {
                setMtDown(false);
                setAutoPlaying(false);
              }
            };
            rafRef.current = requestAnimationFrame(animHold);
          });
        }
      };
      rafRef.current = requestAnimationFrame(animTap);
    } else if (kind === "tgl") {
      // Quick click (< delayMs) latches ON, pauses, then 2nd quick click releases
      const quickMs = Math.max(40, Math.min(90, Math.round(delayMs * 0.4)));
      setTglDown(true);
      setTglElapsed(quickMs);
      schedule(quickMs, () => {
        setTglDown(false);
        setTglLatched(true);
        setTglLastAction("latched");
        setTglClicks(1);
      });
      schedule(1800, () => {
        setTglDown(true);
        setTglElapsed(quickMs);
      });
      schedule(1800 + quickMs, () => {
        setTglDown(false);
        setTglLatched(false);
        setTglLastAction("unlatched");
        setTglClicks(2);
        setAutoPlaying(false);
      });
    } else if (kind === "end") {
      setEndDown(true);
      schedule(900, () => {
        setEndDown(false);
        setEndFlashCount((c) => c + 1);
        setEndJustFired(true);
        schedule(1000, () => {
          setEndJustFired(false);
          setAutoPlaying(false);
        });
      });
    }
  };

  // Compute active DKS output keys for current stage using true AULA hold/tap span decoding
  const activeDksOutputs = useMemo(() => {
    if (dksStage < 0) return [];
    return dksItems
      .filter((item) => dksSetsToStageFlags(item.sets)[dksStage])
      .map((i) => i.label);
  }, [dksItems, dksStage]);

  const dksLabelTops = useMemo(
    () => computeSpacedLabelTops([dksShallowMm, dksDeepMm], 3.4, 18),
    [dksShallowMm, dksDeepMm]
  );

  const mptLabelTops = useMemo(
    () => computeSpacedLabelTops(mptItems.map((pt) => pt.mm), 3.4, 17),
    [mptItems]
  );

  const socdStatusText = (() => {
    if (hold1 && !hold2) return `← ${socdKey1Label}`;
    if (hold2 && !hold1) return `→ ${socdKey2Label}`;
    if (!hold1 && !hold2) return "Покой";
    if (socdMode === "last_input") return lastPressed === 2 ? `→ ${socdKey2Label} (перебила!)` : `← ${socdKey1Label} (перебила!)`;
    if (socdMode === "key1_priority") return `← ${socdKey1Label} (приоритет)`;
    if (socdMode === "key2_priority") return `→ ${socdKey2Label} (приоритет)`;
    return "■ Отмена обеих";
  })();

  const normalStatusText =
    hold1 && hold2
      ? "⛔ Стоп (конфликт!)"
      : hold1
      ? `← ${socdKey1Label}`
      : hold2
      ? `→ ${socdKey2Label}`
      : "Покой";

  const depthPct = (depthMm / 3.4) * 100;

  return (
    <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-4 flex flex-col justify-between gap-3.5 h-full">
      {/* Playground Header */}
      <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[var(--border-subtle)]">
        <h4 className="text-xs font-bold uppercase tracking-wider text-[var(--accent)]">
          Интерактивный тест
        </h4>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={runAutoDemo}
            className={`inline-flex items-center gap-1.5 h-8 px-3 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
              autoPlaying
                ? "bg-[var(--danger-soft)] text-[var(--danger)] border border-[var(--danger)]/40"
                : "bg-[var(--accent-soft)] text-[var(--accent)] border border-[var(--accent)]/40 hover:bg-[var(--accent)] hover:text-white"
            }`}
          >
            {autoPlaying ? <Square className="w-3 h-3" /> : <Play className="w-3 h-3" />}
            {autoPlaying ? "Стоп" : "Показать пример"}
          </button>
          <button
            type="button"
            onClick={resetAll}
            title="Сбросить тест"
            className="h-8 w-8 rounded-lg bg-[var(--bg-surface-2)] border border-[var(--border-subtle)] hover:border-[var(--accent)] flex items-center justify-center cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* SOCD PLAYGROUND */}
      {kind === "socd" && (
        <div className="space-y-2.5 flex-1 flex flex-col justify-between">
          {hardwareSocdActive && (
            <div className="px-3 py-2 rounded-xl bg-amber-500/12 border border-amber-500/35 text-[11px] leading-snug text-amber-400">
              Для{" "}
              <strong>
                {socdKey1Label} ↔ {socdKey2Label}
              </strong>{" "}
              уже активен аппаратный SOCD — для сравнения с обычной клавиатурой нажимайте кнопки ниже мышкой
            </div>
          )}

          {hwSocdIntercepted && (
            <div className="px-3 py-1.5 rounded-lg bg-pink-500/15 border border-pink-500/45 text-[11px] font-semibold text-pink-400 flex items-center gap-1.5">
              <Zap className="w-3.5 h-3.5 shrink-0" />
              <span>Аппаратный SOCD клавиатуры перехватил смену направления</span>
            </div>
          )}

          {socdStepNote && (
            <div className="px-3 py-1.5 rounded-lg bg-pink-500/10 border border-pink-500/30 text-xs font-medium text-pink-400">
              {socdStepNote}
            </div>
          )}

          {/* Two stacked tracks: Normal vs SOCD */}
          <div className="space-y-2.5">
            <div className="rounded-xl bg-[var(--bg-surface-2)] border border-[var(--border-subtle)] p-3 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[var(--text-secondary)]">Обычная клавиатура</span>
                <span
                  className={`font-mono text-[11px] font-bold ${
                    hold1 && hold2 ? "text-[var(--danger)]" : "text-[var(--text-muted)]"
                  }`}
                >
                  {normalStatusText}
                </span>
              </div>
              <div className="relative h-9 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] overflow-hidden">
                <div className="absolute inset-y-0 left-1/2 w-px bg-[var(--border-strong)]" />
                <div
                  className={`absolute top-1.5 h-6 px-2 rounded-md -translate-x-1/2 flex items-center justify-center text-[10px] font-bold text-white shadow ${
                    hold1 && hold2 ? "bg-rose-500" : "bg-slate-500"
                  }`}
                  style={{ left: `${normalX}%` }}
                >
                  {hold1 && hold2 ? "СТОП" : normalDir < 0 ? "◀" : normalDir > 0 ? "▶" : "—"}
                </div>
              </div>
            </div>

            <div className="rounded-xl bg-[var(--bg-surface-2)] border border-pink-500/45 p-3 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-pink-500">С вашей настройкой SOCD</span>
                <span className="font-mono text-[11px] font-bold text-[var(--text-primary)]">
                  {socdStatusText}
                </span>
              </div>
              <div className="relative h-9 rounded-lg bg-[var(--bg-surface)] border border-pink-500/25 overflow-hidden">
                <div className="absolute inset-y-0 left-1/2 w-px bg-pink-500/30" />
                <div
                  className="absolute top-1.5 h-6 px-2 rounded-md -translate-x-1/2 flex items-center justify-center text-[10px] font-bold text-white bg-gradient-to-r from-pink-500 to-violet-500 shadow-[0_0_12px_rgba(236,72,153,0.55)]"
                  style={{ left: `${socdX}%` }}
                >
                  {socdDir < 0 ? `◀ ${socdKey1Label}` : socdDir > 0 ? `${socdKey2Label} ▶` : "—"}
                </div>
              </div>
            </div>
          </div>

          {/* Interactive Keys */}
          <div className="space-y-2">
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  stopAuto(false);
                  const next = !hold1;
                  setHold1(next);
                  if (next) setLastPressed(1);
                }}
                className={`h-11 px-3 rounded-xl border-2 text-xs font-bold transition-all cursor-pointer truncate ${
                  hold1
                    ? "bg-pink-500 text-white border-pink-400 translate-y-0.5 shadow-[0_0_14px_rgba(236,72,153,0.45)]"
                    : "bg-[var(--bg-surface-2)] border-[var(--border-strong)] shadow-[0_3px_0_var(--border-strong)] hover:border-pink-400"
                }`}
              >
                {hold1 ? `✓ ${socdKey1Label} зажата (отпустить)` : `Зажать ${socdKey1Label}`}
              </button>
              <button
                type="button"
                onClick={() => {
                  stopAuto(false);
                  const next = !hold2;
                  setHold2(next);
                  if (next) setLastPressed(2);
                }}
                className={`h-11 px-3 rounded-xl border-2 text-xs font-bold transition-all cursor-pointer truncate ${
                  hold2
                    ? "bg-pink-500 text-white border-pink-400 translate-y-0.5 shadow-[0_0_14px_rgba(236,72,153,0.45)]"
                    : "bg-[var(--bg-surface-2)] border-[var(--border-strong)] shadow-[0_3px_0_var(--border-strong)] hover:border-pink-400"
                }`}
              >
                {hold2 ? `✓ ${socdKey2Label} зажата (отпустить)` : `Зажать ${socdKey2Label}`}
              </button>
            </div>
            <p className="text-[11px] text-[var(--text-muted)] text-center">
              Работает с клавишами <strong>{socdKey1Label}</strong> и{" "}
              <strong>{socdKey2Label}</strong>
            </p>
          </div>
        </div>
      )}

      {/* DKS PLAYGROUND */}
      {kind === "dks" && (
        <div className="space-y-3.5 flex-1 flex flex-col justify-between">
          <div className="flex items-center gap-4">
            {/* Clean switch plunger — pixel-accurate 0..3.4 мм depth alignment */}
            <div className="flex items-stretch gap-2 shrink-0">
              <div className="relative w-16 h-36 rounded-xl bg-[var(--bg-surface-2)] border-2 border-[var(--border-strong)] overflow-hidden">
                <div className="absolute inset-x-1.5 top-0 h-1 rounded-b bg-violet-400/70" />
                <div
                  className="absolute inset-x-1.5 top-0 rounded-b-lg bg-gradient-to-b from-violet-500 to-fuchsia-500"
                  style={{ height: `${depthPct}%` }}
                />
                <div
                  className="absolute left-0 right-0 border-t-2 border-dashed border-violet-400"
                  style={{ top: `${(dksShallowMm / 3.4) * 100}%` }}
                />
                <div
                  className="absolute left-0 right-0 border-t-2 border-dashed border-fuchsia-400"
                  style={{ top: `${(dksDeepMm / 3.4) * 100}%` }}
                />
                <span className="absolute bottom-1 inset-x-0 text-center text-[10px] font-mono font-bold text-[var(--text-primary)] drop-shadow">
                  {depthMm.toFixed(1)}
                </span>
              </div>
              <div className="relative w-16 h-36 text-[10px] font-mono">
                <span
                  className="absolute left-0 -translate-y-1/2 text-violet-400 font-bold"
                  style={{ top: `${dksLabelTops[0]}%` }}
                >
                  {dksShallowMm.toFixed(1)} мм
                </span>
                <span
                  className="absolute left-0 -translate-y-1/2 text-fuchsia-400 font-bold"
                  style={{ top: `${dksLabelTops[1]}%` }}
                >
                  {dksDeepMm.toFixed(1)} мм
                </span>
              </div>
            </div>

            <div className="flex-1 space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold">
                  Клавиша <span className="text-violet-400">{targetKeyLabel}</span>{" "}
                  ({depthDir === "down" ? "Нажатие ↓" : "Отпускание ↑"})
                </span>
                <span className="font-mono font-bold text-violet-400">{depthMm.toFixed(2)} мм</span>
              </div>
              <input
                type="range"
                min={0}
                max={3.4}
                step={0.05}
                value={depthMm}
                onChange={(e) => {
                  stopAuto();
                  applyDepth(Number(e.target.value));
                }}
                className="aula-slider"
              />
              <div className="p-2.5 rounded-xl bg-[var(--bg-surface-2)] border border-[var(--border-subtle)] text-xs flex items-center justify-between gap-2">
                <span className="text-[var(--text-muted)]">Отправляется в ПК:</span>
                <div className="flex flex-wrap gap-1 justify-end">
                  {activeDksOutputs.length === 0 ? (
                    <span className="font-mono text-[var(--text-muted)]">— тишина —</span>
                  ) : (
                    activeDksOutputs.map((lbl, i) => (
                      <span
                        key={i}
                        className="px-2 py-0.5 rounded-md bg-violet-500 text-white font-mono font-bold text-[11px]"
                      >
                        {lbl}
                      </span>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* 4-Stage Press/Release Indicator */}
          <div className="grid grid-cols-4 gap-1.5 text-center text-[10.5px]">
            {[
              { idx: 0, title: "↓1 Мелко", sub: `${dksShallowMm.toFixed(1)} мм` },
              { idx: 1, title: "↓2 До упора", sub: `${dksDeepMm.toFixed(1)} мм` },
              { idx: 2, title: "↑1 Отпуск", sub: `${dksDeepMm.toFixed(1)} мм` },
              { idx: 3, title: "↑2 Выход", sub: `${dksShallowMm.toFixed(1)} мм` },
            ].map((st) => {
              const active = dksStage === st.idx;
              const keysAtStage = dksItems
                .filter((it) => dksSetsToStageFlags(it.sets)[st.idx])
                .map((it) => it.label);
              return (
                <div
                  key={st.idx}
                  className={`p-2 rounded-xl border transition-all ${
                    active
                      ? "bg-violet-500/20 border-violet-500 text-violet-400 font-bold"
                      : "bg-[var(--bg-surface-2)] border-[var(--border-subtle)] text-[var(--text-muted)]"
                  }`}
                >
                  <div>{st.title}</div>
                  <div className="font-mono text-[9.5px] opacity-80">{st.sub}</div>
                  <div className="mt-1 text-[10px] text-[var(--text-primary)] truncate">
                    {keysAtStage.length > 0 ? keysAtStage.join(" + ") : "—"}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Live triggered sequence strip (stays visible after cycle completes) */}
          <div className="p-2 rounded-xl bg-[var(--bg-surface-2)] border border-[var(--border-subtle)] flex flex-wrap items-center gap-1.5 text-[11px] min-h-[36px]">
            <span className="text-[var(--text-muted)]">Последний цикл:</span>
            {dksHistory.length === 0 ? (
              <span className="text-[var(--text-muted)] italic">
                Нажмите «Показать пример» или двигайте ползунок вниз и обратно
              </span>
            ) : (
              dksHistory.map((ev) => (
                <span
                  key={ev.id}
                  className="px-2 py-0.5 rounded-md bg-violet-500/20 border border-violet-500/40 text-violet-400 font-mono font-bold"
                >
                  {ev.stageLabel}: {ev.outputs.length > 0 ? ev.outputs.join("+") : "—"}
                </span>
              ))
            )}
          </div>
        </div>
      )}

      {/* MPT PLAYGROUND */}
      {kind === "mpt" && (
        <div className="space-y-3.5 flex-1 flex flex-col justify-between">
          <div className="flex items-center gap-4">
            <div className="flex items-stretch gap-2 shrink-0">
              <div className="relative w-16 h-36 rounded-xl bg-[var(--bg-surface-2)] border-2 border-[var(--border-strong)] overflow-hidden">
                <div className="absolute inset-x-1.5 top-0 h-1 rounded-b bg-amber-400/70" />
                <div
                  className="absolute inset-x-1.5 top-0 rounded-b-lg bg-gradient-to-b from-amber-400 to-orange-500"
                  style={{ height: `${depthPct}%` }}
                />
                {mptItems.map((pt, i) => (
                  <div
                    key={i}
                    className={`absolute left-0 right-0 border-t-2 ${
                      depthMm >= pt.mm ? "border-amber-400" : "border-amber-400/40"
                    }`}
                    style={{ top: `${(Math.min(3.4, pt.mm) / 3.4) * 100}%` }}
                  />
                ))}
                <span className="absolute bottom-1 inset-x-0 text-center text-[10px] font-mono font-bold text-[var(--text-primary)] drop-shadow">
                  {depthMm.toFixed(1)}
                </span>
              </div>
              <div className="relative w-16 h-36 text-[10px] font-mono">
                {mptItems.map((pt, i) => (
                  <span
                    key={i}
                    className={`absolute left-0 -translate-y-1/2 font-bold truncate max-w-full ${
                      depthMm >= pt.mm ? "text-amber-400" : "text-[var(--text-muted)]"
                    }`}
                    style={{ top: `${mptLabelTops[i]}%` }}
                  >
                    {pt.label} {pt.mm.toFixed(1)}
                  </span>
                ))}
              </div>
            </div>

            <div className="flex-1 space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold">
                  Нажимайте клавишу <span className="text-amber-400">{targetKeyLabel}</span>
                </span>
                <span className="font-mono font-bold text-amber-400">{depthMm.toFixed(2)} мм</span>
              </div>
              <input
                type="range"
                min={0}
                max={3.4}
                step={0.05}
                value={depthMm}
                onChange={(e) => {
                  stopAuto();
                  applyDepth(Number(e.target.value));
                }}
                className="aula-slider"
              />
              <div className="grid grid-cols-3 gap-1.5 text-center text-[11px]">
                {mptItems.map((pt, idx) => {
                  const passed = depthMm >= pt.mm;
                  return (
                    <div
                      key={idx}
                      className={`p-2 rounded-xl border ${
                        passed
                          ? "bg-amber-500/20 border-amber-500 text-amber-400 font-bold"
                          : "bg-[var(--bg-surface-2)] border-[var(--border-subtle)] text-[var(--text-muted)]"
                      }`}
                    >
                      <div className="text-[10px] opacity-80">{pt.mm.toFixed(1)} мм</div>
                      <div className="mt-0.5 truncate">→ {pt.label}</div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="p-2.5 rounded-xl bg-[var(--bg-surface-2)] border border-[var(--border-subtle)] flex flex-wrap items-center gap-1.5 text-[11px] min-h-[38px]">
            <span className="text-[var(--text-muted)]">Сработало по очереди:</span>
            {mptFired.length === 0 ? (
              <span className="text-[var(--text-muted)] italic">
                Нажмите «Показать пример» или двигайте ползунок вниз
              </span>
            ) : (
              mptFired.map((item) => (
                <span
                  key={item.id}
                  className="px-2 py-0.5 rounded-md bg-amber-500/20 border border-amber-500/40 text-amber-400 font-mono font-bold"
                >
                  {item.idx + 1}. {item.label} ({item.mm.toFixed(1)} мм)
                </span>
              ))
            )}
          </div>
        </div>
      )}

      {/* MT PLAYGROUND */}
      {kind === "mt" && (
        <div className="space-y-3.5 flex-1 flex flex-col justify-between">
          <div className="grid grid-cols-2 gap-2.5 text-center">
            <div
              className={`rounded-xl border p-3 transition-all ${
                mtResult === "tap"
                  ? "bg-emerald-500/20 border-emerald-500 shadow-[0_0_14px_rgba(16,185,129,0.28)]"
                  : "bg-[var(--bg-surface-2)] border-[var(--border-subtle)]"
              }`}
            >
              <div className="text-[10.5px] font-bold uppercase tracking-wider text-emerald-500">
                Короткий тап (&lt; {delayMs} мс)
              </div>
              <div className="text-base font-bold mt-1">→ {tapLabel}</div>
            </div>
            <div
              className={`rounded-xl border p-3 transition-all ${
                mtResult === "hold"
                  ? "bg-sky-500/20 border-sky-500 shadow-[0_0_14px_rgba(56,189,248,0.28)]"
                  : "bg-[var(--bg-surface-2)] border-[var(--border-subtle)]"
              }`}
            >
              <div className="text-[10.5px] font-bold uppercase tracking-wider text-sky-400">
                Удержание (≥ {delayMs} мс)
              </div>
              <div className="text-base font-bold mt-1">→ {holdLabel}</div>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] font-mono">
              <span className="text-[var(--text-muted)]">Время нажатия</span>
              <span className="font-bold text-[var(--text-primary)]">
                {Math.round(mtElapsed)} мс
              </span>
            </div>
            <div className="relative h-3 rounded-full bg-[var(--bg-surface-2)] border border-[var(--border-subtle)] overflow-hidden">
              <div
                className={`h-full rounded-full transition-colors ${
                  mtElapsed >= delayMs ? "bg-sky-500" : "bg-emerald-500"
                }`}
                style={{ width: `${Math.min(100, (mtElapsed / Math.max(50, delayMs * 1.4)) * 100)}%` }}
              />
              {/* Threshold marker at 1 / 1.4 = 71.4% */}
              <div
                className="absolute inset-y-0 w-0.5 bg-[var(--text-primary)]/90"
                style={{ left: "71.4%" }}
                title={`Порог ${delayMs} мс`}
              />
            </div>
            {/* Axis labels accurately aligned to 0%, 71.4% (threshold), and 100% */}
            <div className="relative h-4 text-[10.5px] font-mono text-[var(--text-muted)]">
              <span className="absolute left-0">0 мс</span>
              <span
                className="absolute -translate-x-1/2 font-semibold text-[var(--text-primary)] whitespace-nowrap"
                style={{ left: "71.4%" }}
              >
                ▲ Порог {delayMs} мс
              </span>
              <span className="absolute right-0">{Math.round(delayMs * 1.4)} мс</span>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onPointerDown={startMtManual}
                className={`h-11 px-5 rounded-xl border-2 text-xs font-bold cursor-pointer select-none transition-all shrink-0 ${
                  mtDown
                    ? "bg-sky-500 text-white border-sky-400 translate-y-0.5"
                    : "bg-[var(--bg-surface-2)] border-[var(--border-strong)] shadow-[0_3px_0_var(--border-strong)] hover:border-emerald-500"
                }`}
              >
                {mtDown ? `Держите ${targetKeyLabel}...` : `Нажми / зажми ${targetKeyLabel}`}
              </button>
              <div className="text-xs text-[var(--text-secondary)] leading-snug">
                {mtResult === "idle" && "Сделайте быстрый клик или удерживайте кнопку чуть дольше порога"}
                {mtResult === "tap" && (
                  <span>
                    Короткое нажатие ({Math.round(mtElapsed)} мс) → отправлена{" "}
                    <strong className="text-emerald-500">{tapLabel}</strong>
                  </span>
                )}
                {mtResult === "hold" && (
                  <span>
                    Удержание ({Math.round(mtElapsed)} мс) → удерживается{" "}
                    <strong className="text-sky-400">{holdLabel}</strong>
                  </span>
                )}
              </div>
            </div>
            <p className="text-[11px] text-[var(--text-muted)] text-center">
              Работает с клавишей <strong>{targetKeyLabel}</strong>
            </p>
          </div>
        </div>
      )}

      {/* TGL PLAYGROUND */}
      {kind === "tgl" && (
        <div className="space-y-3 flex-1 flex flex-col justify-between">
          <div className="flex items-center gap-4 p-3.5 rounded-xl bg-[var(--bg-surface-2)] border border-[var(--border-subtle)]">
            <button
              type="button"
              onPointerDown={startTglManual}
              className={`h-16 w-28 shrink-0 rounded-xl border-2 font-bold text-sm cursor-pointer select-none transition-all ${
                tglDown || tglLatched
                  ? "bg-cyan-500 text-white border-cyan-300 translate-y-1 shadow-[0_0_16px_rgba(6,182,212,0.5)]"
                  : "bg-[var(--bg-surface)] border-[var(--border-strong)] shadow-[0_4px_0_var(--border-strong)] hover:border-cyan-400"
              }`}
            >
              <div>{targetKeyLabel}</div>
              <div className="text-[10px] font-normal opacity-90 mt-0.5">
                {tglDown ? `${Math.round(tglElapsed)} мс` : tglLatched ? "ЗАЛИПЛА" : "Клик / Зажми"}
              </div>
            </button>

            <div className="flex-1 space-y-2 min-w-0">
              <div className="flex items-center gap-2">
                <span
                  className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                    tglLatched || tglDown
                      ? "bg-cyan-400 animate-pulse shadow-[0_0_8px_#22d3ee]"
                      : "bg-[var(--text-muted)]/40"
                  }`}
                />
                <span className="text-xs font-bold truncate">
                  {tglDown && tglElapsed >= delayMs
                    ? `Обычное удержание ${tapLabel} (отпустится при подъёме)`
                    : tglLatched
                    ? `Клавиша ${tapLabel} зафиксирована и держится сама`
                    : `Клавиша ${tapLabel} отпущена`}
                </span>
              </div>
              <div className="space-y-1">
                <div className="relative h-2 rounded-full bg-[var(--bg-surface)] border border-[var(--border-subtle)] overflow-hidden">
                  <div
                    className={`h-full rounded-full ${tglElapsed >= delayMs ? "bg-sky-500" : "bg-cyan-400"}`}
                    style={{ width: `${Math.min(100, (tglElapsed / Math.max(50, delayMs * 1.4)) * 100)}%` }}
                  />
                  <div className="absolute inset-y-0 w-0.5 bg-[var(--text-primary)]/80" style={{ left: "71.4%" }} />
                </div>
                <div className="flex justify-between text-[10px] font-mono text-[var(--text-muted)]">
                  <span>Нажатий: {tglClicks}</span>
                  <span>
                    {tglLastAction === "latched"
                      ? `Клик (${Math.round(tglElapsed)} мс) → Залипла`
                      : tglLastAction === "unlatched"
                      ? `Клик (${Math.round(tglElapsed)} мс) → Снята`
                      : tglLastAction === "normal_hold"
                      ? `Удержание (${Math.round(tglElapsed)} мс) → Обычный режим`
                      : `Порог: ${delayMs} мс`}
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <div className="grid grid-cols-3 gap-2 text-center text-[11px]">
              <div
                className={`p-2 rounded-xl border ${
                  tglLatched
                    ? "bg-cyan-500/15 border-cyan-500 text-cyan-400 font-bold"
                    : "bg-[var(--bg-surface-2)] border-[var(--border-subtle)] text-[var(--text-muted)]"
                }`}
              >
                Клик &lt; {delayMs} мс
                <div className="text-[10px] opacity-80 mt-0.5">Фиксирует {tapLabel}</div>
              </div>
              <div
                className={`p-2 rounded-xl border ${
                  tglLastAction === "normal_hold"
                    ? "bg-sky-500/15 border-sky-500 text-sky-400 font-bold"
                    : "bg-[var(--bg-surface-2)] border-[var(--border-subtle)] text-[var(--text-muted)]"
                }`}
              >
                Зажим ≥ {delayMs} мс
                <div className="text-[10px] opacity-80 mt-0.5">Обычное удержание</div>
              </div>
              <div
                className={`p-2 rounded-xl border ${
                  tglLastAction === "unlatched"
                    ? "bg-emerald-500/15 border-emerald-500 text-emerald-400 font-bold"
                    : "bg-[var(--bg-surface-2)] border-[var(--border-subtle)] text-[var(--text-muted)]"
                }`}
              >
                2-й клик {targetKeyLabel}
                <div className="text-[10px] opacity-80 mt-0.5">Отпускает {tapLabel}</div>
              </div>
            </div>
            <p className="text-[11px] text-[var(--text-muted)] text-center">
              Работает с клавишей <strong>{targetKeyLabel}</strong>
            </p>
          </div>
        </div>
      )}

      {/* END PLAYGROUND */}
      {kind === "end" && (
        <div className="space-y-3.5 flex-1 flex flex-col justify-between">
          <div className="grid grid-cols-2 gap-2.5 text-center">
            <div
              className={`p-3 rounded-xl border transition-all ${
                endDown
                  ? "bg-[var(--bg-surface-2)] border-orange-400/70 font-semibold"
                  : "bg-[var(--bg-surface-2)] border-[var(--border-subtle)] text-[var(--text-muted)]"
              }`}
            >
              <div className="text-[10.5px] uppercase tracking-wider font-bold">1. Нажатие ↓</div>
              <div className="text-xs mt-1">Вы зажали {targetKeyLabel}</div>
              <div className="text-[11px] opacity-80 mt-0.5">Ожидание отпускания…</div>
            </div>
            <div
              className={`p-3 rounded-xl border transition-all ${
                endJustFired
                  ? "bg-orange-500/20 border-orange-500 text-orange-400 shadow-[0_0_16px_rgba(249,115,22,0.3)]"
                  : "bg-[var(--bg-surface-2)] border-[var(--border-subtle)] text-[var(--text-muted)]"
              }`}
            >
              <div className="text-[10.5px] uppercase tracking-wider font-bold">2. Отпускание ↑</div>
              <div className="text-xs mt-1 font-bold inline-flex items-center gap-1">
                {endJustFired ? (
                  <>
                    <Zap className="w-3.5 h-3.5" />
                    Сработала {tapLabel}
                  </>
                ) : (
                  `Отправка ${tapLabel}`
                )}
              </div>
              <div className="text-[11px] opacity-80 mt-0.5">Срабатываний: {endFlashCount}</div>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onPointerDown={startEndManual}
                className={`h-11 px-5 rounded-xl border-2 text-xs font-bold cursor-pointer select-none transition-all shrink-0 ${
                  endDown
                    ? "bg-orange-500/20 border-orange-500 text-orange-400 translate-y-0.5"
                    : "bg-[var(--bg-surface-2)] border-[var(--border-strong)] shadow-[0_3px_0_var(--border-strong)] hover:border-orange-400"
                }`}
              >
                {endDown ? `Отпустите ${targetKeyLabel}!` : `Зажми и отпусти ${targetKeyLabel}`}
              </button>
              <span className="text-xs text-[var(--text-secondary)]">
                {endDown
                  ? `Клавиша нажата — ${tapLabel} ещё НЕ отправлена. Отпустите кнопку!`
                  : endJustFired
                  ? `Мгновенно отправлен сигнал ${tapLabel} в момент отпускания!`
                  : `Нажмите и отпустите кнопку, чтобы увидеть срабатывание на подъёме`}
              </span>
            </div>
            <p className="text-[11px] text-[var(--text-muted)] text-center">
              Работает с клавишей <strong>{targetKeyLabel}</strong>
            </p>
          </div>
        </div>
      )}
    </div>
  );
};

// =============================================================================
// Main Advanced Keys View
// =============================================================================

export const AdvancedKeysView: React.FC<AdvancedKeysViewProps> = ({
  state,
  layout,
  keycodes,
  selectedPositions,
  onSelectionChange,
  onSaveAdvKey,
  onDeleteAdvKey,
  initialEditor = "socd",
}) => {
  const [activeKind, setActiveKind] = useState<EditorKind>(initialEditor ?? "socd");
  const precision = Math.max(1, state.precision_distance);

  const keyLabel = (pos: number) => layout.find((k) => k.pos === pos)?.label ?? `#${pos}`;
  const codeLabel = (code: number) =>
    keycodes.find((k) => k.code === code)?.short_label ?? `0x${code.toString(16)}`;

  // Form states
  const [socdK1, setSocdK1] = useState<number>(43); // A
  const [socdK2, setSocdK2] = useState<number>(45); // D
  const [socdPickSlot, setSocdPickSlot] = useState<1 | 2>(1);
  const [socdMode, setSocdMode] = useState<SocdMode>("last_input");

  const [targetPos, setTargetPos] = useState<number>(selectedPositions[0] ?? 30); // W
  const [delayMs, setDelayMs] = useState<number>(200);
  const [mtTapCode, setMtTapCode] = useState<number>(0x00000029); // Esc
  const [mtHoldCode, setMtHoldCode] = useState<number>(0x00020000); // LShift
  const [tglCode, setTglCode] = useState<number>(0x0000001a); // W (auto-run)
  const [endCode, setEndCode] = useState<number>(0x00000014); // Q (quick weapon swap on release)

  const [mptPoints, setMptPoints] = useState<MptPoint[]>([
    { keycode: 0x00000014, distance: mmToUnits(0.6, precision) }, // Q
    { keycode: 0x00000008, distance: mmToUnits(1.8, precision) }, // E
    { keycode: 0x00000015, distance: mmToUnits(3.0, precision) }, // R
  ]);

  const [dksShallowMm, setDksShallowMm] = useState<number>(1.0);
  const [dksDeepMm, setDksDeepMm] = useState<number>(2.8);
  // Classic Walk -> Sprint DKS preset:
  // W held across ↓1, ↓2, ↑1 ([12, 0, 0, 0]); LShift activates at ↓2 ([0, 1, 0, 0]) so deep press sends W + LShift!
  const [dksActions, setDksActions] = useState<DksAction[]>([
    { keycode: 0x0000001a, sets: [12, 0, 0, 0] },
    { keycode: 0x00020000, sets: [0, 1, 0, 0] },
  ]);

  // Two-way sync with KeyboardCanvas above:
  // 1) Whenever activeKind or active form key(s) change (including mount!), highlight them on KeyboardCanvas.
  // 2) Whenever the user clicks a key on KeyboardCanvas, update the active form key(s).
  const lastSelRef = useRef<string>("");
  const activeKindRef = useRef<EditorKind>(activeKind);
  const socdPickSlotRef = useRef<1 | 2>(socdPickSlot);
  const socdK1Ref = useRef<number>(socdK1);
  const socdK2Ref = useRef<number>(socdK2);
  activeKindRef.current = activeKind;
  socdPickSlotRef.current = socdPickSlot;
  socdK1Ref.current = socdK1;
  socdK2Ref.current = socdK2;

  useEffect(() => {
    const desired =
      activeKind === "socd"
        ? socdK1 === socdK2
          ? [socdK1]
          : [socdK1, socdK2]
        : [targetPos];
    const sig = desired.join(",");
    if (sig !== lastSelRef.current) {
      lastSelRef.current = sig;
      onSelectionChange?.(desired);
    }
  }, [activeKind, socdK1, socdK2, targetPos, onSelectionChange]);

  useEffect(() => {
    const sig = selectedPositions.join(",");
    if (!sig || sig === lastSelRef.current) return;
    lastSelRef.current = sig;
    if (activeKindRef.current === "socd") {
      if (selectedPositions.length >= 2) {
        setSocdK1(selectedPositions[0]);
        setSocdK2(selectedPositions[1]);
      } else {
        const picked = selectedPositions[0];
        if (socdPickSlotRef.current === 1) {
          if (picked === socdK1Ref.current) {
            const pair =
              socdK1Ref.current === socdK2Ref.current
                ? [socdK1Ref.current]
                : [socdK1Ref.current, socdK2Ref.current];
            lastSelRef.current = pair.join(",");
            onSelectionChange?.(pair);
          } else {
            setSocdK1(picked);
          }
          setSocdPickSlot(2);
        } else {
          if (picked === socdK2Ref.current) {
            const pair =
              socdK1Ref.current === socdK2Ref.current
                ? [socdK1Ref.current]
                : [socdK1Ref.current, socdK2Ref.current];
            lastSelRef.current = pair.join(",");
            onSelectionChange?.(pair);
          } else {
            setSocdK2(picked);
          }
          setSocdPickSlot(1);
        }
      }
    } else {
      setTargetPos(selectedPositions[0]);
    }
  }, [selectedPositions, onSelectionChange]);

  const basicKeycodes = useMemo(
    () => keycodes.filter((k) => k.category === "basic" || k.category === "modifier"),
    [keycodes]
  );

  // Load an existing configured advanced key into the editor on click
  const loadExistingIntoEditor = (adv: AdvancedKeyConfig) => {
    setActiveKind(adv.type);
    if (adv.type === "socd") {
      setSocdK1(adv.keys[0]);
      setSocdK2(adv.keys[1]);
      setSocdMode(adv.mode);
      lastSelRef.current = `${adv.keys[0]},${adv.keys[1]}`;
      onSelectionChange?.([adv.keys[0], adv.keys[1]]);
    } else if (adv.type === "tgl") {
      setTargetPos(adv.pos);
      setTglCode(adv.keycode);
      setDelayMs(adv.delay_ms);
      lastSelRef.current = `${adv.pos}`;
      onSelectionChange?.([adv.pos]);
    } else if (adv.type === "mt") {
      setTargetPos(adv.pos);
      setMtTapCode(adv.tap_keycode);
      setMtHoldCode(adv.hold_keycode);
      setDelayMs(adv.delay_ms);
      lastSelRef.current = `${adv.pos}`;
      onSelectionChange?.([adv.pos]);
    } else if (adv.type === "end") {
      setTargetPos(adv.pos);
      setEndCode(adv.keycode);
      lastSelRef.current = `${adv.pos}`;
      onSelectionChange?.([adv.pos]);
    } else if (adv.type === "mpt") {
      setTargetPos(adv.pos);
      setMptPoints(adv.points);
      lastSelRef.current = `${adv.pos}`;
      onSelectionChange?.([adv.pos]);
    } else if (adv.type === "dks") {
      setTargetPos(adv.pos);
      setDksShallowMm(unitsToMm(adv.distance[0], precision));
      setDksDeepMm(unitsToMm(adv.distance[1], precision));
      setDksActions(adv.actions.length > 0 ? adv.actions : dksActions);
      lastSelRef.current = `${adv.pos}`;
      onSelectionChange?.([adv.pos]);
    }
  };

  const handleSave = () => {
    if (activeKind === "socd") {
      if (socdK1 === socdK2) return;
      onSaveAdvKey({ type: "socd", keys: [socdK1, socdK2], mode: socdMode });
    } else if (activeKind === "tgl") {
      onSaveAdvKey({ type: "tgl", pos: targetPos, keycode: tglCode, delay_ms: delayMs });
    } else if (activeKind === "mt") {
      onSaveAdvKey({
        type: "mt",
        pos: targetPos,
        hold_keycode: mtHoldCode,
        tap_keycode: mtTapCode,
        delay_ms: delayMs,
      });
    } else if (activeKind === "end") {
      onSaveAdvKey({ type: "end", pos: targetPos, keycode: endCode });
    } else if (activeKind === "mpt") {
      onSaveAdvKey({ type: "mpt", pos: targetPos, points: mptPoints });
    } else if (activeKind === "dks") {
      const sU = mmToUnits(dksShallowMm, precision);
      const dU = mmToUnits(Math.max(dksShallowMm + 0.2, dksDeepMm), precision);
      onSaveAdvKey({
        type: "dks",
        pos: targetPos,
        distance: [sU, dU, dU, sU],
        actions: dksActions,
      });
    }
  };

  const activeFeature = FEATURES.find((f) => f.id === activeKind)!;
  const hardwareSocdActive = useMemo(
    () =>
      state.advanced_keys.some(
        (adv) =>
          adv.type === "socd" &&
          ((adv.keys[0] === socdK1 && adv.keys[1] === socdK2) ||
            (adv.keys[0] === socdK2 && adv.keys[1] === socdK1))
      ),
    [state.advanced_keys, socdK1, socdK2]
  );

  return (
    <div className="space-y-3.5">
      {/* 1. Clean 6-Tab Feature Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
        {FEATURES.map((feat) => {
          const active = activeKind === feat.id;
          return (
            <button
              key={feat.id}
              type="button"
              onClick={() => setActiveKind(feat.id)}
              className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer flex items-center gap-2.5 ${
                active
                  ? "bg-[var(--accent-soft)] border-[var(--accent)] shadow-sm"
                  : "bg-[var(--bg-surface)] border-[var(--border-subtle)] hover:border-[var(--border-strong)]"
              }`}
            >
              <span
                className="h-8 w-8 rounded-lg flex items-center justify-center text-white shrink-0 shadow-sm"
                style={{ backgroundColor: feat.color }}
              >
                {feat.icon}
              </span>
              <div className="min-w-0">
                <div className="text-xs font-bold leading-tight truncate">{feat.short}</div>
                <div className="text-[10.5px] text-[var(--text-muted)] leading-tight mt-0.5 truncate">
                  {feat.name}
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* 2. Balanced 2-Column Workspace: Left = Config Form, Right = Live Interactive Playground */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-stretch">
        {/* LEFT: Configuration Form */}
        <div className="lg:col-span-6 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-4 flex flex-col justify-between gap-3.5">
          <div className="space-y-3.5">
            <div className="flex items-start justify-between gap-3 pb-2.5 border-b border-[var(--border-subtle)]">
              <div>
                <div className="flex items-center gap-2">
                  <span
                    className="px-2 py-0.5 rounded-md text-[10.5px] font-bold text-white"
                    style={{ backgroundColor: activeFeature.color }}
                  >
                    {activeFeature.short}
                  </span>
                  <h3 className="text-sm font-bold">{activeFeature.name}</h3>
                </div>
                <p className="text-xs text-[var(--text-muted)] mt-1 leading-relaxed">
                  {activeFeature.explain}
                </p>
              </div>
            </div>

            {/* SOCD Controls */}
            {activeKind === "socd" && (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-xs text-[var(--text-secondary)] font-medium">
                        Клавиша 1
                      </label>
                      <button
                        type="button"
                        onClick={() => setSocdPickSlot(1)}
                        className={`text-[10px] px-1.5 py-0.5 rounded cursor-pointer ${
                          socdPickSlot === 1
                            ? "bg-pink-500/20 text-pink-400 font-semibold"
                            : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                        }`}
                      >
                        {socdPickSlot === 1 ? "Клик со схемы" : "Выбрать"}
                      </button>
                    </div>
                    <select
                      value={socdK1}
                      onChange={(e) => setSocdK1(Number(e.target.value))}
                      className="w-full h-9 px-2.5 rounded-lg bg-[var(--bg-surface-2)] border border-[var(--border-strong)] text-xs font-semibold"
                    >
                      {layout.map((k) => (
                        <option key={k.pos} value={k.pos}>{k.label}</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-xs text-[var(--text-secondary)] font-medium">
                        Клавиша 2
                      </label>
                      <button
                        type="button"
                        onClick={() => setSocdPickSlot(2)}
                        className={`text-[10px] px-1.5 py-0.5 rounded cursor-pointer ${
                          socdPickSlot === 2
                            ? "bg-pink-500/20 text-pink-400 font-semibold"
                            : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                        }`}
                      >
                        {socdPickSlot === 2 ? "Клик со схемы" : "Выбрать"}
                      </button>
                    </div>
                    <select
                      value={socdK2}
                      onChange={(e) => setSocdK2(Number(e.target.value))}
                      className="w-full h-9 px-2.5 rounded-lg bg-[var(--bg-surface-2)] border border-[var(--border-strong)] text-xs font-semibold"
                    >
                      {layout.map((k) => (
                        <option key={k.pos} value={k.pos}>{k.label}</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {SOCD_OPTIONS.map((opt) => (
                    <label
                      key={opt.value}
                      className={`flex items-start gap-2 p-2.5 rounded-xl border cursor-pointer transition-all ${
                        socdMode === opt.value
                          ? "bg-[var(--accent-soft)] border-[var(--accent)]"
                          : "bg-[var(--bg-surface-2)] border-[var(--border-subtle)] hover:border-[var(--border-strong)]"
                      }`}
                    >
                      <input
                        type="radio"
                        checked={socdMode === opt.value}
                        onChange={() => setSocdMode(opt.value)}
                        className="mt-0.5"
                      />
                      <div>
                        <div className="text-xs font-semibold leading-tight">{opt.label}</div>
                        <div className="text-[10.5px] text-[var(--text-muted)] mt-0.5 leading-snug">
                          {opt.desc}
                        </div>
                      </div>
                    </label>
                  ))}
                </div>
              </div>
            )}

            {/* Non-SOCD Physical Key Selector */}
            {activeKind !== "socd" && (
              <div className="space-y-3">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs text-[var(--text-secondary)] font-medium">
                      Физическая клавиша на клавиатуре
                    </label>
                    <span className="text-[10.5px] text-[var(--accent)]">
                      Кликните на схеме выше или выберите из списка
                    </span>
                  </div>
                  <select
                    value={targetPos}
                    onChange={(e) => setTargetPos(Number(e.target.value))}
                    className="w-full h-9 px-2.5 rounded-lg bg-[var(--bg-surface-2)] border border-[var(--border-strong)] text-xs font-semibold"
                  >
                    {layout.map((k) => (
                      <option key={k.pos} value={k.pos}>{k.label}</option>
                    ))}
                  </select>
                </div>

                {(activeKind === "tgl" || activeKind === "end" || activeKind === "mt") && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs text-[var(--text-secondary)] font-medium block mb-1">
                        {activeKind === "mt"
                          ? "При коротком нажатии (Tap)"
                          : activeKind === "end"
                          ? "Клавиша при отпускании"
                          : "Фиксируемая клавиша"}
                      </label>
                      <select
                        value={activeKind === "mt" ? mtTapCode : activeKind === "tgl" ? tglCode : endCode}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          if (activeKind === "mt") setMtTapCode(v);
                          else if (activeKind === "tgl") setTglCode(v);
                          else setEndCode(v);
                        }}
                        className="w-full h-9 px-2.5 rounded-lg bg-[var(--bg-surface-2)] border border-[var(--border-strong)] text-xs"
                      >
                        {basicKeycodes.map((kc) => (
                          <option key={kc.code} value={kc.code}>{kc.label}</option>
                        ))}
                      </select>
                    </div>
                    {activeKind === "mt" && (
                      <div>
                        <label className="text-xs text-[var(--text-secondary)] font-medium block mb-1">
                          При удержании (Hold)
                        </label>
                        <select
                          value={mtHoldCode}
                          onChange={(e) => setMtHoldCode(Number(e.target.value))}
                          className="w-full h-9 px-2.5 rounded-lg bg-[var(--bg-surface-2)] border border-[var(--border-strong)] text-xs"
                        >
                          {basicKeycodes.map((kc) => (
                            <option key={kc.code} value={kc.code}>{kc.label}</option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>
                )}

                {(activeKind === "tgl" || activeKind === "mt") && (
                  <div className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="text-[var(--text-secondary)]">
                        {activeKind === "mt" ? "Порог удержания (Tap → Hold)" : "Задержка фиксации"}
                      </span>
                      <span className="font-mono font-semibold">{delayMs} мс</span>
                    </div>
                    <input
                      type="range"
                      min={50}
                      max={1000}
                      step={10}
                      value={delayMs}
                      onChange={(e) => setDelayMs(Number(e.target.value))}
                      className="aula-slider"
                    />
                  </div>
                )}

                {activeKind === "mpt" && (
                  <div className="space-y-1.5">
                    {mptPoints.map((pt, idx) => {
                      const ptMm = unitsToMm(pt.distance, precision);
                      return (
                        <div
                          key={idx}
                          className="px-2.5 py-2 rounded-xl bg-[var(--bg-surface-2)] border border-[var(--border-subtle)] flex items-center gap-2.5"
                        >
                          <span className="text-[11px] font-bold text-amber-400 shrink-0 w-12">
                            Точка {idx + 1}
                          </span>
                          <select
                            value={pt.keycode}
                            onChange={(e) => {
                              const next = [...mptPoints];
                              next[idx] = { ...pt, keycode: Number(e.target.value) };
                              setMptPoints(next);
                            }}
                            className="h-7 w-28 shrink-0 px-2 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-strong)] text-xs font-medium"
                          >
                            {basicKeycodes.map((kc) => (
                              <option key={kc.code} value={kc.code}>{kc.label}</option>
                            ))}
                          </select>
                          <input
                            type="range"
                            min={0.1}
                            max={3.4}
                            step={0.1}
                            value={ptMm}
                            onChange={(e) => {
                              const curDepths = mptPoints.map((p) => unitsToMm(p.distance, precision));
                              const updatedDepths = updateOrderedMptDepths(
                                curDepths,
                                idx,
                                Number(e.target.value)
                              );
                              setMptPoints(
                                mptPoints.map((p, i) => ({
                                  ...p,
                                  distance: mmToUnits(updatedDepths[i], precision),
                                }))
                              );
                            }}
                            className="aula-slider flex-1"
                          />
                          <span className="font-mono text-xs font-bold text-amber-400 shrink-0 w-12 text-right">
                            {ptMm.toFixed(1)} мм
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}

                {activeKind === "dks" && (
                  <div className="space-y-2.5 text-xs">
                    <div className="grid grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <div className="flex justify-between">
                          <span className="text-[var(--text-secondary)]">Мелкий порог (↓1 / ↑2)</span>
                          <span className="font-mono font-semibold">{dksShallowMm.toFixed(1)} мм</span>
                        </div>
                        <input
                          type="range"
                          min={0.2}
                          max={2.0}
                          step={0.1}
                          value={dksShallowMm}
                          onChange={(e) => {
                            const v = Number(e.target.value);
                            setDksShallowMm(v);
                            if (dksDeepMm <= v + 0.3) setDksDeepMm(Math.min(3.4, Number((v + 0.4).toFixed(1))));
                          }}
                          className="aula-slider"
                        />
                      </div>
                      <div className="space-y-1">
                        <div className="flex justify-between">
                          <span className="text-[var(--text-secondary)]">Глубокий порог (↓2 / ↑1)</span>
                          <span className="font-mono font-semibold">{dksDeepMm.toFixed(1)} мм</span>
                        </div>
                        <input
                          type="range"
                          min={1.0}
                          max={3.4}
                          step={0.1}
                          value={dksDeepMm}
                          onChange={(e) => {
                            const v = Number(e.target.value);
                            setDksDeepMm(Math.max(dksShallowMm + 0.3, v));
                          }}
                          className="aula-slider"
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      {dksActions.map((act, idx) => (
                        <div
                          key={idx}
                          className="flex flex-wrap items-center gap-1.5 p-2 rounded-xl bg-[var(--bg-surface-2)] border border-[var(--border-subtle)]"
                        >
                          <select
                            value={act.keycode}
                            onChange={(e) => {
                              const next = [...dksActions];
                              next[idx] = { ...act, keycode: Number(e.target.value) };
                              setDksActions(next);
                            }}
                            className="flex-1 min-w-[110px] h-8 px-2 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-strong)] text-xs"
                          >
                            {basicKeycodes.map((kc) => (
                              <option key={kc.code} value={kc.code}>{kc.label}</option>
                            ))}
                          </select>
                          {[
                            { lbl: "↓1", tip: "Активна на мелком нажатии" },
                            { lbl: "↓2", tip: "Активна при нажатии до упора" },
                            { lbl: "↑1", tip: "Активна при начале отпускания" },
                            { lbl: "↑2", tip: "Активна при полном отпускании" },
                          ].map((st, sIdx) => {
                            const flags = dksSetsToStageFlags(act.sets);
                            const isStageOn = flags[sIdx];
                            return (
                              <button
                                key={st.lbl}
                                type="button"
                                title={st.tip}
                                onClick={() => {
                                  const next = [...dksActions];
                                  const nextFlags: [boolean, boolean, boolean, boolean] = [...flags];
                                  nextFlags[sIdx] = !nextFlags[sIdx];
                                  next[idx] = { ...act, sets: stageFlagsToDksSets(nextFlags) };
                                  setDksActions(next);
                                }}
                                className={`px-2 py-1 rounded-md text-[11px] font-mono border cursor-pointer ${
                                  isStageOn
                                    ? "bg-violet-500 text-white border-transparent font-bold"
                                    : "bg-[var(--bg-surface)] text-[var(--text-muted)] border-[var(--border-subtle)]"
                                }`}
                              >
                                {st.lbl}
                              </button>
                            );
                          })}
                          {dksActions.length > 1 && (
                            <button
                              type="button"
                              onClick={() => setDksActions(dksActions.filter((_, i) => i !== idx))}
                              className="p-1 text-[var(--text-muted)] hover:text-[var(--danger)] cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      ))}
                      {dksActions.length < 4 && (
                        <button
                          type="button"
                          onClick={() =>
                            setDksActions([...dksActions, { keycode: 0x0000002c, sets: [0, 0, 1, 0] }])
                          }
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--accent)] hover:underline cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          Добавить действие ({dksActions.length}/4)
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="flex items-center justify-between gap-2 pt-3 border-t border-[var(--border-subtle)]">
            {activeKind === "socd" && socdK1 === socdK2 ? (
              <span className="text-xs text-[var(--danger)]">Выберите две разные клавиши</span>
            ) : (
              <span />
            )}
            <button
              type="button"
              disabled={activeKind === "socd" && socdK1 === socdK2}
              onClick={handleSave}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-[var(--accent)] to-[var(--accent-2)] text-white text-xs font-semibold disabled:opacity-40 cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
              Сохранить на клавиатуру
            </button>
          </div>
        </div>

        {/* RIGHT: Live Interactive Playground */}
        <div className="lg:col-span-6">
          <LivePlayground
            kind={activeKind}
            socdKey1Label={keyLabel(socdK1)}
            socdKey2Label={keyLabel(socdK2)}
            socdMode={socdMode}
            hardwareSocdActive={hardwareSocdActive}
            targetKeyLabel={keyLabel(targetPos)}
            tapLabel={codeLabel(activeKind === "mt" ? mtTapCode : activeKind === "tgl" ? tglCode : endCode)}
            holdLabel={codeLabel(mtHoldCode)}
            delayMs={delayMs}
            mptItems={mptPoints.map((pt) => ({
              label: codeLabel(pt.keycode),
              mm: unitsToMm(pt.distance, precision),
            }))}
            dksShallowMm={dksShallowMm}
            dksDeepMm={dksDeepMm}
            dksItems={dksActions.map((a) => ({
              label: codeLabel(a.keycode),
              sets: a.sets,
            }))}
          />
        </div>
      </div>

      {/* 3. Compact Active Configured Functions Strip */}
      <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-3.5 space-y-2.5">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
            Активные функции ({state.advanced_keys.length})
          </h3>
        </div>

        {state.advanced_keys.length === 0 ? (
          <div className="p-4 rounded-xl bg-[var(--bg-surface-2)] text-center text-xs text-[var(--text-muted)]">
            Пока ничего не настроено. Выберите функцию выше, проверьте её в интерактивном тесте и нажмите «Сохранить на клавиатуру».
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {state.advanced_keys.map((adv, idx) => {
              const feat = FEATURES.find((f) => f.id === adv.type)!;
              const deleteTargets = adv.type === "socd" ? [...adv.keys] : [adv.pos];
              return (
                <div
                  key={idx}
                  title="Нажмите, чтобы изменить параметры"
                  onClick={() => loadExistingIntoEditor(adv)}
                  className="p-2.5 rounded-xl bg-[var(--bg-surface-2)] border border-[var(--border-subtle)] hover:border-[var(--accent)] flex items-center justify-between gap-2.5 cursor-pointer transition-all"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="px-2 py-0.5 rounded-md text-[10px] font-bold text-white shrink-0"
                      style={{ backgroundColor: feat.color }}
                    >
                      {feat.short}
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold truncate">
                        {adv.type === "socd" && `${keyLabel(adv.keys[0])} ↔ ${keyLabel(adv.keys[1])}`}
                        {adv.type === "tgl" && `${keyLabel(adv.pos)} → ${codeLabel(adv.keycode)}`}
                        {adv.type === "end" && `${keyLabel(adv.pos)} ↑ ${codeLabel(adv.keycode)}`}
                        {adv.type === "mt" &&
                          `${keyLabel(adv.pos)}: ${codeLabel(adv.tap_keycode)} / ${codeLabel(adv.hold_keycode)}`}
                        {adv.type === "mpt" && `${keyLabel(adv.pos)}: ${adv.points.length} точки`}
                        {adv.type === "dks" && `${keyLabel(adv.pos)}: ${adv.actions.length} действий`}
                      </div>
                      <div className="text-[10.5px] text-[var(--text-muted)] truncate">
                        {adv.type === "socd"
                          ? SOCD_OPTIONS.find((o) => o.value === adv.mode)?.label
                          : feat.name}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteAdvKey(deleteTargets);
                    }}
                    title="Удалить функцию"
                    className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--danger)] hover:bg-[var(--danger-soft)] cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
