/**
 * Модуль работы с таблицей вероятностей размножения бактерий.
 * Таблица — статический файл `data/bacteria_probabilities.csv`; вручную не меняется.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Интервал размножения (в игровых часах) по уникальности вида.
 * Для уникальности 4+ интервал пока не определён — расширить константу.
 * Виды с неизвестной уникальностью не размножаются.
 */
export const REPRODUCTION_INTERVAL_HOURS: Record<number, number> = {
  1: 1,
  2: 2,
  3: 4,
};

/** Путь к CSV с таблицей вероятностей. */
const PROBABILITIES_CSV_PATH = join(process.cwd(), "data", "bacteria_probabilities.csv");

/** Интервал для неизвестной уникальности: вид не размножается. */
export const NO_REPRODUCTION_INTERVAL = Infinity;

/**
 * Возвращает уникальность вида — последнюю цифру имени файла.
 * `11111` → 1; `11312` → 2; `12243` → 3. Нецифра/пустая строка → NaN.
 */
export function getUniqueness(species: string): number {
  if (typeof species !== "string" || species.length === 0) return NaN;
  const lastChar = species[species.length - 1];
  if (!/[0-9]/.test(lastChar)) return NaN;
  return parseInt(lastChar, 10);
}

/**
 * Возвращает интервал размножения (в игровых часах) для вида.
 * Если для уникальности вида не задано значение — вид не размножается (Infinity).
 */
export function getReproductionIntervalHours(species: string): number {
  const uniqueness = getUniqueness(species);
  if (!Number.isFinite(uniqueness)) return NO_REPRODUCTION_INTERVAL;
  const interval = REPRODUCTION_INTERVAL_HOURS[uniqueness];
  return typeof interval === "number" ? interval : NO_REPRODUCTION_INTERVAL;
}

/**
 * Парсит CSV-таблицу вероятностей.
 * Первая строка — заголовок `parent,<вид1>,<вид2>,...`; первая колонка строк — родитель;
 * остальные ячейки — вероятности появления детей (неотрицательные числа; некорректные → 0).
 */
export function parseBacteriaProbabilities(content: string): Map<string, Map<string, number>> {
  const table = new Map<string, Map<string, number>>();
  const lines = content
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  if (lines.length === 0) return table;

  const headerCells = lines[0].split(",").map((cell) => cell.trim());
  const children = headerCells.slice(1);

  for (const line of lines.slice(1)) {
    const cells = line.split(",").map((cell) => cell.trim());
    const parent = cells[0] ?? "";
    if (parent.length === 0 || parent === headerCells[0]) continue;

    const row = new Map<string, number>();
    for (let i = 0; i < children.length; i++) {
      const childName = children[i];
      if (!childName) continue;
      const raw = cells[i + 1] ?? "";
      const value = raw.length > 0 ? Number(raw) : 0;
      row.set(childName, Number.isFinite(value) && value > 0 ? value : 0);
    }
    table.set(parent, row);
  }
  return table;
}

/**
 * Читает `data/bacteria_probabilities.csv`.
 * Если файла нет или прочитать его не удалось — пустая таблица (fallback: ребёнок = родитель).
 */
export function readBacteriaProbabilities(): Map<string, Map<string, number>> {
  let content: string;
  try {
    content = readFileSync(PROBABILITIES_CSV_PATH, "utf-8");
  } catch (err) {
    console.error("[bacteria] Не удалось прочитать bacteria_probabilities.csv:", err);
    return new Map<string, Map<string, number>>();
  }
  return parseBacteriaProbabilities(content);
}

/**
 * Выбирает строку родителя `parent`, выбирает ребёнка по вероятностям строки.
 * Суммирует вероятности; выбирает случайное значение в диапазоне `[0, сумма)`;
 * возвращает первого ребёнка, на которого пришлось значение.
 * Если строки нет или сумма <= 0 — возвращает самого родителя.
 */
export function pickChildSpecies(
  parent: string,
  random: () => number = Math.random,
): string {
  const table = readBacteriaProbabilities();
  return pickChildFromProbabilities(table, parent, random);
}

/**
 * Выбор ребёнка по уже прочитанной таблице (отделёно для тестов).
 * Нулевые вероятности пропускаются; `random` — источник значений `[0, 1)`.
 */
export function pickChildFromProbabilities(
  table: Map<string, Map<string, number>>,
  parent: string,
  random: () => number,
): string {
  const row = table.get(parent);
  if (!row) return parent;

  let total = 0;
  for (const probability of row.values()) {
    if (probability > 0 && Number.isFinite(probability)) total += probability;
  }
  if (total <= 0) return parent;

  let rawRandom = random();
  if (!Number.isFinite(rawRandom)) rawRandom = 0;
  if (rawRandom < 0) rawRandom = 0;

  let remaining = rawRandom * total;
  for (const [child, probability] of row) {
    if (!(probability > 0) || !Number.isFinite(probability)) continue;
    if (remaining < probability) return child;
    remaining -= probability;
  }
  // Страховка на случай округления; при random() ∈ [0,1) недостижимо.
  return parent;
}
