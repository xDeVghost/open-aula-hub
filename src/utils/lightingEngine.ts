import { KeyDef, KeyFullState, MainLightConfig, Rgb, SideLightConfig } from "../types";
import {
  ALWAYS_RAINBOW_MAIN_MODES,
  ALWAYS_RAINBOW_SIDE_MODES,
  DEFAULT_VISIBLE_RGB,
  isBlackRgb,
} from "../constants";

export interface ReactivePulse {
  pos: number;
  x: number;
  y: number;
  row: number;
  startedAt: number; // seconds
  hue?: number;
}

// 7 classic AULA hardware RGB cycle hues (Red, Orange, Yellow, Green, Cyan, Blue, Magenta)
const BREATH_CYCLE_HUES = [0, 32, 58, 125, 185, 228, 290];

function hsvToRgb(hDeg: number, s: number, v: number): Rgb {
  const h = ((hDeg % 360) + 360) % 360;
  const clampedS = Math.max(0, Math.min(1, s));
  const clampedV = Math.max(0, Math.min(1, v));
  const c = clampedV * clampedS;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = clampedV - c;
  let r = 0,
    g = 0,
    b = 0;
  if (h < 60) [r, g, b] = [c, x, 0];
  else if (h < 120) [r, g, b] = [x, c, 0];
  else if (h < 180) [r, g, b] = [0, c, x];
  else if (h < 240) [r, g, b] = [0, x, c];
  else if (h < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  return {
    r: Math.round((r + m) * 255),
    g: Math.round((g + m) * 255),
    b: Math.round((b + m) * 255),
  };
}

/**
 * Scales RGB while strictly preserving the exact R:G:B chromaticity ratio.
 */
function scaleRgb(c: Rgb, k: number): Rgb {
  const f = Math.max(0, Math.min(1, k));
  return {
    r: Math.round(Math.max(0, Math.min(255, c.r)) * f),
    g: Math.round(Math.max(0, Math.min(255, c.g)) * f),
    b: Math.round(Math.max(0, Math.min(255, c.b)) * f),
  };
}

function hash01(n: number): number {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

/**
 * Perceptual brightness curve matching physical RGB LEDs on a dark keyboard plate:
 * - brightness = 0 => strictly off (0.0)
 * - 50% hardware PWM (10/20 main, 2/4 side) => ~0.85 so pure colors (#FFFFFF, #FFE600) stay true & vivid
 * - 80% hardware PWM (16/20 main) => ~0.95
 * - 100% hardware PWM (20/20 main, 4/4 side) => 1.00 (exact pure RGB)
 */
export function perceptualBrightness(level: number, maxLevel: number): number {
  if (level <= 0 || maxLevel <= 0) return 0;
  const norm = Math.max(0, Math.min(1, level / maxLevel));
  return Math.pow(norm, 0.24);
}

/**
 * Computes per-key custom RGB colors respecting power-off (mode === 0) and brightness (0..20).
 */
export function computeCustomLightingFrame(
  layout: KeyDef[],
  keysState: KeyFullState[],
  cfg: MainLightConfig
): Map<number, Rgb> {
  const out = new Map<number, Rgb>();
  if (layout.length === 0) return out;
  const visBri = perceptualBrightness(cfg.brightness, 20);
  if (cfg.mode === 0 || visBri <= 0.001) {
    for (const k of layout) out.set(k.pos, { r: 0, g: 0, b: 0 });
    return out;
  }
  const customMap = new Map<number, Rgb>();
  keysState.forEach((ks) => customMap.set(ks.pos, ks.color));
  for (const k of layout) {
    const c = customMap.get(k.pos) ?? { r: 0, g: 0, b: 0 };
    out.set(k.pos, scaleRgb(c, visBri));
  }
  return out;
}

/**
 * Computes real-time per-key RGB colors for all 20 AULA HERO 68 HE main lighting modes.
 * Mode IDs match the exact official `Aula Hub` (`app.asar` `TO` enum):
 *  0=Off, 1=SteadyMode, 2=BreathingMode, 3=DreamRainbow, 4=InstantTrigger,
 *  5=WalkingInRain, 6=RainbowWheel, 7=RippleEffect, 8=StarryNight, 9=SnowTrail,
 *  10=EndlessFlow, 11=FollowingWaves, 12=ShadowFollowing, 13=LightWave,
 *  14=LeftRightScan, 15=SpinningWindmill, 16=ColorfulWaterfall,
 *  17=BlossomProsperity, 18=SpinningStorm, 19=CustomMode.
 */
export function computeMainLightingFrame(
  layout: KeyDef[],
  widthU: number,
  heightU: number,
  keysState: KeyFullState[],
  cfg: MainLightConfig,
  timeSec: number,
  pulses: ReactivePulse[]
): Map<number, Rgb> {
  const out = new Map<number, Rgb>();
  if (layout.length === 0) return out;

  const safeWidth = Math.max(1, widthU);
  const safeHeight = Math.max(1, heightU);
  const visBri = perceptualBrightness(cfg.brightness, 20);

  if (cfg.mode === 0 || visBri <= 0.001) {
    for (const k of layout) out.set(k.pos, { r: 0, g: 0, b: 0 });
    return out;
  }

  // Per-key custom mode (19)
  if (cfg.mode === 19) {
    return computeCustomLightingFrame(layout, keysState, cfg);
  }

  // Hardware-locked always-rainbow modes (confirmed from official Aula Hub BZr1Gn41.js: [3, 15, 16])
  const isRainbow = cfg.mix_color || ALWAYS_RAINBOW_MAIN_MODES.has(cfg.mode);
  const singleColor = isBlackRgb(cfg.color) ? DEFAULT_VISIBLE_RGB : cfg.color;

  // Firmware speed 0..4 => distinct comfortable speeds matching hardware
  const speedMul = 0.45 + Math.max(0, Math.min(4, cfg.speed)) * 0.42; // 0.45 .. 2.13
  const safeTime = Number.isFinite(timeSec) ? Math.max(0, timeSec) : 0;
  const t = safeTime * speedMul;
  const cx = safeWidth * 0.5;
  const cy = safeHeight * 0.5;

  const sampleColor = (hueDeg: number, intensity = 1): Rgb => {
    const clamped = Math.max(0, Math.min(1, intensity));
    if (clamped <= 0.004) return { r: 0, g: 0, b: 0 };
    if (isRainbow) {
      return hsvToRgb(hueDeg, 1.0, visBri * clamped);
    }
    return scaleRgb(singleColor, visBri * clamped);
  };

  // Ambient demo pulses for reactive effects (4, 7, 9, 12) when user hasn't typed recently.
  // Emit the 3 most recent demo steps so ripples, row beams, and fades finish naturally without abrupt cutoffs.
  const hasRecentPulse = pulses.some((p) => {
    const age = safeTime - p.startedAt;
    return age >= 0 && age < 2.2;
  });
  const stepRate = 1.25;
  const demoStep = Math.floor(t * stepRate);
  const autoPulses: ReactivePulse[] = [];
  if (!hasRecentPulse) {
    for (let offset = 0; offset < 3; offset++) {
      const s = demoStep - offset;
      if (s < 0) continue;
      const idx = ((s * 17 + 19) % layout.length + layout.length) % layout.length;
      const dk = layout[idx];
      autoPulses.push({
        pos: dk.pos,
        x: dk.x + dk.w * 0.5,
        y: dk.y + dk.h * 0.5,
        row: dk.row,
        startedAt: s / (stepRate * speedMul),
        hue: ((s * 53) % 360 + 360) % 360,
      });
    }
  }
  const activePulses: ReactivePulse[] = hasRecentPulse ? pulses : autoPulses;

  for (const k of layout) {
    const kx = k.x + k.w * 0.5;
    const ky = k.y + k.h * 0.5;
    const nx = kx / safeWidth;
    const ny = ky / safeHeight;
    const dx = kx - cx;
    const dy = (ky - cy) * 1.55; // aspect compensation for circular keyboard effects
    const dist = Math.hypot(dx, dy);
    const angle = (Math.atan2(dy, dx) * 180) / Math.PI + 180; // 0..360

    let color: Rgb = { r: 0, g: 0, b: 0 };

    switch (cfg.mode) {
      case 1: // SteadyMode (常亮灯效 — Статический)
        color = sampleColor(nx * 330, 1);
        break;

      case 2: {
        // BreathingMode (呼吸模式 — Дыхание: uniform whole-keyboard breath, color changes at trough)
        const period = 3.2; // seconds at speedMul=1
        const shifted = t + period * 0.35; // start visible rather than pitch-black at t=0
        const phase = (shifted / period) * Math.PI * 2;
        const cycleIdx = Math.floor(shifted / period);
        const breath = 0.05 + 0.95 * (0.5 - 0.5 * Math.cos(phase));
        const cycleHue = BREATH_CYCLE_HUES[((cycleIdx % BREATH_CYCLE_HUES.length) + BREATH_CYCLE_HUES.length) % BREATH_CYCLE_HUES.length];
        color = sampleColor(cycleHue, breath);
        break;
      }

      case 3: // DreamRainbow (梦幻彩虹 — Радужная мечта, always multicolor whole-keyboard cycle)
        color = hsvToRgb(t * 52, 1.0, visBri);
        break;

      case 4: {
        // InstantTrigger (一触即发 — Мгновенный отклик: dark bg, pressed key flashes & fades)
        let energy = 0;
        let pulseHue = t * 90 + nx * 180;
        for (const p of activePulses) {
          if (p.pos === k.pos) {
            const age = (safeTime - p.startedAt) * (0.7 + speedMul * 0.3);
            if (age >= 0 && age < 1.15) {
              const e = Math.pow(1 - age / 1.15, 1.4);
              if (e > energy) {
                energy = e;
                if (p.hue !== undefined) pulseHue = p.hue;
              }
            }
          }
        }
        color = sampleColor(pulseHue, energy);
        break;
      }

      case 5: {
        // WalkingInRain (雨中漫步 — Прогулка под дождём: sparse raindrops falling down columns)
        const colIdx = Math.floor(kx);
        const colSeed = hash01(colIdx * 31.7 + 5.3);
        const speedCol = 2.2 + colSeed * 1.9;
        const span = safeHeight + 5.0;
        const dropY = ((t * speedCol + colSeed * span * 2) % span) - 1.5;
        const behind = dropY - ky;
        const trail = behind >= -0.35 && behind < 2.6 ? Math.max(0, 1 - Math.abs(behind) / 2.6) : 0;
        // Second staggered drop in some columns for natural density
        const colSeed2 = hash01(colIdx * 73.1 + 19.9);
        const dropY2 = ((t * (1.9 + colSeed2 * 1.6) + colSeed2 * span * 3) % span) - 1.5;
        const behind2 = dropY2 - ky;
        const trail2 = behind2 >= -0.35 && behind2 < 2.4 ? Math.max(0, 1 - Math.abs(behind2) / 2.4) : 0;
        const level = Math.max(Math.pow(trail, 1.35), Math.pow(trail2, 1.35));
        const dropHue = trail >= trail2 ? colSeed * 360 + t * 25 : colSeed2 * 360 + t * 25;
        color = sampleColor(dropHue, level);
        break;
      }

      case 6: {
        // RainbowWheel (彩虹转轮 — Радужное колесо: 360° wheel spinning around center)
        if (isRainbow) {
          color = hsvToRgb(angle - t * 135, 1.0, visBri);
        } else {
          const sweep = 0.22 + 0.78 * Math.pow(0.5 + 0.5 * Math.cos(((angle - t * 135) * Math.PI) / 180), 1.4);
          color = scaleRgb(singleColor, visBri * sweep);
        }
        break;
      }

      case 7: {
        // RippleEffect (涟漪扩散 — Круги по воде: expanding circular ring from pressed key)
        let energy = 0;
        let ringHue = 0;
        for (const p of activePulses) {
          const age = (safeTime - p.startedAt) * speedMul;
          if (age < 0 || age > 2.1) continue;
          const rDist = Math.hypot(kx - p.x, (ky - p.y) * 1.25);
          const front = age * 7.8;
          const ring = Math.exp(-Math.pow((rDist - front) / 1.15, 2));
          const fade = Math.max(0, 1 - age / 2.1);
          const e = ring * fade;
          if (e > energy) {
            energy = e;
            ringHue = (p.hue ?? 0) + rDist * 32 - t * 90;
          }
        }
        color = sampleColor(ringHue, energy);
        break;
      }

      case 8: {
        // StarryNight (繁星点点 — Звёздное небо: smooth independent twinkling stars on dark bg)
        const s1 = hash01(k.pos * 13.7 + 1.1);
        const s2 = hash01(k.pos * 41.3 + 7.7);
        const raw = Math.sin(t * (1.35 + s1 * 2.1) + s2 * Math.PI * 20);
        const twinkle = raw > 0.35 ? Math.pow((raw - 0.35) / 0.65, 2.6) : 0;
        color = sampleColor(s2 * 360 + t * 22, twinkle);
        break;
      }

      case 9: {
        // SnowTrail (踏雪无痕 — Снежный след: lit keyboard, pressed key dims & smoothly melts back)
        let dim = 0;
        for (const p of activePulses) {
          if (p.pos === k.pos) {
            const age = (safeTime - p.startedAt) * (0.7 + speedMul * 0.3);
            if (age >= 0 && age < 1.5) {
              dim = Math.max(dim, Math.pow(1 - age / 1.5, 1.3));
            }
          }
        }
        const level = Math.max(0.03, 1 - dim * 0.97);
        color = sampleColor(nx * 260 + t * 20, level);
        break;
      }

      case 10: {
        // EndlessFlow (川流不息 — Постоянный поток: vibrant counter-flowing streams across rows)
        const dir = k.row % 2 === 0 ? 1 : -1;
        const phase = nx * Math.PI * 2.4 - dir * t * 3.4;
        const band = 0.5 + 0.5 * Math.sin(phase);
        const hue = nx * 320 * dir - t * 120 + k.row * 48;
        color = isRainbow
          ? hsvToRgb(hue, 1.0, visBri * (0.72 + 0.28 * band))
          : scaleRgb(singleColor, visBri * (0.24 + 0.76 * band));
        break;
      }

      case 11: {
        // FollowingWaves (随波逐流 — Бегущие волны / Дрейф: factory default continuous rolling rainbow wave!)
        const waveCoord = nx + ny * 0.16;
        if (isRainbow) {
          // Pure continuous left-to-right full-spectrum wave across every key
          color = hsvToRgb(waveCoord * 360 - t * 125, 1.0, visBri);
        } else {
          // Smooth rolling brightness wave of chosen color left-to-right
          const wave = 0.22 + 0.78 * (0.5 + 0.5 * Math.sin(waveCoord * Math.PI * 2.2 - t * 3.6));
          color = scaleRgb(singleColor, visBri * wave);
        }
        break;
      }

      case 12: {
        // ShadowFollowing (如影随形 — След тени: reactive horizontal wave along pressed key's row)
        let energy = 0;
        let waveHue = nx * 260 - t * 110;
        for (const p of activePulses) {
          if (p.row !== k.row) continue;
          const age = (safeTime - p.startedAt) * speedMul;
          if (age < 0 || age > 1.65) continue;
          const rDist = Math.abs(kx - p.x);
          const front = age * 10.5;
          const beam = Math.exp(-Math.pow((rDist - front) / 1.45, 2));
          const fade = Math.max(0, 1 - age / 1.65);
          const e = beam * fade;
          if (e > energy) {
            energy = e;
            waveHue = (p.hue ?? 0) + rDist * 26;
          }
        }
        color = sampleColor(waveHue, energy);
        break;
      }

      case 13: {
        // LightWave (正弦光波 — Синусоида: smooth glowing sine wave ribbon moving horizontally)
        const targetY = safeHeight * 0.5 + Math.sin(nx * Math.PI * 2.4 - t * 3.2) * (safeHeight * 0.35);
        const glow = Math.exp(-Math.pow((ky - targetY) / 1.05, 2));
        color = sampleColor(nx * 320 - t * 95, Math.max(0.08, glow));
        break;
      }

      case 14: {
        // LeftRightScan (左右扫描 — Сканер: bright vertical beam sweeping left <-> right)
        const beamX = (0.5 + 0.5 * Math.sin(t * 2.2)) * safeWidth;
        const glow = Math.exp(-Math.pow((kx - beamX) / 1.85, 2));
        color = sampleColor(nx * 240 + t * 70, Math.max(0.05, glow));
        break;
      }

      case 15: {
        // SpinningWindmill (旋转风车 — Ветряная мельница, always multicolor)
        // 4 vibrant spinning rainbow blades around center without dropping gaps into muddy black
        const spinAngle = angle - t * 150;
        const bladeWave = 0.5 + 0.5 * Math.cos((spinAngle * 4 * Math.PI) / 180);
        const bladeIntensity = 0.64 + 0.36 * bladeWave;
        const bladeHue = spinAngle * 2 + dist * 10;
        color = hsvToRgb(bladeHue, 1.0, visBri * bladeIntensity);
        break;
      }

      case 16: {
        // ColorfulWaterfall (七彩瀑布 — Цветной водопад, always multicolor vertical cascade top->bottom)
        const cascade = 0.8 + 0.2 * (0.5 + 0.5 * Math.sin(ny * Math.PI * 3 - t * 4.5));
        color = hsvToRgb(ny * 320 - t * 140, 1.0, visBri * cascade);
        break;
      }

      case 17: {
        // BlossomProsperity (花开富贵 — Цветение: colorful rings blooming outward from center)
        const ringWave = 0.5 + 0.5 * Math.cos(dist * 1.15 - t * 3.4);
        color = isRainbow
          ? hsvToRgb(dist * 52 - t * 125, 1.0, visBri * (0.72 + 0.28 * ringWave))
          : scaleRgb(singleColor, visBri * (0.26 + 0.74 * ringWave));
        break;
      }

      case 18: {
        // SpinningStorm (旋转风暴 — Вихрь: swirling 2-arm spiral around center)
        const spiral = 0.5 + 0.5 * Math.sin(((angle * 2) + dist * 52 - t * 200) * (Math.PI / 180));
        color = isRainbow
          ? hsvToRgb(angle * 1.5 + dist * 42 - t * 155, 1.0, visBri * (0.58 + 0.42 * spiral))
          : scaleRgb(singleColor, visBri * (0.22 + 0.78 * Math.pow(spiral, 1.25)));
        break;
      }

      default:
        color = sampleColor(nx * 360 - t * 110, 1);
        break;
    }

    out.set(k.pos, color);
  }

  return out;
}

/**
 * Computes individual LED bead colors for the horizontal HERO 68 HE ambient lightbox bar.
 * Mode IDs match the exact official `Aula Hub` (`app.asar` `NO` enum):
 *  0=Off, 1=EndlessFlow, 2=DreamRainbow, 3=SteadyMode, 4=BreathingMode, 5=RunningHorse.
 */
export function computeSideLightSegments(
  cfg: SideLightConfig,
  timeSec: number,
  count = 28
): Rgb[] {
  const safeCount = Math.max(2, count);
  const visBri = perceptualBrightness(cfg.brightness, 4);
  if (cfg.mode === 0 || visBri <= 0.001) {
    return Array.from({ length: safeCount }, () => ({ r: 0, g: 0, b: 0 }));
  }

  const isRainbow = cfg.mix_color || ALWAYS_RAINBOW_SIDE_MODES.has(cfg.mode);
  const singleColor = isBlackRgb(cfg.color) ? DEFAULT_VISIBLE_RGB : cfg.color;
  const speedMul = 0.45 + Math.max(0, Math.min(4, cfg.speed)) * 0.48;
  const safeTime = Number.isFinite(timeSec) ? Math.max(0, timeSec) : 0;
  const t = safeTime * speedMul;
  const out: Rgb[] = [];

  for (let i = 0; i < safeCount; i++) {
    const p = i / (safeCount - 1);
    let c: Rgb;
    switch (cfg.mode) {
      case 1: // EndlessFlow (川流不息 — Постоянный поток)
        c = isRainbow
          ? hsvToRgb(p * 340 - t * 130, 1.0, visBri)
          : scaleRgb(singleColor, visBri * (0.24 + 0.76 * (0.5 + 0.5 * Math.sin(p * Math.PI * 3.0 - t * 3.8))));
        break;

      case 2: // DreamRainbow (梦幻彩虹 — Радужная мечта, always multicolor synchronous shift)
        c = hsvToRgb(t * 58, 1.0, visBri);
        break;

      case 3: // SteadyMode (常亮模式 — Статический)
        c = isRainbow
          ? hsvToRgb(p * 310, 1.0, visBri)
          : scaleRgb(singleColor, visBri);
        break;

      case 4: {
        // BreathingMode (呼吸模式 — Дыхание: uniform whole-bar breathing, color cycles at trough)
        const period = 3.0;
        const shifted = t + period * 0.35;
        const phase = (shifted / period) * Math.PI * 2;
        const cycleIdx = Math.floor(shifted / period);
        const w = 0.06 + 0.94 * (0.5 - 0.5 * Math.cos(phase));
        const hue = BREATH_CYCLE_HUES[((cycleIdx % BREATH_CYCLE_HUES.length) + BREATH_CYCLE_HUES.length) % BREATH_CYCLE_HUES.length];
        c = isRainbow ? hsvToRgb(hue, 1.0, visBri * w) : scaleRgb(singleColor, visBri * w);
        break;
      }

      case 5: {
        // RunningHorse (跑马模式 — Бегущие огни: bright marquee runner chasing along bar with glowing tail)
        const head = ((t * 0.55) % 1 + 1) % 1;
        // Circular distance behind head (tail trails behind runner)
        const behind = (head - p + 1) % 1;
        const headGlow = behind < 0.08 ? 1.0 : 0;
        const tailGlow = behind >= 0.08 && behind < 0.36 ? Math.pow(1 - (behind - 0.08) / 0.28, 1.8) : 0;
        const level = Math.max(0.05, Math.max(headGlow, tailGlow));
        c = isRainbow
          ? hsvToRgb(p * 320 - t * 140, 1.0, visBri * level)
          : scaleRgb(singleColor, visBri * level);
        break;
      }

      default:
        c = scaleRgb(singleColor, visBri);
    }
    out.push(c);
  }

  return out;
}

/**
 * Computes a horizontal CSS linear-gradient for the top RGB lightbox strip on the keyboard chassis.
 */
export function computeSideLightGradient(
  cfg: SideLightConfig,
  timeSec: number,
  angleDeg = 90
): { background: string; glow: string; opacity: number; isOff: boolean } {
  if (cfg.mode === 0 || cfg.brightness === 0) {
    return {
      background: "rgba(100,116,139,0.2)",
      glow: "none",
      opacity: 1,
      isOff: true,
    };
  }
  const bri = perceptualBrightness(cfg.brightness, 4);
  const segsRgb = computeSideLightSegments(cfg, timeSec, 12);
  const segs = segsRgb.map(
    (c, i) => `rgb(${c.r},${c.g},${c.b}) ${Math.round((i / (segsRgb.length - 1)) * 100)}%`
  );
  const glowRgb = segsRgb[Math.floor(segsRgb.length / 2)];
  return {
    background: `linear-gradient(${angleDeg}deg, ${segs.join(", ")})`,
    glow: `0 0 18px rgba(${glowRgb.r},${glowRgb.g},${glowRgb.b},${(0.45 + bri * 0.45).toFixed(2)})`,
    opacity: 1,
    isOff: false,
  };
}
