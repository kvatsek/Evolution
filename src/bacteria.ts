import { existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { writeBacteriaProbabilitiesCsv } from "./bacteria-probabilities.js";

/** Запись о бактерии. */
export interface BacteriaEntry {
  id: number;
  name: string;
  uniqueness: number;
}

/** Папка с MP4-анимациями бактерий. */
export const BACTERIA_DIR = join(process.cwd(), "gif", "bacteria");
const BACTERIA_CSV_PATH = join(process.cwd(), "data", "bacteria.csv");
const CSV_HEADER = "id,name,uniqueness";

/** Проверяет, что имя файла оканчивается на .mp4 (без учёта регистра). */
export function isMp4File(fileName: string): boolean {
  return fileName.toLowerCase().endsWith(".mp4");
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

  const bacteria: BacteriaEntry[] = [];

  for (const entry of entries) {
    // Проверяем, что это обычный файл
    if (!entry.isFile()) {
      continue;
    }

    const fileName = entry.name;
    if (fileName.trim().length === 0) {
      continue;
    }

    // Проверяем, что это .mp4 файл
    if (!isMp4File(fileName)) {
      continue;
    }

    // Извлекаем имя файла без расширения
    const name = fileName.replace(/\.mp4$/i, "");

    // Последняя цифра в имени — уникальность; если последний символ не цифра — пропускаем файл
    const lastChar = name.length > 0 ? name[name.length - 1] : "";
    const uniqueness = parseInt(lastChar, 10);

    if (name.length === 0 || isNaN(uniqueness)) {
      console.error(`[bacteria] Ошибка: последний символ не цифра, файл пропущен: ${fileName}`);
      continue;
    }

    bacteria.push({ id: 0, name, uniqueness });
  }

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
