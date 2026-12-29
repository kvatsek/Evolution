/**
 * Сводка по миру другого игрока (функция «Подглядеть»).
 * Все пользовательские строки вставляются безопасно через `textContent`.
 */
import type { PeekResponse } from "./auth/types.js";
import { getWorldTimeDisplay } from "./world-time.js";

/** Бактерия в сводке подглядывания. */
export interface PeekBacterium {
  /** `displayName || species`. */
  name: string;
  /** Количество особей, integer `> 0`. */
  count: number;
}

/** Готовая модель сводки подглядывания. */
export interface PeekSummary {
  login: string;
  level: number;
  worldTime: string;
  lastLogin: string;
  /** Реальное количество видов в мире друга. */
  speciesCount: number;
  /** Количество видов, знакомых текущему игроку. */
  familiarSpeciesCount: number;
  bacteria: PeekBacterium[];
}

/** Нормализует неотрицательное целое. */
function normalizeCount(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) return 0;
  return Math.floor(value);
}

/** Форматирует дату последнего входа по-русски; при невалидном значении — `—`. */
export function formatLastLogin(value: unknown): string {
  if (typeof value !== "string" || value.trim() === "") return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("ru-RU", {
    dateStyle: "short",
    timeStyle: "short",
  }).format(date);
}

/** Строит модель сводки подглядывания. */
export function createPeekSummary(data: PeekResponse): PeekSummary {
  const sourceBacteria = Array.isArray(data?.bacteria) ? data.bacteria : [];
  const bacteria: PeekBacterium[] = sourceBacteria
    .filter((item): item is NonNullable<typeof item> => {
      return Boolean(item) && typeof item.species === "string" && item.species.length > 0;
    })
    .map((item) => {
      const displayName =
        typeof item.displayName === "string" && item.displayName.length > 0 ? item.displayName : "";
      return {
        name: displayName || item.species,
        count: normalizeCount(item.count),
      };
    })
    .filter((item) => item.count > 0)
    .sort((a, b) => a.name.localeCompare(b.name, "ru") || a.name.localeCompare(b.name));

  const realSpeciesCount =
    typeof data?.speciesCount === "number" && Number.isFinite(data.speciesCount) && data.speciesCount >= 0
      ? Math.floor(data.speciesCount)
      : bacteria.length;

  return {
    login: typeof data?.login === "string" ? data.login : "",
    level: normalizeCount(data?.level) || 1,
    worldTime: getWorldTimeDisplay(normalizeHours(data?.worldTime?.totalHours)),
    lastLogin: formatLastLogin(data?.lastLogin),
    speciesCount: realSpeciesCount,
    familiarSpeciesCount: bacteria.length,
    bacteria,
  };
}

/** Нормализует часы мира. */
function normalizeHours(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) return 0;
  return Math.floor(value);
}

/** Заполняет `textContent` элемента внутри корня. */
function setText(root: HTMLElement, id: string, value: string | number): void {
  const el = root.querySelector(`#${id}`);
  if (el) el.textContent = String(value);
}

/** Рендерит сводку подглядывания в переданный контейнер. */
export function renderPeekSummary(root: HTMLElement, summary: PeekSummary): void {
  setText(root, "peek-summary-login", summary.login);
  setText(root, "peek-level", summary.level);
  setText(root, "peek-world-time", summary.worldTime);
  setText(root, "peek-last-login", summary.lastLogin);
  setText(root, "peek-species-count", summary.speciesCount);

  const list = root.querySelector("#peek-bacteria-list") as HTMLElement | null;
  if (list) {
    list.replaceChildren();
    for (const bacterium of summary.bacteria) {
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
  }

  const empty = root.querySelector("#peek-bacteria-empty") as HTMLElement | null;
  if (empty) {
    empty.textContent =
      summary.speciesCount > 0
        ? "Знакомых тебе видов пока нет."
        : "В этом мире бактерий пока нет.";
    empty.hidden = summary.bacteria.length > 0;
  }
}
