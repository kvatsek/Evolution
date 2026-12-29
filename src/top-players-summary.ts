/**
 * Модель и безопасный рендер окна «Лучшие игроки».
 */
import type { TopPlayerItem, TopPlayersResponse } from "./auth/types.js";
import { getWorldTimeDisplay } from "./world-time.js";

export type TopPlayersCategory = "level" | "worldTime" | "species";

/** Возвращает склонение для числа видов. */
export function formatSpeciesCount(count: number): string {
  const abs = Math.abs(Math.trunc(count));
  const mod100 = abs % 100;
  const mod10 = abs % 10;
  let word = "видов";
  if (mod100 < 11 || mod100 > 14) {
    if (mod10 === 1) word = "вид";
    else if (mod10 >= 2 && mod10 <= 4) word = "вида";
  }
  return `${abs} ${word}`;
}

/** Форматирует значение рекорда для выбранной номинации. */
export function formatTopPlayerValue(category: TopPlayersCategory, value: number): string {
  if (category === "level") {
    return `Уровень ${Math.max(0, Math.trunc(value))}`;
  }
  if (category === "worldTime") {
    const safe = Math.max(0, Math.trunc(value));
    return getWorldTimeDisplay(safe);
  }
  return formatSpeciesCount(value);
}

interface TopPlayersSectionView {
  id: string;
  title: string;
  icon: string;
  category: TopPlayersCategory;
  players: TopPlayerItem[];
}

/** Собирает модель секций рейтинга. */
export function createTopPlayersSummary(data: TopPlayersResponse): TopPlayersSectionView[] {
  return [
    {
      id: "top-players-level-list",
      title: "Самый высокий уровень",
      icon: "⭐",
      category: "level",
      players: data.highestLevel ?? [],
    },
    {
      id: "top-players-time-list",
      title: "Самое большое время мира",
      icon: "⏳",
      category: "worldTime",
      players: data.longestWorldTime ?? [],
    },
    {
      id: "top-players-species-list",
      title: "Больше всего видов бактерий",
      icon: "🦠",
      category: "species",
      players: data.mostBacteriaSpecies ?? [],
    },
  ];
}

function renderSection(
  root: HTMLElement,
  section: TopPlayersSectionView,
): void {
  const list = root.querySelector<HTMLElement>(`#${section.id}`);
  if (!list) return;

  list.replaceChildren();
  for (const player of section.players) {
    const item = document.createElement("li");
    item.className = "top-player-item";

    const loginEl = document.createElement("span");
    loginEl.className = "top-player-login";
    loginEl.textContent = player.login;

    const valueEl = document.createElement("span");
    valueEl.className = "top-player-value";
    valueEl.textContent = formatTopPlayerValue(section.category, player.value);

    item.append(loginEl, valueEl);
    list.appendChild(item);
  }
}

/** Рендерит окно «Лучшие игроки» в уже существующую DOM-разметку. */
export function renderTopPlayersSummary(root: HTMLElement, data: TopPlayersResponse): void {
  const sections = createTopPlayersSummary(data);
  for (const section of sections) {
    renderSection(root, section);
  }

  const empty = root.querySelector<HTMLElement>("#top-players-empty");
  if (empty) {
    const isEmpty = sections.every((section) => section.players.length === 0);
    empty.hidden = !isEmpty;
  }
}
