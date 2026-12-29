import React, { useEffect, useState } from "react";
import { Copy, Plus, X, HardDrive, Cpu, AlertTriangle } from "lucide-react";
import { ProfileInfo } from "../types";

export interface ProfileModalState {
  mode: "new" | "duplicate";
  sourceKind: "onboard" | "pc";
  sourceOnboardIdx?: number;
  sourcePcId?: string;
  sourceName?: string;
  defaultDestination?: "pc" | "onboard";
  defaultTargetSlotIdx?: number;
}

interface ProfileActionModalProps {
  modal: ProfileModalState | null;
  profiles: ProfileInfo[];
  hiddenProfiles: number[];
  currentProfileIdx: number;
  busy: boolean;
  onClose: () => void;
  onConfirm: (opts: {
    name: string;
    destination: "pc" | "onboard";
    targetSlotIdx: number;
  }) => void;
}

export const ProfileActionModal: React.FC<ProfileActionModalProps> = ({
  modal,
  profiles,
  hiddenProfiles,
  currentProfileIdx,
  busy,
  onClose,
  onConfirm,
}) => {
  const [name, setName] = useState("");
  const [destination, setDestination] = useState<"pc" | "onboard">("pc");
  const [targetSlotIdx, setTargetSlotIdx] = useState<number>(1);

  useEffect(() => {
    if (!modal) return;
    if (modal.mode === "new") {
      setName("Новый профиль");
    } else {
      const base = modal.sourceName?.trim() || "Профиль";
      setName(`${base} (копия)`);
    }
    const freeSlot = profiles.find((p) => hiddenProfiles.includes(p.index))?.index;
    setDestination(modal.defaultDestination ?? "pc");
    if (modal.defaultTargetSlotIdx !== undefined) {
      setTargetSlotIdx(modal.defaultTargetSlotIdx);
    } else if (freeSlot !== undefined) {
      setTargetSlotIdx(freeSlot);
    } else {
      setTargetSlotIdx(((modal.sourceOnboardIdx ?? currentProfileIdx) + 1) % 3);
    }
  }, [modal, currentProfileIdx, hiddenProfiles, profiles]);

  if (!modal) return null;

  const trimmed = name.trim();
  const isTargetFree = hiddenProfiles.includes(targetSlotIdx);
  const targetSlotName =
    profiles.find((p) => p.index === targetSlotIdx)?.name ?? `Профиль ${targetSlotIdx + 1}`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-strong)] shadow-2xl p-5 space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="h-9 w-9 rounded-xl bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center shrink-0">
              {modal.mode === "new" ? <Plus className="w-4.5 h-4.5" /> : <Copy className="w-4 h-4" />}
            </span>
            <div>
              <h3 className="text-sm font-bold">
                {modal.mode === "new" ? "Новый профиль" : "Дублировать профиль"}
              </h3>
              <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                {modal.mode === "new"
                  ? "Создаст чистый профиль (ход 1.80 мм, без RT и SOCD)"
                  : `Копия настроек из «${modal.sourceName ?? "текущего профиля"}»`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-[var(--bg-surface-2)] text-[var(--text-muted)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-medium text-[var(--text-secondary)] block">
            Название профиля
          </label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && trimmed && !busy) {
                onConfirm({ name: trimmed, destination, targetSlotIdx });
              }
            }}
            placeholder="Например, CS2 Стрейфы"
            autoFocus
            className="w-full h-9 px-3 rounded-lg bg-[var(--bg-surface-2)] border border-[var(--border-strong)] text-xs font-medium focus:outline-none focus:border-[var(--accent)]"
          />
        </div>

        <div className="space-y-2">
          <label className="text-xs font-medium text-[var(--text-secondary)] block">
            Куда сохранить
          </label>
          <div className="grid grid-cols-1 gap-2">
            <button
              type="button"
              onClick={() => setDestination("pc")}
              className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                destination === "pc"
                  ? "bg-[var(--accent-soft)] border-[var(--accent)]"
                  : "bg-[var(--bg-surface-2)] border-[var(--border-subtle)] hover:border-[var(--border-strong)]"
              }`}
            >
              <div className="flex items-center gap-2 text-xs font-bold">
                <HardDrive className="w-4 h-4 text-[var(--accent)]" />
                <span>Сохранить на ПК (без лимита)</span>
              </div>
              <p className="text-[11px] text-[var(--text-muted)] mt-1 leading-snug">
                Сразу откроется для редактирования с автосохранением. Слоты клавиатуры не перезаписываются.
              </p>
            </button>

            <button
              type="button"
              onClick={() => setDestination("onboard")}
              className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                destination === "onboard"
                  ? "bg-[var(--accent-soft)] border-[var(--accent)]"
                  : "bg-[var(--bg-surface-2)] border-[var(--border-subtle)] hover:border-[var(--border-strong)]"
              }`}
            >
              <div className="flex items-center gap-2 text-xs font-bold">
                <Cpu className="w-4 h-4 text-emerald-400" />
                <span>Записать в слот памяти клавиатуры</span>
              </div>
              <p className="text-[11px] text-[var(--text-muted)] mt-1 leading-snug">
                В самой клавиатуре всего 3 слота — можно выбрать свободный или заменить существующий.
              </p>
            </button>
          </div>
        </div>

        {destination === "onboard" && (
          <div className="space-y-2">
            <div className="grid grid-cols-3 gap-2">
              {profiles.map((p) => {
                const active = targetSlotIdx === p.index;
                const isFree = hiddenProfiles.includes(p.index);
                return (
                  <button
                    key={p.index}
                    type="button"
                    onClick={() => setTargetSlotIdx(p.index)}
                    className={`p-2 rounded-xl border text-left cursor-pointer transition-all ${
                      active
                        ? "bg-emerald-500/15 border-emerald-500 text-emerald-400 font-semibold"
                        : "bg-[var(--bg-surface-2)] border-[var(--border-subtle)] hover:border-[var(--border-strong)]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1 text-[10px] font-mono opacity-80">
                      <span>Слот {p.index + 1}</span>
                      {isFree && <span className="text-emerald-400 font-bold">Свободен</span>}
                    </div>
                    <div className="text-xs truncate mt-0.5">
                      {isFree ? "Пустой слот" : p.name}
                    </div>
                  </button>
                );
              })}
            </div>
            {!isTargetFree && (
              <div className="flex items-start gap-2 px-2.5 py-2 rounded-lg bg-[var(--warning-soft)] border border-[var(--warning)]/35 text-[11px] text-[var(--warning)]">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>
                  Слот {targetSlotIdx + 1} («{targetSlotName}») будет перезаписан новыми настройками.
                </span>
              </div>
            )}
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--border-subtle)]">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-3.5 rounded-xl bg-[var(--bg-surface-2)] border border-[var(--border-subtle)] text-xs font-medium cursor-pointer"
          >
            Отмена
          </button>
          <button
            type="button"
            disabled={!trimmed || busy}
            onClick={() => onConfirm({ name: trimmed, destination, targetSlotIdx })}
            className="h-9 px-4 rounded-xl bg-gradient-to-r from-[var(--accent)] to-[var(--accent-2)] text-white text-xs font-semibold disabled:opacity-40 cursor-pointer"
          >
            {modal.mode === "new" ? "Создать" : "Сохранить копию"}
          </button>
        </div>
      </div>
    </div>
  );
};
