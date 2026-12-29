import React, { useMemo, useState } from "react";
import {
  CheckSquare,
  Crosshair,
  Gauge,
  RefreshCw,
  RotateCcw,
  Square,
  Activity,
} from "lucide-react";
import {
  CalibrateSample,
  KeyDistance,
  KeyRapidTrigger,
  KeySafeArea,
  KeySwitchType,
  KeyboardState,
  SwitchInfo,
  TravelSample,
} from "../types";
import { WASD_POSITIONS, mmToUnits, unitsToMm } from "../constants";
import { Toggle } from "../components/Toggle";
import { InfoTip } from "../components/InfoTip";

interface ActuationViewProps {
  state: KeyboardState;
  switchesCatalog: SwitchInfo[];
  selectedPositions: number[];
  onSelectionChange: (positions: number[]) => void;
  onSaveDistances: (items: KeyDistance[]) => void;
  onSaveRt: (items: KeyRapidTrigger[]) => void;
  onSaveSafeAreas: (items: KeySafeArea[]) => void;
  onSaveSwitches: (items: KeySwitchType[]) => void;
  travelRunning: boolean;
  onToggleTravel: () => void;
  travelMap: Map<number, TravelSample>;
  calibrateRunning: boolean;
  onToggleCalibrate: () => void;
  calibrateMap: Map<number, CalibrateSample>;
}

export const ActuationView: React.FC<ActuationViewProps> = ({
  state,
  switchesCatalog,
  selectedPositions,
  onSelectionChange,
  onSaveDistances,
  onSaveRt,
  onSaveSafeAreas,
  onSaveSwitches,
  travelRunning,
  onToggleTravel,
  travelMap,
  calibrateRunning,
  onToggleCalibrate,
  calibrateMap,
}) => {
  const [syncRtBoth, setSyncRtBoth] = useState(true);
  const precision = Math.max(1, state.precision_distance);

  const supportedSwitches = useMemo(() => {
    const allowed = new Set(state.supported_switches);
    const list = switchesCatalog.filter((s) => allowed.has(s.id));
    return list.length > 0 ? list : switchesCatalog.slice(0, 5);
  }, [state.supported_switches, switchesCatalog]);

  const targets = useMemo(() => {
    if (selectedPositions.length > 0) return selectedPositions;
    return state.keys.map((k) => k.pos);
  }, [selectedPositions, state.keys]);

  const sampleKey = useMemo(() => {
    const firstPos = targets[0];
    return state.keys.find((k) => k.pos === firstPos) ?? state.keys[0];
  }, [state.keys, targets]);

  const currentSwitch = useMemo(() => {
    return (
      switchesCatalog.find((s) => s.id === sampleKey?.switch_id) ??
      supportedSwitches[0]
    );
  }, [sampleKey, switchesCatalog, supportedSwitches]);

  const maxMm = currentSwitch ? currentSwitch.max_travel_um / 1000 : 3.4;
  const actuationMm = sampleKey ? unitsToMm(sampleKey.distance, precision) : 1.0;
  const rtDownMm = sampleKey ? unitsToMm(sampleKey.rt_down, precision) : 0.2;
  const rtUpMm = sampleKey ? unitsToMm(sampleKey.rt_up, precision) : 0.2;
  const safeUpMm = sampleKey ? unitsToMm(sampleKey.safe_up, precision) : 0.05;
  const safeDownMm = sampleKey ? unitsToMm(sampleKey.safe_down, precision) : 0.05;

  const [pendingSwitchId, setPendingSwitchId] = useState<number>(sampleKey?.switch_id ?? 8);

  const applyDistanceMm = (mm: number) => {
    const units = mmToUnits(Math.max(0.1, Math.min(maxMm, mm)), precision);
    onSaveDistances(targets.map((pos) => ({ pos, distance: units, is_global: true })));
  };

  const applyRt = (enabled: boolean, downMm: number, upMm: number) => {
    const dU = mmToUnits(Math.max(0.01, Math.min(2.0, downMm)), precision);
    const uU = mmToUnits(Math.max(0.01, Math.min(2.0, upMm)), precision);
    onSaveRt(
      targets.map((pos) => ({
        pos,
        enabled,
        rt_down: dU,
        rt_up: uU,
        is_global: true,
      }))
    );
  };

  const applySafe = (upMm: number, downMm: number) => {
    const uU = mmToUnits(Math.max(0, Math.min(1.0, upMm)), precision);
    const dU = mmToUnits(Math.max(0, Math.min(1.0, downMm)), precision);
    onSaveSafeAreas(
      targets.map((pos) => ({
        pos,
        up: uU,
        down: dU,
        is_global: true,
        enabled: true,
      }))
    );
  };

  const calibratedCount = useMemo(() => {
    let cnt = 0;
    calibrateMap.forEach((c) => {
      if (c.finished) cnt++;
    });
    return cnt;
  }, [calibrateMap]);

  return (
    <div className="space-y-4">
      {/* Selection & Live Tools Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onSelectionChange(state.keys.map((k) => k.pos))}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--bg-surface-2)] border border-[var(--border-subtle)] hover:border-[var(--accent)] text-xs font-medium cursor-pointer"
          >
            <CheckSquare className="w-3.5 h-3.5 text-[var(--accent)]" />
            Выбрать все
          </button>
          <button
            type="button"
            onClick={() => onSelectionChange(WASD_POSITIONS)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--bg-surface-2)] border border-[var(--border-subtle)] hover:border-[var(--accent)] text-xs font-medium cursor-pointer"
          >
            <Crosshair className="w-3.5 h-3.5 text-emerald-400" />
            WASD
          </button>
          <button
            type="button"
            onClick={() => {
              const set = new Set(selectedPositions);
              onSelectionChange(state.keys.filter((k) => !set.has(k.pos)).map((k) => k.pos));
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--bg-surface-2)] border border-[var(--border-subtle)] hover:border-[var(--accent)] text-xs font-medium cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Инвертировать
          </button>
          <button
            type="button"
            disabled={selectedPositions.length === 0}
            onClick={() => onSelectionChange([])}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--bg-surface-2)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] text-xs font-medium disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
          >
            <Square className="w-3.5 h-3.5" />
            Снять выбор
          </button>
          <span className="ml-2 text-xs text-[var(--text-muted)]">
            {selectedPositions.length === 0
              ? "Применится ко всем 68 клавишам"
              : `Выбрано клавиш: ${selectedPositions.length}`}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onToggleTravel}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold border transition-all cursor-pointer ${
              travelRunning
                ? "bg-emerald-500/20 border-emerald-500 text-emerald-400"
                : "bg-[var(--bg-surface-2)] border-[var(--border-strong)] text-[var(--text-primary)] hover:border-[var(--accent)]"
            }`}
          >
            <Activity className="w-3.5 h-3.5" />
            {travelRunning ? "Остановить тест хода" : "Live-тест хода"}
          </button>
          <button
            type="button"
            onClick={onToggleCalibrate}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold border transition-all cursor-pointer ${
              calibrateRunning
                ? "bg-amber-500/20 border-amber-500 text-amber-400"
                : "bg-[var(--bg-surface-2)] border-[var(--border-strong)] text-[var(--text-primary)] hover:border-[var(--accent)]"
            }`}
          >
            <Gauge className="w-3.5 h-3.5" />
            {calibrateRunning ? "Завершить калибровку" : "Калибровка"}
          </button>
        </div>
      </div>

      {/* Live calibration banner */}
      {calibrateRunning && (
        <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 px-4 py-2.5 flex items-center justify-between text-xs">
          <span className="text-[var(--warning)] font-medium">
            Медленно нажмите каждую клавишу до упора и отпустите. Затем нажмите «Завершить калибровку»
          </span>
          <span className="font-mono font-semibold text-[var(--warning)]">
            Откалибровано: {calibratedCount} / 68
          </span>
        </div>
      )}

      {/* 3 Main Setting Cards */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        {/* Card 1: Actuation Point */}
        <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-4 space-y-4">
          <div className="flex items-start justify-between">
            <div>
              <h3 className="text-sm font-semibold flex items-center">
                Точка срабатывания
                <InfoTip text="На какой глубине нажатия срабатывает клавиша. Чем меньше значение, тем быстрее отклик (идеально для игр); чем больше — меньше случайных нажатий при печати." />
              </h3>
              <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                Диапазон: 0.10 – {maxMm.toFixed(1)} мм
              </p>
            </div>
            <span className="font-mono text-lg font-bold text-[var(--accent)]">
              {actuationMm.toFixed(2)} мм
            </span>
          </div>

          {/* Visual Switch Travel Bar */}
          <div className="flex items-center gap-4">
            <div className="relative h-28 w-10 rounded-xl bg-[var(--bg-surface-2)] border border-[var(--border-strong)] overflow-hidden shrink-0">
              <div
                className="w-full transition-all duration-150 bg-gradient-to-b from-[var(--accent)]/30 to-[var(--accent)]/85 border-b-2 border-white"
                style={{ height: `${Math.min(100, (actuationMm / maxMm) * 100)}%` }}
              />
              <span className="absolute bottom-1 left-0 right-0 text-center text-[9px] font-mono text-[var(--text-muted)]">
                {maxMm.toFixed(1)}
              </span>
            </div>
            <div className="flex-1 space-y-3">
              <input
                type="range"
                min={0.1}
                max={maxMm}
                step={0.01}
                value={actuationMm}
                onChange={(e) => applyDistanceMm(Number(e.target.value))}
                className="aula-slider"
              />
              <div className="grid grid-cols-3 gap-1.5">
                {[
                  { label: "Киберспорт", val: 0.2 },
                  { label: "Баланс", val: 1.0 },
                  { label: "Печать", val: 2.0 },
                ].map((p) => (
                  <button
                    key={p.val}
                    type="button"
                    onClick={() => applyDistanceMm(p.val)}
                    className="px-2 py-1.5 rounded-lg bg-[var(--bg-surface-2)] border border-[var(--border-subtle)] hover:border-[var(--accent)] text-[11px] font-medium cursor-pointer"
                  >
                    <div>{p.label}</div>
                    <div className="font-mono text-[var(--text-muted)]">{p.val.toFixed(1)} мм</div>
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="pt-3 border-t border-[var(--border-subtle)] space-y-2">
            <label className="text-xs font-medium text-[var(--text-secondary)] flex items-center">
              Тип переключателя (свитча)
              <InfoTip text="Выбор правильного магнитного свитча калибрует кривую датчика Холла под его ход и силу магнита." />
            </label>
            <div className="flex gap-2">
              <select
                value={pendingSwitchId}
                onChange={(e) => setPendingSwitchId(Number(e.target.value))}
                className="flex-1 h-9 px-2.5 rounded-lg bg-[var(--bg-surface-2)] border border-[var(--border-strong)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
              >
                {supportedSwitches.map((sw) => (
                  <option key={sw.id} value={sw.id}>
                    {sw.name_ru} ({(sw.max_travel_um / 1000).toFixed(1)} мм)
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() =>
                  onSaveSwitches(targets.map((pos) => ({ pos, switch_id: pendingSwitchId })))
                }
                className="px-3 h-9 rounded-lg bg-[var(--accent-soft)] border border-[var(--accent)]/40 text-[var(--accent)] text-xs font-semibold hover:bg-[var(--accent)] hover:text-white transition-colors cursor-pointer"
              >
                Применить
              </button>
            </div>
          </div>
        </div>

        {/* Card 2: Rapid Trigger (RT) */}
        <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-4 space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold flex items-center">
                Rapid Trigger
                <InfoTip text="Клавиша сбрасывается мгновенно, как только вы начинаете её отпускать, и срабатывает снова при малейшем повторном нажатии. Критично для стрейфов в шутерах и ритм-игр." />
              </h3>
            </div>
            <Toggle
              checked={Boolean(sampleKey?.rt_enabled)}
              onChange={(en) => applyRt(en, rtDownMm, rtUpMm)}
            />
          </div>

          <div className={`space-y-4 ${sampleKey?.rt_enabled ? "" : "opacity-45"}`}>
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs">
                <span className="text-[var(--text-secondary)] font-medium">
                  Срабатывание при нажатии (вниз)
                </span>
                <span className="font-mono font-bold text-emerald-400">
                  {rtDownMm.toFixed(2)} мм
                </span>
              </div>
              <input
                type="range"
                min={0.01}
                max={2.0}
                step={0.01}
                disabled={!sampleKey?.rt_enabled}
                value={rtDownMm}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  applyRt(true, v, syncRtBoth ? v : rtUpMm);
                }}
                className="aula-slider"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex justify-between text-xs">
                <span className="text-[var(--text-secondary)] font-medium">
                  Сброс при отпускании (вверх)
                </span>
                <span className="font-mono font-bold text-sky-400">
                  {rtUpMm.toFixed(2)} мм
                </span>
              </div>
              <input
                type="range"
                min={0.01}
                max={2.0}
                step={0.01}
                disabled={!sampleKey?.rt_enabled || syncRtBoth}
                value={syncRtBoth ? rtDownMm : rtUpMm}
                onChange={(e) => applyRt(true, rtDownMm, Number(e.target.value))}
                className="aula-slider"
              />
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-[var(--border-subtle)]">
              <span className="text-xs text-[var(--text-secondary)]">
                Одинаковая чувствительность нажатия и отпускания
              </span>
              <Toggle checked={syncRtBoth} onChange={setSyncRtBoth} />
            </div>
          </div>
        </div>

        {/* Card 3: Deadzones (Safe Area) */}
        <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-4 space-y-4">
          <div>
            <h3 className="text-sm font-semibold flex items-center">
              Мёртвые зоны клавиши
              <InfoTip text="Верхняя мёртвая зона защищает от ложных срабатываний от вибрации или касания. Нижняя предотвращает залипание RT при полном нажатии клавиши до упора." />
            </h3>
            <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
              Рекомендуется 0.05–0.25 мм
            </p>
          </div>

          <div className="space-y-1.5">
            <div className="flex justify-between text-xs">
              <span className="text-[var(--text-secondary)] font-medium">
                Верхняя мёртвая зона (начало хода)
              </span>
              <span className="font-mono font-bold">{safeUpMm.toFixed(2)} мм</span>
            </div>
            <input
              type="range"
              min={0}
              max={1.0}
              step={0.01}
              value={safeUpMm}
              onChange={(e) => applySafe(Number(e.target.value), safeDownMm)}
              className="aula-slider"
            />
          </div>

          <div className="space-y-1.5 pt-1">
            <div className="flex justify-between text-xs">
              <span className="text-[var(--text-secondary)] font-medium">
                Нижняя мёртвая зона (конец хода)
              </span>
              <span className="font-mono font-bold">{safeDownMm.toFixed(2)} мм</span>
            </div>
            <input
              type="range"
              min={0}
              max={1.0}
              step={0.01}
              value={safeDownMm}
              onChange={(e) => applySafe(safeUpMm, Number(e.target.value))}
              className="aula-slider"
            />
          </div>

          <div className="pt-2 border-t border-[var(--border-subtle)] flex items-center justify-between gap-2">
            <span className="text-[11px] text-[var(--text-muted)]">
              Сброс выбранных
            </span>
            <button
              type="button"
              onClick={() => {
                applyDistanceMm(1.0);
                applyRt(false, 0.2, 0.2);
                applySafe(0.05, 0.05);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--bg-surface-2)] border border-[var(--border-subtle)] hover:border-[var(--accent)] text-xs font-medium cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              По умолчанию
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
