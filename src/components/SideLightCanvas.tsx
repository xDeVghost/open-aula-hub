import React, { useEffect, useMemo, useRef, useState } from "react";
import { SideLightConfig } from "../types";
import { computeSideLightSegments } from "../utils/lightingEngine";

interface SideLightCanvasProps {
  sideLight: SideLightConfig;
  deviceName?: string;
}

export const SideLightCanvas: React.FC<SideLightCanvasProps> = ({
  sideLight,
}) => {
  const startRef = useRef<number>(performance.now());
  const [animTime, setAnimTime] = useState(0);

  useEffect(() => {
    let rafId = 0;
    startRef.current = performance.now();
    let last = -100;
    const tick = (now: number) => {
      if (now - last >= 33) {
        setAnimTime(Math.max(0, (now - startRef.current) / 1000));
        last = now;
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, []);

  const segs = useMemo(
    () => computeSideLightSegments(sideLight, animTime, 28),
    [sideLight, animTime]
  );

  const isOff = sideLight.mode === 0 || sideLight.brightness === 0;

  const barGradient = useMemo(() => {
    if (isOff) return "linear-gradient(90deg, #161b26, #11151f)";
    const stops = segs.map(
      (c, i) => `rgb(${c.r},${c.g},${c.b}) ${((i / (segs.length - 1)) * 100).toFixed(1)}%`
    );
    return `linear-gradient(90deg, ${stops.join(", ")})`;
  }, [segs, isOff]);

  const haloGradient = useMemo(() => {
    if (isOff) return "none";
    const stops = segs.map(
      (c, i) => `rgba(${c.r},${c.g},${c.b},0.78) ${((i / (segs.length - 1)) * 100).toFixed(1)}%`
    );
    return `linear-gradient(90deg, ${stops.join(", ")})`;
  }, [segs, isOff]);

  return (
    <div
      className="w-full rounded-2xl border p-4 sm:p-5 relative overflow-hidden"
      style={{
        background: "linear-gradient(180deg, #111520 0%, #090c12 100%)",
        borderColor: "#242c3f",
        boxShadow: "var(--shadow-card)",
      }}
    >
      {/* Realistic horizontal RGB Lightbox / Ambient Bar miniature */}
      <div className="max-w-[820px] mx-auto py-4 flex flex-col items-center justify-center">
        <div className="relative w-full h-[132px] rounded-2xl border border-white/10 bg-gradient-to-b from-[#07090f] to-[#0f1420] flex flex-col items-center justify-center px-6 sm:px-10 shadow-inner overflow-hidden">
          {/* Ambient wall/desk glow behind the lightbox */}
          {!isOff && (
            <div
              className="pointer-events-none absolute left-6 right-6 top-1/2 -translate-y-1/2 h-24 rounded-full blur-2xl opacity-80"
              style={{ background: haloGradient }}
            />
          )}

          {/* Outer metallic housing */}
          <div className="relative w-full h-[54px] rounded-2xl bg-[#05070c] border border-white/15 p-2 shadow-[0_12px_32px_rgba(0,0,0,0.65)] flex items-center">
            {/* Translucent LED diffuser rectangle */}
            <div
              className="relative w-full h-full rounded-xl overflow-hidden flex items-center justify-around px-2 border border-white/20"
              style={{
                background: barGradient,
                boxShadow: isOff
                  ? "inset 0 2px 6px rgba(0,0,0,0.65)"
                  : "0 0 24px rgba(255,255,255,0.18), inset 0 2px 6px rgba(255,255,255,0.28), inset 0 -2px 6px rgba(0,0,0,0.25)",
              }}
            >
              {/* Individual LED diode highlights inside the diffuser */}
              {segs.map((c, idx) => {
                const peak = Math.max(c.r, c.g, c.b);
                const lit = !isOff && peak > 6;
                return (
                  <span
                    key={idx}
                    className="h-2.5 w-2.5 rounded-full"
                    style={{
                      backgroundColor: lit
                        ? `rgb(${Math.min(255, c.r + 75)},${Math.min(255, c.g + 75)},${Math.min(255, c.b + 75)})`
                        : "rgba(148,163,184,0.14)",
                      boxShadow: lit ? `0 0 8px rgb(${c.r},${c.g},${c.b})` : "none",
                    }}
                  />
                );
              })}
              {/* Subtle glass sheen */}
              <div className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/25 to-transparent" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
