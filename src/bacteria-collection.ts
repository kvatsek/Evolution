/**
 * Состояние коллекции бактерий пользователя и обработка игровых часов.
 * Состояние хранится в `data/<login>/bacteria.json`.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { getUserDataDir } from "./auth/csv.js";
import type { BacteriaSpeciesView } from "./auth/types.js";
import { getDisplayName } from "./bacteria.js";
import {
  getReproductionIntervalHours,
  pickChildSpecies,
} from "./bacteria-probabilities.js";

export type { BacteriaSpeciesView } from "./auth/types.js";

/** Состояние одного вида бактерии. */
export interface BacteriaSpeciesState {
  count: number;
  lastReproductionHour: number;
}

/** Состояние коллекции бактерий. */
export interface BacteriaState {
  lastProcessedHour: number;
  species: Record<string, BacteriaSpeciesState>;
  /** Флаг: показано обучение про первую бактерию. */
  firstBacteriaNoticeShown?: boolean;
  /** Флаг: показано обучение про первое размножение. */
  firstReproductionNoticeShown?: boolean;
  /** Флаг: показано обучающее сообщение про подглядывание за мирами друзей. */
  peekNoticeShown?: boolean;
}

/** Вид, рождающийся при появлении первого игрового часа. */
export const FIRST_SPECIES = "11111";

// --- Чтение / запись ---

/** Возвращает путь к `bacteria.json` пользователя. */
export function getBacteriaStatePath(login: string): string {
  return join(getUserDataDir(login), "bacteria.json");
}

/** Пустое состояние. */
function createEmptyState(): BacteriaState {
  return {
    lastProcessedHour: 0,
    species: {},
    firstBacteriaNoticeShown: false,
    firstReproductionNoticeShown: false,
    peekNoticeShown: false,
  };
}

/** Проверка «простой объект». */
function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Результат низкоуровневого чтения файла. */
interface RawReadResult {
  status: "ok" | "missing" | "corrupted";
  state: BacteriaState;
  lastProcessedHourPresent: boolean;
}

/** Контролирует повреждение файла. */
function corrupted(reason: string, err?: unknown): RawReadResult {
  if (err !== undefined) {
    console.error(`[bacteria] Файл bacteria.json повреждён (${reason}):`, err);
  } else {
    console.error(`[bacteria] Файл bacteria.json повреждён (${reason})`);
  }
  return { status: "corrupted", state: createEmptyState(), lastProcessedHourPresent: false };
}

/** Читает `bacteria.json` без нормализации; при отсутствии/повреждении — пустое состояние. */
function readRawBacteriaState(login: string): RawReadResult {
  const path = getBacteriaStatePath(login);
  if (!existsSync(path)) {
    return { status: "missing", state: createEmptyState(), lastProcessedHourPresent: false };
  }

  let rawContent: string;
  try {
    rawContent = readFileSync(path, "utf-8");
  } catch (err) {
    return corrupted("не удалось прочитать", err);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawContent);
  } catch (err) {
    return corrupted("не разобрать JSON", err);
  }

  if (!isPlainObject(parsed)) return corrupted("ожидался JSON-объект");

  // --- виды ---
  const species: Record<string, BacteriaSpeciesState> = {};
  if (parsed.species !== undefined && parsed.species !== null) {
    if (!isPlainObject(parsed.species)) return corrupted("поле species");
    for (const [name, value] of Object.entries(parsed.species)) {
      if (!isPlainObject(value)) return corrupted(`вид ${name}`);
      const count = value.count;
      const lastReproductionHour = value.lastReproductionHour;
      if (typeof count !== "number" || !Number.isInteger(count) || count < 0) {
        return corrupted(`вид ${name}: count`);
      }
      if (
        typeof lastReproductionHour !== "number" ||
        !Number.isInteger(lastReproductionHour) ||
        lastReproductionHour < 0
      ) {
        return corrupted(`вид ${name}: lastReproductionHour`);
      }
      species[name] = { count, lastReproductionHour };
    }
  }

  // --- lastProcessedHour (если отсутствует/некорректно — считаем «не задан», без обратной симуляции) ---
  let lastProcessedHourPresent = false;
  let lastProcessedHour = 0;
  const rawLastProcessed = parsed.lastProcessedHour;
  if (typeof rawLastProcessed === "number" && Number.isInteger(rawLastProcessed) && rawLastProcessed >= 0) {
    lastProcessedHourPresent = true;
    lastProcessedHour = rawLastProcessed;
  }

  const firstBacteriaNoticeShown = parsed.firstBacteriaNoticeShown === true;
  const firstReproductionNoticeShown = parsed.firstReproductionNoticeShown === true;
  const peekNoticeShown = parsed.peekNoticeShown === true;

  return {
    status: "ok",
    state: {
      lastProcessedHour,
      species,
      firstBacteriaNoticeShown,
      firstReproductionNoticeShown,
      peekNoticeShown,
    },
    lastProcessedHourPresent,
  };
}

/**
 * Читает состояние `bacteria.json`.
 * Если файла нет — создаёт пустое состояние (возвращает его; запись — отдельно).
 * Если файл повреждён — `console.error` + пустое состояние.
 */
export function readBacteriaState(login: string): BacteriaState {
  const raw = readRawBacteriaState(login);
  if (raw.status === "missing") {
    // Если файла нет — создать состояние
    const state = createEmptyState();
    writeBacteriaState(login, state);
    return state;
  }
  return raw.state;
}

/**
 * Возвращает число видов бактерий с `count > 0` по сохранённому `bacteria.json`.
 * Только чтение: не создаёт и не перезаписывает файл, не вызывает `advanceBacteria`
 * и не читает названия видов. При отсутствии/повреждении файла возвращает 0.
 */
export function countBacteriaSpecies(login: string): number {
  const path = getBacteriaStatePath(login);
  if (!existsSync(path)) {
    return 0;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(path, "utf-8"));
  } catch {
    return 0;
  }

  if (!isPlainObject(parsed)) {
    return 0;
  }

  const species = parsed.species;
  if (!isPlainObject(species)) {
    return 0;
  }

  let count = 0;
  for (const value of Object.values(species)) {
    if (!isPlainObject(value)) continue;
    const n = value.count;
    if (typeof n === "number" && Number.isFinite(n) && n > 0) {
      count++;
    }
  }
  return count;
}

/**
 * Записывает состояние `bacteria.json` атомарно:
 * полный файл сначала пишется во временный, затем `rename` поверх целевого.
 * При выключении/сбое предыдущее валидное состояние не остаётся усечённым.
 */
export function writeBacteriaState(login: string, state: BacteriaState): void {
  const dir = getUserDataDir(login);
  mkdirSync(dir, { recursive: true });
  const targetPath = getBacteriaStatePath(login);
  const content = JSON.stringify(state, null, 2) + "\n";
  const tempPath = `${targetPath}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2)}.tmp`;

  try {
    writeFileSync(tempPath, content, "utf-8");
    renameSync(tempPath, targetPath);
  } catch (err) {
    try {
      if (existsSync(tempPath)) unlinkSync(tempPath);
    } catch {
      // не мешаем исходной ошибке записи
    }
    throw err;
  }
}

// --- Нормализация ---

/** Текущий игровой час по числу правильных ответов. */
function toCurrentHour(correctAnswers: number): number {
  if (typeof correctAnswers !== "number" || !Number.isFinite(correctAnswers) || correctAnswers <= 0) {
    return 0;
  }
  return Math.floor(correctAnswers / 10);
}

/** Глубокая копия состояния. */
function cloneState(state: BacteriaState): BacteriaState {
  const species: Record<string, BacteriaSpeciesState> = {};
  for (const [name, s] of Object.entries(state.species)) {
    species[name] = { count: s.count, lastReproductionHour: s.lastReproductionHour };
  }
  return {
    lastProcessedHour: state.lastProcessedHour,
    species,
    firstBacteriaNoticeShown: state.firstBacteriaNoticeShown === true,
    firstReproductionNoticeShown: state.firstReproductionNoticeShown === true,
    peekNoticeShown: state.peekNoticeShown === true,
  };
}

/**
 * Гарантирует корректное состояние `bacteria.json` без обработки часов:
 * - создать файл, если его нет (или он повреждён);
 * - если `lastProcessedHour` отсутствует — установить в текущий час без обратной симуляции;
 * - если `11111` отсутствует, а текущий час >= 1 — добавить `11111` с `count = 1`;
 * - `lastProcessedHour` не откатывать назад.
 */
export function ensureBacteriaState(login: string, correctAnswers: number): BacteriaState {
  const currentHour = toCurrentHour(correctAnswers);
  const raw = readRawBacteriaState(login);

  if (raw.status !== "ok") {
    const state: BacteriaState = {
      lastProcessedHour: currentHour,
      species: {},
      firstBacteriaNoticeShown: false,
      firstReproductionNoticeShown: false,
      peekNoticeShown: false,
    };
    if (currentHour >= 1) {
      state.species[FIRST_SPECIES] = { count: 1, lastReproductionHour: currentHour };
    }
    writeBacteriaState(login, state);
    return cloneState(state);
  }

  const state = raw.state;
  let changed = false;

  if (!raw.lastProcessedHourPresent) {
    state.lastProcessedHour = currentHour;
    changed = true;
  }
  if (currentHour >= 1 && !state.species[FIRST_SPECIES]) {
    state.species[FIRST_SPECIES] = { count: 1, lastReproductionHour: currentHour };
    changed = true;
  }

  if (changed) writeBacteriaState(login, state);
  return cloneState(state);
}

// --- Обработка часов ---

/**
 * Последовательно обрабатывает все новые игровые часы.
 * `currentHour = floor(correctAnswers / 10)`; повторный вызов с тем же значением ничего не меняет;
 * пропущенные часы обрабатываются по порядку. Возвращает видимую коллекцию (count > 0).
 */
export function advanceBacteria(
  login: string,
  correctAnswers: number,
  random: () => number = Math.random,
): BacteriaSpeciesView[] {
  const currentHour = toCurrentHour(correctAnswers);
  const raw = readRawBacteriaState(login);

  // --- нет сохранённого состояния (файла нет или он повреждён): без обратной симуляции ---
  if (raw.status !== "ok") {
    const state: BacteriaState = {
      lastProcessedHour: currentHour,
      species: {},
      firstBacteriaNoticeShown: false,
      firstReproductionNoticeShown: false,
      peekNoticeShown: false,
    };
    if (currentHour >= 1) {
      state.species[FIRST_SPECIES] = { count: 1, lastReproductionHour: currentHour };
    }
    writeBacteriaState(login, state);
    return toVisible(state);
  }

  const state = raw.state;

  // --- существующий файл, `lastProcessedHour` не задан: текущий час без обратной симуляции ---
  if (!raw.lastProcessedHourPresent) {
    state.lastProcessedHour = currentHour;
    if (currentHour >= 1 && !state.species[FIRST_SPECIES]) {
      state.species[FIRST_SPECIES] = { count: 1, lastReproductionHour: currentHour };
    }
    writeBacteriaState(login, state);
    return toVisible(state);
  }

  let changed = false;

  // §3.3: в существующем состоянии нет `11111`, а текущий час >= 1 — добавить.
  if (currentHour >= 1 && !state.species[FIRST_SPECIES]) {
    state.species[FIRST_SPECIES] = { count: 1, lastReproductionHour: currentHour };
    changed = true;
  }

  if (currentHour <= state.lastProcessedHour) {
    if (changed) writeBacteriaState(login, state);
    return toVisible(state);
  }

  // --- последовательная обработка каждого нового часа ---
  for (let hour = state.lastProcessedHour + 1; hour <= currentHour; hour++) {
    const speciesAtStart = Object.keys(state.species);

    for (const species of speciesAtStart) {
      const speciesState = state.species[species];
      if (!speciesState) continue;

      const interval = getReproductionIntervalHours(species);
      // Вид с неизвестной уникальностью не размножается, пока интервал не добавлен в константу.
      if (!Number.isFinite(interval)) continue;

      if (hour - speciesState.lastReproductionHour >= interval) {
        const child = pickChildSpecies(species, random);

        if (child === species) {
          speciesState.count++;
        } else {
          const existingChild = state.species[child];
          if (existingChild) {
            existingChild.count++;
          } else {
            state.species[child] = { count: 1, lastReproductionHour: hour };
          }
        }

        speciesState.lastReproductionHour = hour;
      }
    }
  }

  state.lastProcessedHour = currentHour;
  writeBacteriaState(login, state);
  return toVisible(state);
}

/** Видимая коллекция: count > 0, детерминированный порядок по имени вида. */
function toVisible(state: BacteriaState): BacteriaSpeciesView[] {
  return Object.entries(state.species)
    .filter(([, s]) => s.count > 0)
    .map(([species, s]) => ({ species, count: s.count, displayName: getDisplayName(species) }))
    .sort((a, b) => (a.species < b.species ? -1 : a.species > b.species ? 1 : 0));
}

/**
 * Возвращает видимую коллекцию пользователя (без изменений; виды с count = 0 не показываются).
 */
export function getVisibleBacteria(login: string): BacteriaSpeciesView[] {
  return toVisible(readBacteriaState(login));
}

/** Флаги показа обучающих сообщений о бактериях. */
export interface BacteriaNoticeFlags {
  firstBacteriaNoticeShown: boolean;
  firstReproductionNoticeShown: boolean;
  peekNoticeShown: boolean;
}

/** Возвращает флаги обучающих сообщений из `bacteria.json`. */
export function getBacteriaNoticeFlags(login: string): BacteriaNoticeFlags {
  const state = readBacteriaState(login);
  return {
    firstBacteriaNoticeShown: state.firstBacteriaNoticeShown === true,
    firstReproductionNoticeShown: state.firstReproductionNoticeShown === true,
    peekNoticeShown: state.peekNoticeShown === true,
  };
}

/** Помечает обучающее сообщение как показанное в `bacteria.json`. */
export function markBacteriaNoticeShown(
  login: string,
  notice: "firstBacteria" | "firstReproduction" | "peek",
): BacteriaNoticeFlags {
  const state = readBacteriaState(login);
  if (notice === "firstBacteria") state.firstBacteriaNoticeShown = true;
  if (notice === "firstReproduction") state.firstReproductionNoticeShown = true;
  if (notice === "peek") state.peekNoticeShown = true;
  writeBacteriaState(login, state);
  return {
    firstBacteriaNoticeShown: state.firstBacteriaNoticeShown === true,
    firstReproductionNoticeShown: state.firstReproductionNoticeShown === true,
    peekNoticeShown: state.peekNoticeShown === true,
  };
}
