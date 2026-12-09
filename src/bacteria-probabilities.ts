/**
 * Модуль работы с таблицей вероятностей размножения бактерий.
 * Таблица `data/bacteria_probabilities.csv` генерируется по текущему набору видов; вручную не меняется.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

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

/** Общая сумма вероятностей строки в сотых долях процента. */
const TOTAL_PROBABILITY_UNITS = 10000;
/** Вероятность рождения такого же вида: 70%. */
const SAME_SPECIES_UNITS = 7000;
/** Вероятность рождения другого вида той же уникальности: 20%. */
const SAME_UNIQUENESS_UNITS = 2000;
/** Вероятность рождения вида на один уровень уникальности выше: 7%. */
const PLUS_ONE_UNIQUENESS_UNITS = 700;
/** Вероятность рождения вида на два уровня уникальности выше: 3%. */
const PLUS_TWO_UNIQUENESS_UNITS = 300;

/**
 * Распределяет `totalUnits` поровну между получателями в сотых долях процента.
 * Остаток округления отдаётся первым получателям в детерминированном порядке.
 * Возвращает нераспределённый остаток, если получателей нет.
 */
function distributeUnits(row: Map<string, number>, recipients: string[], totalUnits: number): number {
  if (recipients.length === 0) return totalUnits;
  if (totalUnits === 0) return 0;

  const orderedRecipients = [...recipients].sort();
  const baseUnits = Math.floor(totalUnits / orderedRecipients.length);
  const remainderUnits = totalUnits % orderedRecipients.length;

  for (let i = 0; i < orderedRecipients.length; i++) {
    const recipient = orderedRecipients[i];
    const extraUnit = i < remainderUnits ? 1 : 0;
    row.set(recipient, (row.get(recipient) ?? 0) + baseUnits + extraUnit);
  }
  return 0;
}

/**
 * Строит полную матрицу вероятностей для списка видов.
 * Строки и столбцы — все виды; значения — проценты в диапазоне [0,100].
 */
export function buildBacteriaProbabilities(speciesNames: string[]): Map<string, Map<string, number>> {
  const species = [...new Set(speciesNames)]
    .filter((name) => typeof name === "string" && name.length > 0 && Number.isInteger(getUniqueness(name)))
    .sort();

  const uniquenessBySpecies = new Map<string, number>();
  for (const name of species) uniquenessBySpecies.set(name, getUniqueness(name));
  const uniquenesses = [...uniquenessBySpecies.values()];
  const maxUniqueness = uniquenesses.length > 0 ? Math.max(...uniquenesses) : 0;

  const table = new Map<string, Map<string, number>>();
  for (const parent of species) {
    const row = new Map<string, number>();
    for (const child of species) row.set(child, 0);

    const parentUniqueness = uniquenessBySpecies.get(parent)!;

    if (parentUniqueness === maxUniqueness) {
      // Самый высокий уровень производит только себе подобных.
      row.set(parent, TOTAL_PROBABILITY_UNITS);
    } else {
      // Для хранения и округления используем 1/100 процента; публичный `row` ниже конвертируется обратно.
      row.set(parent, SAME_SPECIES_UNITS);

      const sameUniqueness = species.filter(
        (child) => child !== parent && uniquenessBySpecies.get(child) === parentUniqueness,
      );
      const plusOne = species.filter((child) => uniquenessBySpecies.get(child) === parentUniqueness + 1);
      const plusTwo = species.filter((child) => uniquenessBySpecies.get(child) === parentUniqueness + 2);

      let plusOneUnits = PLUS_ONE_UNIQUENESS_UNITS;
      let plusTwoUnits = PLUS_TWO_UNIQUENESS_UNITS;
      if (plusTwo.length === 0) {
        // Если уровня на два выше нет, его 3% прибавляются к уровню на один выше.
        plusOneUnits += plusTwoUnits;
        plusTwoUnits = 0;
      }

      let remainingUnits = 0;
      remainingUnits += distributeUnits(row, sameUniqueness, SAME_UNIQUENESS_UNITS);
      remainingUnits += distributeUnits(row, plusOne, plusOneUnits);
      remainingUnits += distributeUnits(row, plusTwo, plusTwoUnits);

      // В неполном наборе uniqueness группа может не иметь получателей.
      // Сохраняем остаток, возвращая его такому же виду, чтобы строка суммировалась в 100%.
      if (remainingUnits > 0) distributeUnits(row, [parent], remainingUnits);
    }

    const percentageRow = new Map<string, number>();
    for (const [child, value] of row) percentageRow.set(child, value / 100);
    table.set(parent, percentageRow);
  }

  return table;
}

/** Форматирует процент с двумя знаками после запятой. */
function formatProbability(value: number): string {
  return value.toFixed(2);
}

/**
 * Перезаписывает `data/bacteria_probabilities.csv` для переданного полного списка видов.
 * Путь можно переопределить для тестов; по умолчанию используется статический CSV проекта.
 */
export function writeBacteriaProbabilitiesCsv(
  speciesNames: string[],
  outputPath: string = PROBABILITIES_CSV_PATH,
): void {
  // Внутренняя матрица `buildBacteriaProbabilities` возвращает проценты; вывод уже округлён
  // до 0.01 на этапе распределения целых 1/100 процента.
  const table = buildBacteriaProbabilities(speciesNames);
  const children = [...new Set(speciesNames)]
    .filter((name) => typeof name === "string" && name.length > 0 && Number.isInteger(getUniqueness(name)))
    .sort();
  const header = ["parent", ...children].join(",");
  const lines = [header];

  for (const [parent, row] of table) {
    const cells = [parent];
    for (const child of children) cells.push(formatProbability(row.get(child) ?? 0));
    lines.push(cells.join(","));
  }

  mkdirSync(dirname(outputPath), { recursive: true });
  writeFileSync(outputPath, lines.join("\n") + "\n", "utf-8");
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
