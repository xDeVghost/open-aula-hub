import { PollingRate, Rgb, SocdMode } from "./types";

export interface LightModeDef {
  id: number;
  name: string;
  desc: string;
}

export const ALWAYS_RAINBOW_MAIN_MODES = new Set<number>([3, 15, 16]);
export const ALWAYS_RAINBOW_SIDE_MODES = new Set<number>([2]);
export const REACTIVE_MAIN_MODES = new Set<number>([4, 7, 9, 12]);
export const SPEED_DISABLED_MAIN_MODES = new Set<number>([0, 1, 19]);
export const SPEED_DISABLED_SIDE_MODES = new Set<number>([0, 3]);

export const MAIN_LIGHT_MODES: LightModeDef[] = [
  { id: 0, name: "Выключена", desc: "Полное отключение подсветки клавиш" },
  { id: 1, name: "Статический", desc: "Ровное постоянное свечение выбранным цветом или радугой" },
  { id: 2, name: "Дыхание", desc: "Плавное синхронное затухание и разгорание всей клавиатуры" },
  { id: 3, name: "Радужная мечта", desc: "Плавная смена всего спектра RGB одновременно" },
  { id: 4, name: "Мгновенный отклик", desc: "Загорается только нажатая клавиша и плавно гаснет" },
  { id: 5, name: "Прогулка под дождём", desc: "Спадающие светящиеся капли сверху вниз по колонкам" },
  { id: 6, name: "Радужное колесо", desc: "Круговой спектр, вращающийся вокруг центра клавиатуры" },
  { id: 7, name: "Круги по воде", desc: "Световая волна расходится кругом от нажатой клавиши" },
  { id: 8, name: "Звёздное небо", desc: "Мягкое мерцание случайных клавиш на тёмном фоне" },
  { id: 9, name: "Снежный след", desc: "Клавиатура светится, а нажатая клавиша гаснет и плавно возвращается" },
  { id: 10, name: "Постоянный поток", desc: "Встречные бегущие потоки света по рядам клавиш" },
  { id: 11, name: "Бегущие волны", desc: "Непрерывная плавная волна цвета слева направо по всей клавиатуре" },
  { id: 12, name: "След тени", desc: "Световая волна расходится влево и вправо по ряду нажатой клавиши" },
  { id: 13, name: "Синусоида", desc: "Светящаяся синусоидальная волна, бегущая по рядам" },
  { id: 14, name: "Сканер", desc: "Яркий вертикальный луч ходит влево и вправо" },
  { id: 15, name: "Ветряная мельница", desc: "Вращающиеся цветные лопасти из центра" },
  { id: 16, name: "Цветной водопад", desc: "Непрерывный радужный водопад сверху вниз" },
  { id: 17, name: "Цветение", desc: "Расходящиеся от центра к краям цветовые кольца" },
  { id: 18, name: "Вихрь", desc: "Закрученная спиральная волна вокруг центра" },
  { id: 19, name: "Поклавишная", desc: "Индивидуальный цвет для каждой клавиши" },
];

export const SIDE_LIGHT_MODES: LightModeDef[] = [
  { id: 0, name: "Выключена", desc: "Подсветка выключена" },
  { id: 1, name: "Постоянный поток", desc: "Непрерывная волна света вдоль всей полосы" },
  { id: 2, name: "Радужная мечта", desc: "Синхронная смена спектра по всей длине" },
  { id: 3, name: "Статический", desc: "Ровное постоянное свечение полосы" },
  { id: 4, name: "Дыхание", desc: "Плавное затухание и разгорание всей полосы" },
  { id: 5, name: "Бегущие огни", desc: "Яркий бегущий луч с хвостом вдоль полосы" },
];

export const DEFAULT_VISIBLE_RGB: Rgb = { r: 56, g: 189, b: 248 };

export function isBlackRgb(c: Rgb | undefined | null): boolean {
  return !c || (c.r <= 2 && c.g <= 2 && c.b <= 2);
}

export const COLOR_PRESETS: string[] = [
  "#FF0000",
  "#FF6B00",
  "#FFE600",
  "#00FF55",
  "#00E5FF",
  "#38BDF8",
  "#3B82F6",
  "#8B5CF6",
  "#EC4899",
  "#FFFFFF",
];

export const POLLING_RATES: Array<{ value: PollingRate; label: string; latency: string; note: string }> = [
  { value: "hz125", label: "125 Гц", latency: "8 мс", note: "Минимум нагрузки" },
  { value: "hz250", label: "250 Гц", latency: "4 мс", note: "Офис и печать" },
  { value: "hz500", label: "500 Гц", latency: "2 мс", note: "Стабильно" },
  { value: "hz1000", label: "1 кГц", latency: "1 мс", note: "Стандарт для игр" },
  { value: "hz2000", label: "2 кГц", latency: "0.5 мс", note: "Повышенная точность" },
  { value: "hz4000", label: "4 кГц", latency: "0.25 мс", note: "Для шутеров" },
  { value: "hz8000", label: "8 кГц", latency: "0.125 мс", note: "Максимум (выше нагрузка на CPU)" },
];

export const SOCD_OPTIONS: Array<{ value: SocdMode; label: string; desc: string }> = [
  {
    value: "last_input",
    label: "Последнее нажатие (Snap Tap)",
    desc: "При зажатии обеих клавиш работает та, что нажата последней",
  },
  {
    value: "key1_priority",
    label: "Приоритет 1-й клавиши",
    desc: "Первая клавиша всегда перебивает вторую при одновременном нажатии",
  },
  {
    value: "key2_priority",
    label: "Приоритет 2-й клавиши",
    desc: "Вторая клавиша всегда перебивает первую при одновременном нажатии",
  },
  {
    value: "neutral",
    label: "Нейтраль (отмена обеих)",
    desc: "При одновременном нажатии обе клавиши гасятся (классическое правило турниров)",
  },
];

export const WASD_POSITIONS = [30, 43, 44, 45]; // W, A, S, D

export function rgbToHex(c: Rgb): string {
  const h = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0");
  return `#${h(c.r)}${h(c.g)}${h(c.b)}`.toUpperCase();
}

export function hexToRgb(hex: string): Rgb {
  const clean = hex.replace("#", "").trim();
  if (clean.length !== 6) return { r: 56, g: 189, b: 248 };
  const n = parseInt(clean, 16);
  if (Number.isNaN(n)) return { r: 56, g: 189, b: 248 };
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

export function unitsToMm(units: number, precisionUm: number): number {
  const stepMm = Math.max(1, precisionUm) / 1000;
  return Number((units * stepMm).toFixed(2));
}

export function mmToUnits(mm: number, precisionUm: number): number {
  const stepMm = Math.max(1, precisionUm) / 1000;
  return Math.max(0, Math.round(mm / stepMm));
}
