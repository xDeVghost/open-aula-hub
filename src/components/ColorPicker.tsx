import React, { useEffect, useState } from "react";
import { Rgb } from "../types";
import { COLOR_PRESETS, hexToRgb, rgbToHex } from "../constants";

interface ColorPickerProps {
  color: Rgb;
  onChange: (color: Rgb) => void;
  disabled?: boolean;
}

export const ColorPicker: React.FC<ColorPickerProps> = ({
  color,
  onChange,
  disabled = false,
}) => {
  const [hex, setHex] = useState(() => rgbToHex(color));

  useEffect(() => {
    setHex(rgbToHex(color));
  }, [color.r, color.g, color.b]);

  const handleHexInput = (val: string) => {
    setHex(val.toUpperCase());
    if (/^#?[0-9A-Fa-f]{6}$/.test(val.trim())) {
      onChange(hexToRgb(val));
    }
  };

  return (
    <div className={`space-y-3 ${disabled ? "opacity-45 pointer-events-none" : ""}`}>
      <div className="flex items-center gap-3">
        <label className="relative h-10 w-14 shrink-0 cursor-pointer rounded-xl overflow-hidden border border-[var(--border-strong)] shadow-inner">
          <input
            type="color"
            value={rgbToHex(color)}
            onChange={(e) => onChange(hexToRgb(e.target.value))}
            className="absolute -inset-2 w-[calc(100%+16px)] h-[calc(100%+16px)] cursor-pointer border-0 p-0"
          />
        </label>
        <div className="flex-1 flex items-center gap-2">
          <div className="flex-1">
            <span className="block text-[10px] uppercase tracking-wider text-[var(--text-muted)] mb-0.5">
              HEX
            </span>
            <input
              type="text"
              value={hex}
              onChange={(e) => handleHexInput(e.target.value)}
              className="w-full h-8 px-2.5 rounded-lg bg-[var(--bg-surface-2)] border border-[var(--border-subtle)] text-xs font-mono text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
            />
          </div>
          {(["r", "g", "b"] as const).map((ch) => (
            <div key={ch} className="w-13">
              <span className="block text-[10px] uppercase tracking-wider text-[var(--text-muted)] mb-0.5">
                {ch.toUpperCase()}
              </span>
              <input
                type="number"
                min={0}
                max={255}
                value={color[ch]}
                onChange={(e) => {
                  const v = Math.max(0, Math.min(255, Number(e.target.value) || 0));
                  onChange({ ...color, [ch]: v });
                }}
                className="w-full h-8 px-1.5 rounded-lg bg-[var(--bg-surface-2)] border border-[var(--border-subtle)] text-xs font-mono text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
              />
            </div>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {COLOR_PRESETS.map((preset) => {
          const active = rgbToHex(color) === preset.toUpperCase();
          return (
            <button
              key={preset}
              type="button"
              onClick={() => onChange(hexToRgb(preset))}
              title={preset}
              className={`h-6 w-6 rounded-full border transition-transform hover:scale-110 cursor-pointer ${
                active
                  ? "border-white ring-2 ring-[var(--accent)] scale-110"
                  : "border-black/25"
              }`}
              style={{ backgroundColor: preset }}
            />
          );
        })}
      </div>
    </div>
  );
};
