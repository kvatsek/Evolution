import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { writeBacteriaProbabilitiesCsv } from "./bacteria-probabilities.js";

/** Запись о бактерии. */
export interface BacteriaEntry {
  id: number;
  name: string;
  uniqueness: number;
}

/** Папка с ассетами бактерий. */
export const BACTERIA_DIR = join(process.cwd(), "gif", "bacteria");
const BACTERIA_CSV_PATH = join(process.cwd(), "data", "bacteria.csv");
/** Исходный JSON с названиями видов: имя файла (например `.webp`/`.mp4`) → человекочитаемое название. */
export const BACTERIA_NAMES_PATH = join(process.cwd(), "data", "bacteria-names.json");
const CSV_HEADER = "id,name,uniqueness";

/** Поддерживаемые расширения ассетов бактерий (основной формат — .webp). */
export const BACTERIA_ASSET_EXTENSIONS = [".webp", ".webm", ".mp4"] as const;

/** Карта имени файла ассета → название бактерии. */
type BacteriaNamesMap = Record<string, string>;

/** Результат чтения JSON с названиями. */
type BacteriaNamesReadResult =
  | { status: "ok"; names: BacteriaNamesMap }
  | { status: "missing"; names: BacteriaNamesMap }
  | { status: "corrupted"; names: BacteriaNamesMap };

/** Проверка «простой объект». */
function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Пустой результат чтения. */
function emptyNames(status: "missing" | "corrupted"): BacteriaNamesReadResult {
  return { status, names: {} };
}

/** Читает JSON с названиями из конкретного пути. */
function readBacteriaNamesAtPath(path: string): BacteriaNamesReadResult {
  if (!existsSync(path)) return emptyNames("missing");

  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(path, "utf-8"));
  } catch (err) {
    console.error(`[bacteria] Не удалось прочитать JSON с названиями: ${path}`, err);
    return emptyNames("corrupted");
  }

  if (!isPlainObject(parsed)) {
    console.error(`[bacteria] Ожидался JSON-объект с названиями: ${path}`);
    return emptyNames("corrupted");
  }

  const names: BacteriaNamesMap = {};
  for (const [fileName, value] of Object.entries(parsed)) {
    names[fileName] = typeof value === "string" ? value : "";
  }
  return { status: "ok", names };
}

/** Возвращает карту имён файлов ассетов → названия бактерий. */
export function readBacteriaNames(): BacteriaNamesMap {
  const result = readBacteriaNamesAtPath(BACTERIA_NAMES_PATH);
  return result.status === "ok" ? result.names : {};
}

/** Возвращает название вида; без названия — пустая строка. */
export function getDisplayName(species: string): string {
  if (typeof species !== "string" || species.length === 0) return "";
  const names = readBacteriaNames();
  // Поддерживаем старый формат ключей (.mp4) и новый (.webp/.webm).
  for (const ext of BACTERIA_ASSET_EXTENSIONS) {
    const value = names[`${species}${ext}`];
    if (typeof value === "string") return value;
  }
  // Fallback: ключи вида "<species>.<ext>" с нестандартным расширением.
  const prefix = `${species}.`;
  for (const [key, value] of Object.entries(names)) {
    if (key.startsWith(prefix) && typeof value === "string") return value;
  }
  return "";
}

/**
 * Добавляет в JSON ключи для новых файлов ассетов с пустым названием.
 * Уже заполненные и пустые значения, а также лишние ключи сохраняются; повреждённый JSON не перезаписывается.
 */
export function syncBacteriaNamesFile(assetFileNames: string[], outputPath: string = BACTERIA_NAMES_PATH): void {
  const existing = readBacteriaNamesAtPath(outputPath);
  if (existing.status === "corrupted") return;

  const names: BacteriaNamesMap = { ...existing.names };
  let changed = existing.status === "missing";

  for (const fileName of assetFileNames) {
    if (typeof fileName !== "string" || fileName.length === 0 || !isBacteriaAssetFile(fileName)) continue;
    const species = getSpeciesFromAssetFileName(fileName);
    if (!species) continue;
    // Не плодим дубликаты ключей для одного вида (например 11111.mp4 и 11111.webp).
    const hasAnyKey = BACTERIA_ASSET_EXTENSIONS.some((ext) => Object.prototype.hasOwnProperty.call(names, `${species}${ext}`))
      || Object.keys(names).some((key) => key.startsWith(`${species}.`));
    if (!hasAnyKey) {
      names[fileName] = "";
      changed = true;
    }
  }

  if (!changed) return;

  try {
    mkdirSync(dirname(outputPath), { recursive: true });
    writeFileSync(outputPath, JSON.stringify(names, null, 2) + "\n", "utf-8");
  } catch (err) {
    // Отсутствие названий не должно мешать автоматическому добавлению бактерии.
    console.error(`[bacteria] Не удалось обновить JSON с названиями: ${outputPath}`, err);
  }
}

/** Проверяет, что имя файла — поддерживаемый ассет бактерии. */
export function isBacteriaAssetFile(fileName: string): boolean {
  const lower = fileName.toLowerCase();
  return BACTERIA_ASSET_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

/** Совместимый алиас (старое имя). */
export function isMp4File(fileName: string): boolean {
  return isBacteriaAssetFile(fileName);
}

/** Извлекает код вида из имени файла ассета. */
export function getSpeciesFromAssetFileName(fileName: string): string {
  const lower = fileName.toLowerCase();
  const ext = BACTERIA_ASSET_EXTENSIONS.find((item) => lower.endsWith(item));
  if (!ext) return "";
  return fileName.slice(0, -ext.length);
}

/** Гарантирует, что директория существует. */
function ensureDir(dir: string): void {
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true });
  }
}

/** Сканирует папку gif/bacteria/ и возвращает список бактерий. */
export function scanBacteriaDirectory(): BacteriaEntry[] {
  // Если папки не существует — логировать ошибку и остановить игру
  if (!existsSync(BACTERIA_DIR)) {
    console.error(`[bacteria] Ошибка: папка с бактериями не существует: ${BACTERIA_DIR}. Останавливаю игру.`);
    process.exit(1);
  }

  // Берём только файлы (не директории); readdirSync не гарантирует порядок
  const entries = readdirSync(BACTERIA_DIR, { encoding: "utf-8", withFileTypes: true });

  const bySpecies = new Map<string, BacteriaEntry>();

  for (const entry of entries) {
    // Проверяем, что это обычный файл
    if (!entry.isFile()) {
      continue;
    }

    const fileName = entry.name;
    if (fileName.trim().length === 0) {
      continue;
    }

    // Проверяем, что это поддерживаемый файл ассета бактерии
    if (!isBacteriaAssetFile(fileName)) {
      continue;
    }

    // Извлекаем имя файла без расширения
    const name = getSpeciesFromAssetFileName(fileName);

    // Последняя цифра в имени — уникальность; если последний символ не цифра — пропускаем файл
    const lastChar = name.length > 0 ? name[name.length - 1] : "";
    const uniqueness = parseInt(lastChar, 10);

    if (name.length === 0 || isNaN(uniqueness)) {
      console.error(`[bacteria] Ошибка: последний символ не цифра, файл пропущен: ${fileName}`);
      continue;
    }

    // Один вид может иметь несколько форматов (webp/mp4) — не дублируем.
    if (!bySpecies.has(name)) {
      bySpecies.set(name, { id: 0, name, uniqueness });
    }
  }

  const bacteria = [...bySpecies.values()];
  // Детерминированный порядок независимо от порядка readdirSync;
  // сортировка по имени (кодовый порядок UTF-16), id назначается после сортировки
  bacteria.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));

  return bacteria.map((entry, index) => ({ ...entry, id: index + 1 }));
}

/** Записывает список бактерий в CSV-файл. */
export function writeBacteriaCsv(bacteria: BacteriaEntry[]): void {
  ensureDir(join(process.cwd(), "data"));

  const lines = [CSV_HEADER];
  for (const entry of bacteria) {
    lines.push(`${entry.id},${entry.name},${entry.uniqueness}`);
  }

  writeFileSync(BACTERIA_CSV_PATH, lines.join("\n") + "\n", "utf-8");
}

/** Гарантирует, что CSV-файл с бактериями существует и актуален. */
export function ensureBacteriaCsv(): void {
  // scanBacteriaDirectory останавливает игру, если папки gif/bacteria/ не существует
  const bacteria = scanBacteriaDirectory();

  // Для новых ассетов добавляем в JSON пустые названия; уже заполненные не трогаем.
  const assetFileNames = readdirSync(BACTERIA_DIR, { encoding: "utf-8", withFileTypes: true })
    .filter((entry) => entry.isFile() && isBacteriaAssetFile(entry.name))
    .map((entry) => entry.name);
  syncBacteriaNamesFile(assetFileNames);

  // Ошибка записи CSV не прерывает запуск игры
  try {
    writeBacteriaCsv(bacteria);
  } catch (err) {
    console.error("[bacteria] Ошибка при создании bacteria.csv:", err);
  }

  // Полная матрица вероятностей автоматически соответствует текущему набору видов.
  try {
    writeBacteriaProbabilitiesCsv(bacteria.map((entry) => entry.name));
  } catch (err) {
    console.error("[bacteria] Ошибка при создании bacteria_probabilities.csv:", err);
  }
}
