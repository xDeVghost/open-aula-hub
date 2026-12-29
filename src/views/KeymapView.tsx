import React, { useMemo, useState } from "react";
import { RotateCcw, Search, Ban, Info, ArrowRight } from "lucide-react";
import {
  KeyBindingValue,
  KeyDef,
  KeyMapping,
  KeycodeCategory,
  KeycodeInfo,
  KeyboardState,
  MacroDef,
  MacroMode,
} from "../types";

interface KeymapViewProps {
  state: KeyboardState;
  layout: KeyDef[];
  keycodes: KeycodeInfo[];
  macros: MacroDef[];
  activeLayer: number;
  onLayerChange: (layer: number) => void;
  selectedPositions: number[];
  onBindKeys: (layer: number, mappings: KeyMapping[]) => void;
  onResetLayer: (layer: number) => void;
  initialCategory?: KeycodeCategory | "macro";
}

const CATEGORIES: Array<{ id: KeycodeCategory | "macro"; label: string }> = [
  { id: "basic", label: "Клавиатура" },
  { id: "modifier", label: "Модификаторы и Fn" },
  { id: "multimedia", label: "Мультимедиа" },
  { id: "system", label: "Система" },
  { id: "combination", label: "Комбинации" },
  { id: "mouse", label: "Мышь" },
  { id: "macro", label: "Макросы" },
];

export const KeymapView: React.FC<KeymapViewProps> = ({
  state,
  layout,
  keycodes,
  macros,
  activeLayer,
  onLayerChange,
  selectedPositions,
  onBindKeys,
  onResetLayer,
  initialCategory = "basic",
}) => {
  const [category, setCategory] = useState<KeycodeCategory | "macro">(initialCategory);
  const [search, setSearch] = useState("");
  const [macroMode, setMacroMode] = useState<MacroMode>("hold");
  const [macroCount, setMacroCount] = useState(1);

  const selectedPos = selectedPositions[0] ?? null;
  const selectedDef = selectedPos !== null ? layout.find((k) => k.pos === selectedPos) : null;
  const selectedState = selectedPos !== null ? state.keys.find((k) => k.pos === selectedPos) : null;

  const currentLabel = useMemo(() => {
    if (!selectedState) return "";
    const b = selectedState.layer_bindings[activeLayer];
    if (b.kind === "macro") return `Макрос: ${macros[b.macro_idx]?.name ?? `#${b.macro_idx + 1}`}`;
    return keycodes.find((k) => k.code === b.code)?.label ?? `0x${b.code.toString(16)}`;
  }, [selectedState, activeLayer, keycodes, macros]);

  const filteredKeycodes = useMemo(() => {
    const q = search.trim().toLowerCase();
    return keycodes.filter((kc) => {
      if (q) return kc.label.toLowerCase().includes(q) || kc.short_label.toLowerCase().includes(q);
      if (category === "modifier") return kc.category === "modifier" || kc.category === "layer";
      return kc.category === category;
    });
  }, [keycodes, category, search]);

  const applyBinding = (value: KeyBindingValue) => {
    if (selectedPositions.length === 0) return;
    onBindKeys(activeLayer, selectedPositions.map((pos) => ({ pos, value })));
  };

  return (
    <div className="space-y-3">
      {/* Clear explanation banner */}
      <div className="rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-4 py-2.5 flex items-start gap-2.5 text-xs text-[var(--text-secondary)]">
        <Info className="w-4 h-4 text-[var(--accent)] shrink-0 mt-0.5" />
        <span>
          Здесь можно заменить действие любой клавиши.{" "}
          <strong className="text-[var(--text-primary)]">Основной слой</strong> — обычное нажатие;{" "}
          <strong className="text-[var(--text-primary)]">Слой Fn</strong> — при удержании клавиши <code className="px-1 rounded bg-[var(--bg-surface-2)]">Fn</code> (удобно для F1–F12 и громкости);{" "}
          <strong className="text-[var(--text-primary)]">Слой Fn1</strong> — дополнительный запасной слой.
        </span>
      </div>

      {/* Layer Switcher + Selected Key Info */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-4 py-2.5">
        <div className="flex items-center gap-1.5">
          {[
            { id: 0, label: "Основной (Win)" },
            { id: 1, label: "Слой Fn" },
            { id: 2, label: "Слой Fn1" },
          ].map((l) => (
            <button
              key={l.id}
              type="button"
              onClick={() => onLayerChange(l.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all cursor-pointer ${
                activeLayer === l.id
                  ? "bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--accent)]"
                  : "bg-[var(--bg-surface-2)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              {l.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-3 text-xs">
          {selectedDef ? (
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[var(--bg-surface-2)] border border-[var(--border-strong)]">
              <span className="font-bold text-[var(--accent)]">{selectedDef.label}</span>
              <ArrowRight className="w-3 h-3 text-[var(--text-muted)]" />
              <span>{currentLabel}</span>
            </div>
          ) : (
            <span className="text-[var(--text-muted)]">Кликните по клавише на схеме выше</span>
          )}
          <button
            type="button"
            onClick={() => onResetLayer(activeLayer)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--bg-surface-2)] border border-[var(--border-subtle)] hover:border-[var(--warning)] font-medium cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Сбросить слой
          </button>
        </div>
      </div>

      {/* Picker */}
      <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1.5">
            {CATEGORIES.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => {
                  setCategory(c.id);
                  setSearch("");
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-all cursor-pointer ${
                  category === c.id && !search
                    ? "bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--accent)]"
                    : "bg-[var(--bg-surface-2)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                {c.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Поиск клавиши..."
                className="h-8 pl-8 pr-3 w-44 rounded-lg bg-[var(--bg-surface-2)] border border-[var(--border-subtle)] text-xs focus:outline-none focus:border-[var(--accent)]"
              />
            </div>
            <button
              type="button"
              disabled={selectedPos === null}
              onClick={() => applyBinding({ kind: "keycode", code: 0 })}
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-[var(--danger-soft)] border border-[var(--danger)]/30 text-[var(--danger)] text-xs font-semibold disabled:opacity-40 cursor-pointer"
            >
              <Ban className="w-3.5 h-3.5" />
              Отключить
            </button>
          </div>
        </div>

        {category === "macro" && !search ? (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-4 text-xs">
              <span className="text-[var(--text-secondary)]">Режим запуска:</span>
              {(
                [
                  { id: "hold", label: "Один раз / пока удерживается" },
                  { id: "toggle", label: "Цикл до повторного нажатия" },
                  { id: "repeat", label: "Повторить N раз" },
                ] as const
              ).map((m) => (
                <label key={m.id} className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input type="radio" checked={macroMode === m.id} onChange={() => setMacroMode(m.id)} />
                  <span>{m.label}</span>
                </label>
              ))}
              {macroMode === "repeat" && (
                <input
                  type="number"
                  min={1}
                  max={255}
                  value={macroCount}
                  onChange={(e) => setMacroCount(Math.max(1, Math.min(255, Number(e.target.value) || 1)))}
                  className="w-16 h-7 px-2 rounded-lg bg-[var(--bg-surface-2)] border border-[var(--border-strong)] font-mono text-xs"
                />
              )}
            </div>
            {macros.length === 0 ? (
              <div className="p-6 rounded-xl bg-[var(--bg-surface-2)] text-center text-xs text-[var(--text-muted)]">
                Макросы ещё не созданы. Откройте раздел «Макросы» и создайте свой первый макрос.
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {macros.map((m, idx) => (
                  <button
                    key={idx}
                    type="button"
                    disabled={selectedPos === null}
                    onClick={() =>
                      applyBinding({
                        kind: "macro",
                        macro_idx: idx,
                        mode: macroMode,
                        count: macroMode === "repeat" ? macroCount : 1,
                      })
                    }
                    className="p-3 rounded-xl bg-[var(--bg-surface-2)] border border-[var(--border-subtle)] hover:border-[var(--accent)] text-left disabled:opacity-40 cursor-pointer"
                  >
                    <div className="text-xs font-semibold">{m.name}</div>
                    <div className="text-[11px] text-[var(--text-muted)] mt-0.5">Шагов: {m.steps.length}</div>
                  </button>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-3 sm:grid-cols-6 lg:grid-cols-8 gap-2 max-h-48 overflow-y-auto pr-1">
            {filteredKeycodes.map((kc) => (
              <button
                key={kc.code}
                type="button"
                disabled={selectedPos === null}
                onClick={() => applyBinding({ kind: "keycode", code: kc.code })}
                title={kc.label}
                className="px-2 py-2 rounded-xl bg-[var(--bg-surface-2)] border border-[var(--border-subtle)] hover:border-[var(--accent)] hover:bg-[var(--accent-soft)] text-center transition-all disabled:opacity-40 cursor-pointer"
              >
                <div className="text-xs font-semibold truncate">{kc.short_label}</div>
                {kc.label !== kc.short_label && (
                  <div className="text-[10px] text-[var(--text-muted)] truncate mt-0.5">{kc.label}</div>
                )}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
