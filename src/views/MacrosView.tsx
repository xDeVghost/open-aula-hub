import React, { useEffect, useRef, useState } from "react";
import { Circle, Plus, Save, Square, Trash2, ArrowDown, ArrowUp, Info, Link2 } from "lucide-react";
import { MacroDef, MacroStep } from "../types";

interface MacrosViewProps {
  macros: MacroDef[];
  macroScancodes: string[];
  onSaveMacros: (next: MacroDef[], syncToDevice: boolean) => void;
  onAssignMacroShortcut: () => void;
}

const TEMPLATES: MacroDef[] = [
  {
    name: "Диспетчер задач",
    steps: [
      { name: "ControlLeft", is_up: false, duration_ms: 20 },
      { name: "ShiftLeft", is_up: false, duration_ms: 20 },
      { name: "Escape", is_up: false, duration_ms: 30 },
      { name: "Escape", is_up: true, duration_ms: 20 },
      { name: "ShiftLeft", is_up: true, duration_ms: 20 },
      { name: "ControlLeft", is_up: true, duration_ms: 10 },
    ],
  },
  {
    name: "Быстрое «gg» в чат",
    steps: [
      { name: "Enter", is_up: false, duration_ms: 30 },
      { name: "Enter", is_up: true, duration_ms: 40 },
      { name: "KeyG", is_up: false, duration_ms: 30 },
      { name: "KeyG", is_up: true, duration_ms: 30 },
      { name: "KeyG", is_up: false, duration_ms: 30 },
      { name: "KeyG", is_up: true, duration_ms: 40 },
      { name: "Enter", is_up: false, duration_ms: 30 },
      { name: "Enter", is_up: true, duration_ms: 10 },
    ],
  },
  {
    name: "Двойной прыжок",
    steps: [
      { name: "Space", is_up: false, duration_ms: 40 },
      { name: "Space", is_up: true, duration_ms: 120 },
      { name: "Space", is_up: false, duration_ms: 40 },
      { name: "Space", is_up: true, duration_ms: 10 },
    ],
  },
];

export const MacrosView: React.FC<MacrosViewProps> = ({
  macros,
  macroScancodes,
  onSaveMacros,
  onAssignMacroShortcut,
}) => {
  const [selectedIdx, setSelectedIdx] = useState<number>(0);
  const [recording, setRecording] = useState(false);
  const [newName, setNewName] = useState("");
  const lastEventTime = useRef<number>(0);

  const active = macros[selectedIdx] ?? null;

  useEffect(() => {
    if (!recording || !active) return;

    const handleKey = (e: KeyboardEvent, isUp: boolean) => {
      if (e.repeat) return;
      e.preventDefault();
      if (!macroScancodes.includes(e.code)) return;
      const now = performance.now();
      const dur = lastEventTime.current ? Math.min(5000, Math.round(now - lastEventTime.current)) : 20;
      lastEventTime.current = now;
      const nextStep: MacroStep = { name: e.code, is_up: isUp, duration_ms: dur };
      const copy = macros.map((m, i) =>
        i === selectedIdx ? { ...m, steps: [...m.steps, nextStep] } : m
      );
      onSaveMacros(copy, false);
    };

    const onDown = (e: KeyboardEvent) => handleKey(e, false);
    const onUp = (e: KeyboardEvent) => handleKey(e, true);
    window.addEventListener("keydown", onDown);
    window.addEventListener("keyup", onUp);
    return () => {
      window.removeEventListener("keydown", onDown);
      window.removeEventListener("keyup", onUp);
    };
  }, [recording, active, macros, selectedIdx, macroScancodes, onSaveMacros]);

  const handleCreate = (template?: MacroDef) => {
    const def: MacroDef = template
      ? { name: template.name, steps: template.steps.map((s) => ({ ...s })) }
      : { name: newName.trim() || `Макрос ${macros.length + 1}`, steps: [] };
    const next = [...macros, def];
    onSaveMacros(next, false);
    setSelectedIdx(next.length - 1);
    setNewName("");
  };

  const handleDelete = (idx: number) => {
    const next = macros.filter((_, i) => i !== idx);
    onSaveMacros(next, true);
    setSelectedIdx(Math.max(0, idx - 1));
  };

  const updateStep = (stepIdx: number, patch: Partial<MacroStep>) => {
    if (!active) return;
    const next = macros.map((m, i) =>
      i === selectedIdx
        ? { ...m, steps: m.steps.map((s, si) => (si === stepIdx ? { ...s, ...patch } : s)) }
        : m
    );
    onSaveMacros(next, false);
  };

  const removeStep = (stepIdx: number) => {
    if (!active) return;
    const next = macros.map((m, i) =>
      i === selectedIdx ? { ...m, steps: m.steps.filter((_, si) => si !== stepIdx) } : m
    );
    onSaveMacros(next, false);
  };

  return (
    <div className="space-y-4">
      {/* Clear explainer */}
      <div className="rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-4 py-3 flex items-start justify-between gap-4 text-xs text-[var(--text-secondary)]">
        <div className="flex items-start gap-2.5">
          <Info className="w-4 h-4 text-[var(--accent)] shrink-0 mt-0.5" />
          <div>
            <strong className="text-[var(--text-primary)]">Зачем нужны макросы?</strong> Это запись
            последовательности нажатий клавиш, которая воспроизводится <strong>одним нажатием</strong>.
            После сохранения нажмите «Назначить на клавишу», чтобы привязать макрос в разделе «Клавиши и слои».
          </div>
        </div>
        <button
          type="button"
          onClick={onAssignMacroShortcut}
          className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--accent-soft)] text-[var(--accent)] font-semibold cursor-pointer"
        >
          <Link2 className="w-3.5 h-3.5" />
          Назначить на клавишу
        </button>
      </div>

      {/* Starter templates */}
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="text-[var(--text-muted)]">Готовые примеры:</span>
        {TEMPLATES.map((tpl) => (
          <button
            key={tpl.name}
            type="button"
            onClick={() => handleCreate(tpl)}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] hover:border-[var(--accent)] font-medium cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5 text-[var(--accent)]" />
            {tpl.name}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="xl:col-span-4 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-4 space-y-3">
          <h3 className="text-sm font-semibold">Мои макросы</h3>
          <div className="flex gap-2">
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Название макроса"
              className="flex-1 h-9 px-3 rounded-lg bg-[var(--bg-surface-2)] border border-[var(--border-subtle)] text-xs focus:outline-none focus:border-[var(--accent)]"
            />
            <button
              type="button"
              onClick={() => handleCreate()}
              className="inline-flex items-center gap-1 px-3 h-9 rounded-lg bg-[var(--accent-soft)] border border-[var(--accent)]/40 text-[var(--accent)] text-xs font-semibold cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Создать
            </button>
          </div>

          <div className="space-y-1.5 max-h-[340px] overflow-y-auto">
            {macros.length === 0 ? (
              <div className="p-6 text-center text-xs text-[var(--text-muted)] bg-[var(--bg-surface-2)] rounded-xl">
                Пусто. Создайте свой или выберите готовый пример выше.
              </div>
            ) : (
              macros.map((m, idx) => (
                <div
                  key={idx}
                  onClick={() => setSelectedIdx(idx)}
                  className={`p-3 rounded-xl border flex items-center justify-between cursor-pointer transition-all ${
                    selectedIdx === idx
                      ? "bg-[var(--accent-soft)] border-[var(--accent)]"
                      : "bg-[var(--bg-surface-2)] border-[var(--border-subtle)] hover:border-[var(--border-strong)]"
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold truncate">{m.name}</div>
                    <div className="text-[11px] text-[var(--text-muted)]">Событий: {m.steps.length}</div>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDelete(idx);
                    }}
                    className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--danger)] cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="xl:col-span-8 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-4 space-y-4">
          {!active ? (
            <div className="p-12 text-center text-xs text-[var(--text-muted)]">
              Выберите или создайте макрос слева для редактирования.
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <input
                  type="text"
                  value={active.name}
                  onChange={(e) => {
                    const next = macros.map((m, i) =>
                      i === selectedIdx ? { ...m, name: e.target.value } : m
                    );
                    onSaveMacros(next, false);
                  }}
                  className="h-9 px-3 rounded-lg bg-[var(--bg-surface-2)] border border-[var(--border-strong)] text-sm font-semibold focus:outline-none focus:border-[var(--accent)]"
                />
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      lastEventTime.current = 0;
                      setRecording((r) => !r);
                    }}
                    className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold border cursor-pointer ${
                      recording
                        ? "bg-[var(--danger)] border-transparent text-white animate-pulse"
                        : "bg-[var(--bg-surface-2)] border-[var(--border-strong)] hover:border-[var(--danger)]"
                    }`}
                  >
                    {recording ? <Square className="w-3.5 h-3.5" /> : <Circle className="w-3.5 h-3.5 text-[var(--danger)]" />}
                    {recording ? "Стоп" : "Записать с клавиатуры"}
                  </button>
                  <button
                    type="button"
                    onClick={() => onSaveMacros(macros, true)}
                    className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-gradient-to-r from-[var(--accent)] to-[var(--accent-2)] text-white text-xs font-semibold cursor-pointer"
                  >
                    <Save className="w-3.5 h-3.5" />
                    Сохранить в клавиатуру
                  </button>
                </div>
              </div>

              <div className="space-y-1.5 max-h-[310px] overflow-y-auto pr-1">
                {active.steps.length === 0 ? (
                  <div className="p-8 text-center text-xs text-[var(--text-muted)] bg-[var(--bg-surface-2)] rounded-xl">
                    Нажмите «Записать с клавиатуры» и нажмите нужную комбинацию.
                  </div>
                ) : (
                  active.steps.map((step, si) => (
                    <div key={si} className="flex items-center gap-3 px-3 py-2 rounded-xl bg-[var(--bg-surface-2)] border border-[var(--border-subtle)] text-xs">
                      <span className="w-6 text-[var(--text-muted)] font-mono">{si + 1}</span>
                      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded font-semibold ${step.is_up ? "bg-sky-500/15 text-sky-400" : "bg-emerald-500/15 text-emerald-400"}`}>
                        {step.is_up ? <ArrowUp className="w-3 h-3" /> : <ArrowDown className="w-3 h-3" />}
                        {step.is_up ? "Отп." : "Наж."}
                      </span>
                      <span className="font-mono font-semibold flex-1">{step.name}</span>
                      <label className="inline-flex items-center gap-1.5 text-[var(--text-muted)]">
                        Пауза
                        <input
                          type="number"
                          min={0}
                          max={65535}
                          value={step.duration_ms}
                          onChange={(e) => updateStep(si, { duration_ms: Math.max(0, Number(e.target.value) || 0) })}
                          className="w-20 h-7 px-2 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-strong)] font-mono text-[var(--text-primary)]"
                        />
                        мс
                      </label>
                      <button type="button" onClick={() => removeStep(si)} className="p-1 text-[var(--text-muted)] hover:text-[var(--danger)] cursor-pointer">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
