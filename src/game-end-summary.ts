/**
 * Итоговый баннер завершения игры.
 * Собирает модель и вставляет пользовательские строки безопасно через `textContent`.
 */
import type { BacteriaSpeciesView } from "./auth/types.js";
import { getWorldTimeDisplay } from "./world-time.js";

/** Фраза в конце итогового баннера. */
export const GAME_END_FAREWELL = "Скорее возвращайся, эволюция не должна останавливаться!";

/** Кнопка перехода к смене пользователя. */
export const GAME_END_SWITCH_USER_LABEL = "До встречи!";

/** Кнопка повторной игры. */
export const GAME_END_RESTART_LABEL = "Вернуться сейчас";

/** Бактерия в итоговом списке. */
export interface GameEndBacterium {
  /** Код вида, например `11111`. */
  species: string;
  /** `displayName || species`. */
  name: string;
  /** Количество особей, integer `> 0`. */
  count: number;
}

/** Данные для итогового баннера. */
export interface GameEndSummaryInput {
  /** Верные ответы за текущую / последнюю игру. */
  score: number;
  /** Текущее время мира в часах. */
  currentWorldHours: number;
  /** Время мира в часах на начало игры. */
  worldHoursAtStart: number;
  /** Актуальная личная коллекция пользователя. */
  bacteria: BacteriaSpeciesView[];
  /** Не удалось загрузить коллекцию; не путать с пустой. */
  bacteriaLoadFailed?: boolean;
}

/** Готовая модель итогового баннера. */
export interface GameEndSummary {
  title: string;
  currentWorldTime: string;
  worldProgress: string;
  hoursAdvanced: number;
  solvedThisGame: number;
  totalBacteria: number;
  speciesCount: number;
  bacteria: GameEndBacterium[];
  bacteriaLoadFailed: boolean;
  farewell: string;
  restartLabel: string;
  switchUserLabel: string;
}

/** Нормализует неотрицательное целое. */
function normalizeCount(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) return 0;
  return Math.floor(value);
}

/** Нормализует часы мира. */
function normalizeHours(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) return 0;
  return Math.floor(value);
}

/** Форматирует прибавку времени. */
export function formatWorldProgress(hoursAdvanced: number): string {
  const hours = normalizeHours(hoursAdvanced);
  if (hours <= 0) return getWorldTimeDisplay(0);
  return `+${getWorldTimeDisplay(hours)}`;
}

/** Строит модель итогового баннера. */
export function createGameEndSummary(input: GameEndSummaryInput): GameEndSummary {
  const currentWorldHours = normalizeHours(input?.currentWorldHours);
  const worldHoursAtStart = normalizeHours(input?.worldHoursAtStart);
  const hoursAdvanced = Math.max(0, currentWorldHours - worldHoursAtStart);
  const sourceBacteria = Array.isArray(input?.bacteria) ? input.bacteria : [];

  const bacteria: GameEndBacterium[] = sourceBacteria
    .filter((item): item is BacteriaSpeciesView => {
      return Boolean(item) && typeof item.species === "string" && item.species.length > 0;
    })
    .map((item) => {
      const displayName = typeof item.displayName === "string" && item.displayName.length > 0 ? item.displayName : "";
      return {
        species: item.species,
        name: displayName || item.species,
        count: normalizeCount(item.count),
      };
    })
    .filter((item) => item.count > 0)
    .sort((a, b) => a.name.localeCompare(b.name, "ru") || a.species.localeCompare(b.species));

  const totalBacteria = bacteria.reduce((sum, item) => sum + item.count, 0);
  const bacteriaLoadFailed = input?.bacteriaLoadFailed === true;

  return {
    title: "🎉 Игра завершена!",
    currentWorldTime: getWorldTimeDisplay(currentWorldHours),
    worldProgress: formatWorldProgress(hoursAdvanced),
    hoursAdvanced,
    solvedThisGame: normalizeCount(input?.score),
    totalBacteria,
    speciesCount: bacteria.length,
    bacteria,
    bacteriaLoadFailed,
    farewell: GAME_END_FAREWELL,
    restartLabel: GAME_END_RESTART_LABEL,
    switchUserLabel: GAME_END_SWITCH_USER_LABEL,
  };
}

/** Заполняет `textContent`. */
function setText(root: HTMLElement, id: string, value: string | number): void {
  const el = root.querySelector(`#${id}`);
  if (el) el.textContent = String(value);
}

/** Добавляет строку списка бактерий. */
function appendBacteriumRow(list: HTMLElement, bacterium: GameEndBacterium): void {
  const row = document.createElement("li");
  row.className = "game-end-bacterium";

  const nameEl = document.createElement("span");
  nameEl.className = "game-end-bacterium-name";
  nameEl.textContent = bacterium.name;

  const countEl = document.createElement("span");
  countEl.className = "game-end-bacterium-count";
  countEl.textContent = `× ${bacterium.count}`;

  row.appendChild(nameEl);
  row.appendChild(countEl);
  list.appendChild(row);
}

/** Рендерит итоговый баннер; повторный вызов очищает старые строки. */
export function renderGameEndSummary(root: HTMLElement, summary: GameEndSummary): void {
  setText(root, "game-end-title", summary.title);
  setText(root, "game-end-world-time", summary.currentWorldTime);
  setText(root, "game-end-world-progress", summary.worldProgress);
  setText(root, "final-score", summary.solvedThisGame);
  setText(root, "game-end-bacteria-total", summary.bacteriaLoadFailed ? "—" : summary.totalBacteria);
  setText(root, "game-end-species-count", summary.bacteriaLoadFailed ? "—" : summary.speciesCount);
  setText(root, "game-end-message", summary.farewell);

  const list = root.querySelector("#game-end-bacteria-list") as HTMLElement | null;
  if (list) {
    list.replaceChildren();
    for (const bacterium of summary.bacteria) appendBacteriumRow(list, bacterium);
  }

  const empty = root.querySelector("#game-end-bacteria-empty") as HTMLElement | null;
  if (empty) empty.hidden = summary.bacteriaLoadFailed || summary.bacteria.length > 0;

  const loadError = root.querySelector("#game-end-bacteria-error") as HTMLElement | null;
  if (loadError) loadError.hidden = !summary.bacteriaLoadFailed;

  const restartButton = root.querySelector("#restart-button");
  if (restartButton) restartButton.textContent = summary.restartLabel;
  const switchUserButton = root.querySelector("#switch-user-button");
  if (switchUserButton) switchUserButton.textContent = summary.switchUserLabel;
}
