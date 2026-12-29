import React, { useState } from "react";
import {
  AlertTriangle,
  Download,
  Upload,
  Check,
  Plus,
  Copy,
  Trash2,
  HardDrive,
  Cpu,
  RefreshCw,
  Pencil,
  RotateCcw,
} from "lucide-react";
import { AppSettings, KeyboardState, PollingRate, SavedProfile } from "../types";
import { MAIN_LIGHT_MODES, POLLING_RATES } from "../constants";
import { Toggle } from "../components/Toggle";
import { InfoTip } from "../components/InfoTip";

interface SettingsViewProps {
  state: KeyboardState;
  appSettings: AppSettings;
  savedProfiles: SavedProfile[];
  activePcProfileId: string | null;
  autostartEnabled: boolean;
  onToggleAutostart: (v: boolean) => void;
  onToggleMinimizeToTray: (v: boolean) => void;
  onSetPollingRate: (rate: PollingRate) => void;
  onSetWinLock: (v: boolean) => void;
  onSetOsMode: (mac: boolean) => void;
  onSetAutoCalibrate: (v: boolean) => void;
  onSetDebounce: (v: boolean) => void;
  onSwitchProfile: (idx: number) => void;
  onRenameProfile: (idx: number, name: string) => void;
  onRestoreHiddenSlot: (idx: number) => void;
  onRemoveOnboardSlot: (idx: number) => void;
  onReplaceOnboardSlotWithNew: (idx: number) => void;
  onOpenNewProfileModal: (opts?: { destination?: "pc" | "onboard"; targetSlotIdx?: number }) => void;
  onOpenDuplicateOnboardModal: (sourceIdx: number) => void;
  onEditPcProfile: (id: string, targetSlot?: number) => void;
  onRenamePcProfile: (id: string, name: string) => void;
  onOverwritePcProfileFromCurrent: (id: string) => void;
  onDuplicatePcProfileQuick: (saved: SavedProfile) => void;
  onReplacePcProfileWithBlank: (id: string) => void;
  onDeletePcProfile: (id: string) => void;
  onExportProfile: () => void;
  onImportProfile: () => void;
  onFactoryReset: () => void;
  appVersion: string;
  updateStatus: "idle" | "checking" | "available" | "up_to_date" | "downloading" | "error";
  availableUpdateVersion: string | null;
  updateProgress: number;
  updateError: string | null;
  onCheckUpdates: () => void;
  onInstallUpdate: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  state,
  appSettings,
  savedProfiles,
  activePcProfileId,
  autostartEnabled,
  onToggleAutostart,
  onToggleMinimizeToTray,
  onSetPollingRate,
  onSetWinLock,
  onSetOsMode,
  onSetAutoCalibrate,
  onSetDebounce,
  onSwitchProfile,
  onRenameProfile,
  onRestoreHiddenSlot,
  onRemoveOnboardSlot,
  onReplaceOnboardSlotWithNew,
  onOpenNewProfileModal,
  onOpenDuplicateOnboardModal,
  onEditPcProfile,
  onRenamePcProfile,
  onOverwritePcProfileFromCurrent,
  onDuplicatePcProfileQuick,
  onReplacePcProfileWithBlank,
  onDeletePcProfile,
  onExportProfile,
  onImportProfile,
  onFactoryReset,
  appVersion,
  updateStatus,
  availableUpdateVersion,
  updateProgress,
  updateError,
  onCheckUpdates,
  onInstallUpdate,
}) => {
  const [confirmReset, setConfirmReset] = useState(false);
  const [confirmSlotAction, setConfirmSlotAction] = useState<{
    idx: number;
    kind: "remove" | "replace";
  } | null>(null);
  const [confirmPcAction, setConfirmPcAction] = useState<{
    id: string;
    kind: "delete" | "replace";
  } | null>(null);
  const [draftSlotNames, setDraftSlotNames] = useState<Record<number, string>>({});
  const [draftPcNames, setDraftPcNames] = useState<Record<string, string>>({});

  const visibleCount = 3 - appSettings.hidden_profiles.length;
  const lightModeName = (modeId: number) =>
    MAIN_LIGHT_MODES.find((m) => m.id === modeId)?.name ?? `Режим ${modeId}`;

  return (
    <div className="space-y-4">
      {/* Polling Rate */}
      <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-5 space-y-3">
        <div>
          <h3 className="text-sm font-semibold flex items-center">
            Частота опроса (Polling Rate)
            <InfoTip text="Как часто клавиатура отправляет данные в ПК. 8 кГц даёт задержку всего 0.125 мс, но чуть сильнее нагружает процессор." />
          </h3>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">
            Влияет на задержку отклика и нагрузку на USB-контроллер
          </p>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
          {POLLING_RATES.map((rate) => {
            const active = state.polling_rate === rate.value;
            return (
              <button
                key={rate.value}
                type="button"
                title={rate.note}
                onClick={() => onSetPollingRate(rate.value)}
                className={`p-3 rounded-xl border text-center transition-all cursor-pointer ${
                  active
                    ? "bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--accent)]"
                    : "bg-[var(--bg-surface-2)] border-[var(--border-subtle)] hover:border-[var(--border-strong)]"
                }`}
              >
                <div className="text-sm font-bold">{rate.label}</div>
                <div className="text-[11px] text-[var(--text-muted)] font-mono mt-0.5">
                  {rate.latency}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* System Toggles */}
      <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)]">
        {[
          {
            title: "Блокировка клавиши Win",
            desc: "Отключает клавишу Windows, чтобы случайно не свернуть игру",
            checked: state.win_lock,
            onChange: onSetWinLock,
          },
          {
            title: "Режим macOS",
            desc: "Меняет раскладку модификаторов Win/Alt под macOS",
            checked: state.mac_mode,
            onChange: onSetOsMode,
          },
          {
            title: "Адаптивная калибровка",
            desc: "Автоматически подстраивает нулевую точку магнитных датчиков при изменении температуры",
            checked: state.auto_calibrate,
            onChange: onSetAutoCalibrate,
          },
          {
            title: "Оптимизация повторных нажатий",
            desc: "Фильтрует дребезг и снижает риск ложных двойных срабатываний",
            checked: state.debounce_combo,
            onChange: onSetDebounce,
          },
        ].map((item) => (
          <div key={item.title} className="p-4 flex items-center justify-between gap-4">
            <div>
              <div className="text-sm font-medium">{item.title}</div>
              <div className="text-xs text-[var(--text-muted)] mt-0.5">{item.desc}</div>
            </div>
            <Toggle checked={item.checked} onChange={item.onChange} />
          </div>
        ))}
      </div>

      {/* Background Tray & Windows Autostart */}
      <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-5 space-y-3">
        <div>
          <h3 className="text-sm font-semibold">Работа в фоне и автозапуск</h3>
        </div>

        <div className="divide-y divide-[var(--border-subtle)] border-t border-[var(--border-subtle)]">
          <div className="pt-3 pb-3 flex items-center justify-between gap-4">
            <div>
              <div className="text-sm font-medium">Сворачивать в трей при закрытии окна</div>
              <div className="text-xs text-[var(--text-muted)] mt-0.5">
                Кнопка × скрывает окно в трей; полный выход — через меню иконки в трее
              </div>
            </div>
            <Toggle checked={appSettings.minimize_to_tray} onChange={onToggleMinimizeToTray} />
          </div>
          <div className="pt-3 flex items-center justify-between gap-4">
            <div>
              <div className="text-sm font-medium">Автозапуск с Windows</div>
              <div className="text-xs text-[var(--text-muted)] mt-0.5">
                Запускать свёрнутым в трей при входе в Windows
              </div>
            </div>
            <Toggle checked={autostartEnabled} onChange={onToggleAutostart} />
          </div>
        </div>
      </div>

      {/* Unified Profiles Manager */}
      <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold">Профили</h3>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => onOpenNewProfileModal()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-gradient-to-r from-[var(--accent)] to-[var(--accent-2)] text-white text-xs font-semibold cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Новый профиль
            </button>
            <button
              type="button"
              onClick={() =>
                activePcProfileId
                  ? (() => {
                      const sp = savedProfiles.find((x) => x.id === activePcProfileId);
                      if (sp) onDuplicatePcProfileQuick(sp);
                    })()
                  : onOpenDuplicateOnboardModal(state.current_profile_idx)
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--accent-soft)] text-[var(--accent)] border border-[var(--accent)]/40 text-xs font-semibold cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
              Дублировать текущий
            </button>
            <button
              type="button"
              onClick={onExportProfile}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--bg-surface-2)] border border-[var(--border-strong)] hover:border-[var(--accent)] text-xs font-medium cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Экспорт JSON
            </button>
            <button
              type="button"
              onClick={onImportProfile}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--bg-surface-2)] border border-[var(--border-strong)] hover:border-[var(--accent)] text-xs font-medium cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              Импорт JSON
            </button>
          </div>
        </div>

        {/* Subsection 1: Onboard Memory (3 slots) */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)] flex items-center gap-1.5">
              <Cpu className="w-3.5 h-3.5 text-emerald-400" />
              Память клавиатуры (3 встроенных слота)
            </h4>
            <span className="text-[11px] text-[var(--text-muted)]">
              Работают даже без запущенного приложения
            </span>
          </div>

          <div className="space-y-2">
            {state.profiles.map((p) => {
              const isHidden = appSettings.hidden_profiles.includes(p.index);
              if (isHidden) {
                return (
                  <div
                    key={p.index}
                    className="p-3 rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface-2)]/50 flex flex-wrap items-center justify-between gap-2.5"
                  >
                    <div className="flex items-center gap-2.5">
                      <span className="text-xs font-mono text-[var(--text-muted)] w-14 shrink-0">
                        Слот {p.index + 1}
                      </span>
                      <span className="text-xs text-[var(--text-muted)]">
                        Убран из памяти (свободен)
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          onOpenNewProfileModal({
                            destination: "onboard",
                            targetSlotIdx: p.index,
                          })
                        }
                        className="h-8 px-3 rounded-lg bg-[var(--accent-soft)] text-[var(--accent)] border border-[var(--accent)]/40 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Записать новый
                      </button>
                      <button
                        type="button"
                        onClick={() => onRestoreHiddenSlot(p.index)}
                        className="h-8 px-3 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] hover:border-[var(--accent)] text-xs font-medium cursor-pointer"
                      >
                        Вернуть слот
                      </button>
                    </div>
                  </div>
                );
              }

              const val = draftSlotNames[p.index] ?? p.name;
              const isSlotDirty =
                draftSlotNames[p.index] !== undefined && val.trim() !== p.name;
              const commitSlotName = () => {
                const nextName = val.trim() || `Профиль ${p.index + 1}`;
                if (nextName !== p.name) {
                  onRenameProfile(p.index, nextName);
                }
                setDraftSlotNames((prev) => {
                  const copy = { ...prev };
                  delete copy[p.index];
                  return copy;
                });
              };
              const isActive = state.current_profile_idx === p.index && !activePcProfileId;
              const isCurrentHw = state.current_profile_idx === p.index;
              const canRemove = visibleCount > 1;
              const pendingAction =
                confirmSlotAction?.idx === p.index ? confirmSlotAction.kind : null;

              return (
                <div
                  key={p.index}
                  className={`p-3 rounded-xl border space-y-2.5 ${
                    isActive
                      ? "bg-[var(--accent-soft)]/45 border-[var(--accent)]"
                      : "bg-[var(--bg-surface-2)] border-[var(--border-subtle)]"
                  }`}
                >
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="text-xs font-mono text-[var(--text-muted)] w-14 shrink-0">
                      Слот {p.index + 1}
                    </span>

                    <input
                      type="text"
                      value={val}
                      onChange={(e) =>
                        setDraftSlotNames({ ...draftSlotNames, [p.index]: e.target.value })
                      }
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          commitSlotName();
                          (e.target as HTMLInputElement).blur();
                        }
                      }}
                      onBlur={() => {
                        if (isSlotDirty) commitSlotName();
                      }}
                      className="flex-1 min-w-[160px] h-8 px-2.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-strong)] text-xs font-medium"
                    />

                    {isSlotDirty && (
                      <button
                        type="button"
                        title="Сохранить имя"
                        aria-label="Сохранить имя"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={commitSlotName}
                        className="h-8 w-8 shrink-0 flex items-center justify-center rounded-lg bg-[var(--accent-soft)] text-[var(--accent)] hover:bg-[var(--accent)] hover:text-white transition-colors cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => onSwitchProfile(p.index)}
                      className={`h-8 px-3 rounded-lg text-xs font-semibold border cursor-pointer inline-flex items-center gap-1 ${
                        isCurrentHw
                          ? "bg-[var(--accent)] text-white border-transparent"
                          : "bg-[var(--bg-surface)] border-[var(--border-strong)] hover:border-[var(--accent)]"
                      }`}
                    >
                      {isCurrentHw && <Check className="w-3.5 h-3.5" />}
                      {isCurrentHw ? "Активен" : "Выбрать"}
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pl-0 sm:pl-[66px]">
                    <button
                      type="button"
                      onClick={() => onOpenDuplicateOnboardModal(p.index)}
                      className="h-7 px-2.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] hover:border-[var(--accent)] inline-flex items-center gap-1 text-[11.5px] font-medium cursor-pointer"
                    >
                      <Copy className="w-3 h-3" />
                      Дублировать
                    </button>

                    {pendingAction === "replace" ? (
                      <div className="inline-flex items-center gap-1.5">
                        <span className="text-[11px] text-[var(--warning)] font-medium">
                          Заменить чистым?
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmSlotAction(null);
                            onReplaceOnboardSlotWithNew(p.index);
                          }}
                          className="h-7 px-2.5 rounded-lg bg-[var(--warning)] text-black text-[11.5px] font-semibold cursor-pointer"
                        >
                          Подтвердить
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmSlotAction(null)}
                          className="h-7 px-2 rounded-lg bg-[var(--bg-surface)] text-[11.5px] cursor-pointer"
                        >
                          Отмена
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmSlotAction({ idx: p.index, kind: "replace" })}
                        className="h-7 px-2.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] hover:border-[var(--warning)] hover:text-[var(--warning)] inline-flex items-center gap-1 text-[11.5px] font-medium cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                        Заменить на новый
                      </button>
                    )}

                    {pendingAction === "remove" ? (
                      <div className="inline-flex items-center gap-1.5">
                        <span className="text-[11px] text-[var(--danger)] font-medium">
                          Очистить и убрать слот?
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmSlotAction(null);
                            onRemoveOnboardSlot(p.index);
                          }}
                          className="h-7 px-2.5 rounded-lg bg-[var(--danger)] text-white text-[11.5px] font-semibold cursor-pointer"
                        >
                          Подтвердить
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmSlotAction(null)}
                          className="h-7 px-2 rounded-lg bg-[var(--bg-surface)] text-[11.5px] cursor-pointer"
                        >
                          Отмена
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={!canRemove}
                        onClick={() => setConfirmSlotAction({ idx: p.index, kind: "remove" })}
                        title={
                          canRemove
                            ? "Сбросит настройки этого слота на клавиатуре и уберёт его из списка"
                            : "Нельзя убрать последний оставшийся слот"
                        }
                        className="h-7 px-2.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] hover:border-[var(--danger)] hover:text-[var(--danger)] inline-flex items-center gap-1 text-[11.5px] font-medium disabled:opacity-40 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                        Убрать из памяти
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Subsection 2: Unlimited Editable PC Profiles Library */}
        <div className="pt-4 border-t border-[var(--border-subtle)] space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)] flex items-center gap-1.5">
              <HardDrive className="w-3.5 h-3.5 text-[var(--accent)]" />
              Сохранённые профили на ПК ({savedProfiles.length})
            </h4>
            <span className="text-[11px] text-[var(--text-muted)]">
              Без лимита — хранятся локально в AppData
            </span>
          </div>

          <p className="text-[11.5px] text-[var(--text-muted)]">
            Нажмите «Редактировать», чтобы загрузить профиль и менять любые настройки (подсветку, ход, клавиши) — все правки автоматически сохраняются в него.
          </p>

          {savedProfiles.length === 0 ? (
            <div className="p-4 rounded-xl bg-[var(--bg-surface-2)] border border-[var(--border-subtle)] text-xs text-[var(--text-muted)] text-center">
              В самой клавиатуре всего 3 слота. Нажмите «Новый профиль» или «Дублировать текущий», чтобы хранить дополнительные редактируемые профили на ПК.
            </div>
          ) : (
            <div className="space-y-2">
              {savedProfiles.map((sp) => {
                const isEditing = activePcProfileId === sp.id;
                const val = draftPcNames[sp.id] ?? sp.name;
                const isPcDirty =
                  draftPcNames[sp.id] !== undefined &&
                  val.trim().length > 0 &&
                  val.trim() !== sp.name;
                const commitPcName = () => {
                  const nextName = val.trim();
                  if (nextName && nextName !== sp.name) {
                    onRenamePcProfile(sp.id, nextName);
                  }
                  setDraftPcNames((prev) => {
                    const copy = { ...prev };
                    delete copy[sp.id];
                    return copy;
                  });
                };
                const pendingAction =
                  confirmPcAction?.id === sp.id ? confirmPcAction.kind : null;

                return (
                  <div
                    key={sp.id}
                    className={`p-3 rounded-xl border space-y-2.5 transition-all ${
                      isEditing
                        ? "bg-emerald-500/8 border-emerald-500/70"
                        : "bg-[var(--bg-surface-2)] border-[var(--border-subtle)]"
                    }`}
                  >
                    <div className="flex flex-wrap items-center gap-2.5">
                      <input
                        type="text"
                        value={val}
                        onChange={(e) =>
                          setDraftPcNames({ ...draftPcNames, [sp.id]: e.target.value })
                        }
                        onKeyDown={(e) => {
                          if (e.key === "Enter" && val.trim()) {
                            commitPcName();
                            (e.target as HTMLInputElement).blur();
                          }
                        }}
                        onBlur={() => {
                          if (isPcDirty) commitPcName();
                        }}
                        className="flex-1 min-w-[170px] h-8 px-2.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-strong)] text-xs font-semibold"
                      />

                      {isPcDirty && (
                        <button
                          type="button"
                          title="Сохранить имя"
                          aria-label="Сохранить имя"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={commitPcName}
                          className="h-8 w-8 shrink-0 flex items-center justify-center rounded-lg bg-[var(--accent-soft)] text-[var(--accent)] hover:bg-[var(--accent)] hover:text-white transition-colors cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                      )}

                      {isEditing ? (
                        <span className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-emerald-500/20 border border-emerald-500/50 text-emerald-400 text-xs font-semibold">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                          Редактируется (автосохранение)
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onEditPcProfile(sp.id)}
                          className="h-8 px-3 rounded-lg bg-[var(--accent)] text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          Редактировать
                        </button>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] text-[var(--text-muted)]">
                        {sp.profile.advanced_keys.length > 0
                          ? `Игровых функций: ${sp.profile.advanced_keys.length}`
                          : "Без игровых функций"}
                        {" • "}
                        Подсветка: {lightModeName(sp.profile.main_light.mode)}
                      </span>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onOverwritePcProfileFromCurrent(sp.id)}
                          title="Перезаписать этот профиль на ПК текущими настройками клавиатуры"
                          className="h-7 px-2.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] hover:border-[var(--accent)] inline-flex items-center gap-1 text-[11.5px] font-medium cursor-pointer"
                        >
                          <RefreshCw className="w-3 h-3" />
                          Обновить с клавиатуры
                        </button>

                        <select
                          value=""
                          onChange={(e) => {
                            if (e.target.value === "") return;
                            onEditPcProfile(sp.id, Number(e.target.value));
                          }}
                          className="h-7 px-2 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] hover:border-[var(--accent)] text-[11.5px] font-medium cursor-pointer"
                        >
                          <option value="">В слот…</option>
                          {state.profiles.map((slot) => (
                            <option key={slot.index} value={slot.index}>
                              Записать в Слот {slot.index + 1}
                            </option>
                          ))}
                        </select>

                        <button
                          type="button"
                          onClick={() => onDuplicatePcProfileQuick(sp)}
                          className="h-7 px-2.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] hover:border-[var(--accent)] inline-flex items-center gap-1 text-[11.5px] font-medium cursor-pointer"
                        >
                          <Copy className="w-3 h-3" />
                          Дублировать
                        </button>

                        {pendingAction === "replace" ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setConfirmPcAction(null);
                                onReplacePcProfileWithBlank(sp.id);
                              }}
                              className="h-7 px-2.5 rounded-lg bg-[var(--warning)] text-black text-[11.5px] font-semibold cursor-pointer"
                            >
                              Сбросить
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmPcAction(null)}
                              className="h-7 px-2 rounded-lg bg-[var(--bg-surface)] text-[11.5px] cursor-pointer"
                            >
                              Нет
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmPcAction({ id: sp.id, kind: "replace" })}
                            className="h-7 px-2.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] hover:border-[var(--warning)] hover:text-[var(--warning)] inline-flex items-center gap-1 text-[11.5px] font-medium cursor-pointer"
                          >
                            <RotateCcw className="w-3 h-3" />
                            Заменить на новый
                          </button>
                        )}

                        {pendingAction === "delete" ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setConfirmPcAction(null);
                                onDeletePcProfile(sp.id);
                              }}
                              className="h-7 px-2.5 rounded-lg bg-[var(--danger)] text-white text-[11.5px] font-semibold cursor-pointer"
                            >
                              Удалить
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmPcAction(null)}
                              className="h-7 px-2 rounded-lg bg-[var(--bg-surface)] text-[11.5px] cursor-pointer"
                            >
                              Нет
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmPcAction({ id: sp.id, kind: "delete" })}
                            className="h-7 px-2.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] hover:border-[var(--danger)] hover:text-[var(--danger)] inline-flex items-center gap-1 text-[11.5px] font-medium cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                            Удалить
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Updates */}
      <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1 min-w-0 flex-1">
          <div className="text-sm font-semibold">Обновления</div>
          <div className="text-xs text-[var(--text-muted)]">
            Текущая версия v{appVersion}
            {updateStatus === "up_to_date" && " · Установлена последняя версия"}
            {updateStatus === "available" && availableUpdateVersion && (
              <span className="text-[var(--accent)] font-medium">
                {" "}· Доступна версия v{availableUpdateVersion}
              </span>
            )}
            {updateStatus === "checking" && " · Проверка обновлений…"}
            {updateStatus === "downloading" && ` · Загрузка ${updateProgress}%`}
          </div>
          {updateStatus === "downloading" && (
            <div className="max-w-xs h-1.5 rounded-full bg-[var(--bg-surface-2)] overflow-hidden mt-1.5">
              <div
                className="h-full bg-gradient-to-r from-[var(--accent)] to-[var(--accent-2)] transition-all duration-150"
                style={{ width: `${updateProgress}%` }}
              />
            </div>
          )}
          {updateStatus === "error" && updateError && (
            <div className="text-xs text-[var(--danger)] break-words">
              Не удалось проверить обновления ({updateError})
            </div>
          )}
        </div>

        {updateStatus === "available" && availableUpdateVersion ? (
          <button
            type="button"
            onClick={onInstallUpdate}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-[var(--accent)] to-[var(--accent-2)] text-white text-xs font-semibold cursor-pointer shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            Обновить до v{availableUpdateVersion}
          </button>
        ) : (
          <button
            type="button"
            disabled={updateStatus === "checking" || updateStatus === "downloading"}
            onClick={onCheckUpdates}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--bg-surface-2)] border border-[var(--border-strong)] hover:border-[var(--accent)] text-xs font-medium disabled:opacity-50 cursor-pointer shrink-0"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${updateStatus === "checking" ? "animate-spin" : ""}`}
            />
            Проверить обновления
          </button>
        )}
      </div>

      {/* Danger Zone */}
      <div className="rounded-2xl bg-[var(--danger-soft)] border border-[var(--danger)]/30 p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-[var(--danger)] shrink-0 mt-0.5" />
          <div>
            <div className="text-sm font-semibold text-[var(--danger)]">
              Сброс к заводским настройкам
            </div>
            <div className="text-xs text-[var(--text-secondary)] mt-0.5">
              Удалит все пользовательские бинды, SOCD, подсветку и точки срабатывания во всех профилях
            </div>
          </div>
        </div>

        {!confirmReset ? (
          <button
            type="button"
            onClick={() => setConfirmReset(true)}
            className="px-4 py-2 rounded-xl border border-[var(--danger)] text-[var(--danger)] text-xs font-semibold hover:bg-[var(--danger)] hover:text-white transition-colors cursor-pointer"
          >
            Сбросить клавиатуру
          </button>
        ) : (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setConfirmReset(false)}
              className="px-3 py-2 rounded-xl bg-[var(--bg-surface)] text-xs font-medium cursor-pointer"
            >
              Отмена
            </button>
            <button
              type="button"
              onClick={() => {
                setConfirmReset(false);
                onFactoryReset();
              }}
              className="px-4 py-2 rounded-xl bg-[var(--danger)] text-white text-xs font-semibold cursor-pointer"
            >
              Подтвердить сброс
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
