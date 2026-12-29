import type { BacteriaSpeciesView } from "./auth/types.js";
import { getUniqueness } from "./bacteria-uniqueness.js";
import { FIRST_BACTERIUM_SPECIES } from "./first-bacteria-notice.js";

/** Элемент очереди поздравлений о новом виде. */
export interface NewSpeciesNoticeItem {
  /** Код вида. */
  species: string;
  /** Название вида для показа (`displayName || species`). */
  name: string;
  /** Уникальность вида (последняя цифра кода). */
  uniqueness: number;
}

/** Очередь баннеров, ожидающих показа. */
const pending: NewSpeciesNoticeItem[] = [];

/** Ключ `localStorage` со списком уже известных видов пользователя. */
export function newSpeciesSeenKey(login: string): string {
  return `newSpeciesSeen_${login}`;
}

/** Читает список известных видов из `localStorage`. */
export function getSeenSpecies(login: string): string[] {
  try {
    const raw = localStorage.getItem(newSpeciesSeenKey(login));
    if (raw === null) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is string => typeof item === "string" && item.length > 0);
  } catch {
    return [];
  }
}

/** Сохраняет список известных видов в `localStorage`. */
export function markSpeciesSeen(login: string, species: string[]): void {
  const current = new Set(getSeenSpecies(login));
  for (const item of species) {
    if (typeof item === "string" && item.length > 0) current.add(item);
  }
  localStorage.setItem(newSpeciesSeenKey(login), JSON.stringify([...current]));
}

/** Есть ли сохранённый список известных видов (включая пустой bootstrap). */
function hasSeenBootstrap(login: string): boolean {
  return localStorage.getItem(newSpeciesSeenKey(login)) !== null;
}

/** Возвращает видимые виды из коллекции (`count > 0`). */
function visibleSpecies(collection: BacteriaSpeciesView[] | undefined): BacteriaSpeciesView[] {
  if (!Array.isArray(collection)) return [];
  return collection.filter((item) => {
    return (
      Boolean(item) &&
      typeof item.species === "string" &&
      item.species.length > 0 &&
      typeof item.count === "number" &&
      Number.isFinite(item.count) &&
      item.count > 0
    );
  });
}

/**
 * Первый запуск фичи для пользователя: запоминает текущие виды как уже виденные.
 * Не показывает баннеры задним числом. Возвращает `true`, если bootstrap выполнен.
 */
export function bootstrapNewSpeciesNotice(
  collection: BacteriaSpeciesView[] | undefined,
  login: string = localStorage.getItem("authLogin") ?? "",
): boolean {
  if (hasSeenBootstrap(login)) return false;
  const species = visibleSpecies(collection).map((item) => item.species);
  localStorage.setItem(newSpeciesSeenKey(login), JSON.stringify([...new Set(species)]));
  return true;
}

/** Возвращает текст поздравления по уникальности. */
export function getNewSpeciesNoticeText(uniqueness: number, name: string): string {
  switch (uniqueness) {
    case 1:
      return `Ого! Эволюция не стоит на месте — в твоём мире появился новый вид бактерии: ${name}! Думаю, этот вид легко распространится по миру и сможет выжить даже в самых сложных условиях.`;
    case 2:
      return `Вот это находка! В твоём мире появился редкий новый вид: ${name}! Такие бактерии встречаются нечасто, но у них явно есть шанс закрепиться.`;
    case 3:
      return `Невероятно! Появился очень редкий вид бактерии: ${name}! Это большая удача для твоего мира — такие виды рождаются редко и выглядят особенно необычно.`;
    case 4:
      return `Потрясающе! Ты открыл крайне редкий вид: ${name}! Немногим мирам везёт увидеть такое — эволюция явно удивляет тебя.`;
    case 5:
      return `Легендарное событие! В твоём мире появился уникальный вид: ${name}! Такой экземпляр — настоящая редкость, можно гордиться этой находкой.`;
    default:
      return `Ого! В твоём мире появился новый вид бактерии: ${name}! Эволюция не стоит на месте.`;
  }
}

/** Собирает новые виды, для которых ещё не показывали баннер. */
export function collectNewSpecies(
  collection: BacteriaSpeciesView[] | undefined,
  login: string = localStorage.getItem("authLogin") ?? "",
): NewSpeciesNoticeItem[] {
  if (!hasSeenBootstrap(login)) return [];
  const seen = new Set(getSeenSpecies(login));
  const result: NewSpeciesNoticeItem[] = [];
  for (const item of visibleSpecies(collection)) {
    if (item.species === FIRST_BACTERIUM_SPECIES) continue;
    if (seen.has(item.species)) continue;
    if (pending.some((queued) => queued.species === item.species)) continue;
    if (result.some((queued) => queued.species === item.species)) continue;
    const displayName = typeof item.displayName === "string" && item.displayName.length > 0 ? item.displayName : "";
    result.push({
      species: item.species,
      name: displayName || item.species,
      uniqueness: getUniqueness(item.species),
    });
  }
  return result;
}

/**
 * Добавляет новые виды в очередь и помечает их как виденные.
 * Возвращает количество добавленных видов.
 */
export function enqueueNewSpeciesNotices(
  collection: BacteriaSpeciesView[] | undefined,
  login: string = localStorage.getItem("authLogin") ?? "",
): number {
  const items = collectNewSpecies(collection, login);
  if (items.length === 0) return 0;
  pending.push(...items);
  markSpeciesSeen(login, items.map((item) => item.species));
  return items.length;
}

/** Очищает очередь (при смене пользователя / переходах экрана). */
export function clearNewSpeciesNoticeQueue(): void {
  pending.length = 0;
}

/** Возвращает элемент баннера. */
function getNoticeEl(): HTMLElement | null {
  return document.getElementById("new-species-notice");
}

/** Проверяет, открыто ли другое обучающее событие. */
function isOtherNoticeOpen(): boolean {
  const first = document.getElementById("first-bacteria-notice");
  if (first && !first.hidden) return true;
  const reproduction = document.getElementById("first-reproduction-notice");
  if (reproduction && !reproduction.hidden) return true;
  const peek = document.getElementById("peek-notice");
  if (peek && !peek.hidden) return true;
  const peekModal = document.getElementById("peek-modal");
  if (peekModal && !peekModal.hidden) return true;
  const topPlayers = document.getElementById("top-players-modal");
  if (topPlayers && !topPlayers.hidden) return true;
  return false;
}

/** Проверяет, открыт ли баннер нового вида. */
export function isNewSpeciesNoticeOpen(): boolean {
  const notice = getNoticeEl();
  return notice ? !notice.hidden : false;
}

/** Заполняет и открывает баннер для вида. */
export function showNewSpeciesNotice(item: NewSpeciesNoticeItem): void {
  const notice = getNoticeEl();
  if (!notice) return;

  const title = document.getElementById("new-species-title");
  if (title) title.textContent = "Ого! Новый вид!";

  const nameEl = document.getElementById("new-species-name");
  if (nameEl) nameEl.textContent = item.name;

  const textEl = document.getElementById("new-species-text");
  if (textEl) textEl.textContent = getNewSpeciesNoticeText(item.uniqueness, item.name);

  const media = document.getElementById("new-species-media") as HTMLImageElement | null;
  const src = `/gif/bacteria/${item.species}.webp`;
  if (media) {
    media.hidden = false;
    media.src = src;
    media.onerror = () => {
      media.onerror = null;
      // Fallback на mp4-кадр не используется (mp4 могут отсутствовать); скрываем битое изображение.
      media.hidden = true;
    };
  }

  notice.hidden = false;
  document.getElementById("new-species-close")?.focus();
}

/** Закрывает баннер; при `restoreFocus` возвращает фокус в поле ответа и показывает следующий. */
export function hideNewSpeciesNotice(restoreFocus: boolean = true): void {
  const notice = getNoticeEl();
  if (notice) notice.hidden = true;

  const video = document.getElementById("new-species-video") as HTMLVideoElement | null;
  if (video) {
    try {
      video.pause();
    } catch {
      // ignore
    }
  }

  if (restoreFocus) {
    maybeShowNextNewSpeciesNotice();
    if (!isNewSpeciesNoticeOpen()) {
      const answerInput = document.getElementById("answer-input") as HTMLInputElement | null;
      answerInput?.focus();
    }
  }
}

/**
 * Показывает следующий баннер из очереди, если это безопасно.
 * Возвращает `true`, если баннер был открыт.
 */
export function maybeShowNextNewSpeciesNotice(): boolean {
  if (isNewSpeciesNoticeOpen()) return false;
  if (isOtherNoticeOpen()) return false;
  const next = pending.shift();
  if (!next) return false;
  if (!getNoticeEl()) {
    pending.unshift(next);
    return false;
  }
  showNewSpeciesNotice(next);
  return true;
}

/** Привязывает кнопку закрытия. Вызывать один раз при старте. */
export function initNewSpeciesNotice(): void {
  document.getElementById("new-species-close")?.addEventListener("click", () => hideNewSpeciesNotice());
  const video = document.getElementById("new-species-video") as HTMLVideoElement | null;
  const source = document.getElementById("new-species-video-source") as HTMLSourceElement | null;
  const onMissing = (): void => {
    if (video) video.hidden = true;
  };
  video?.addEventListener("error", onMissing);
  source?.addEventListener("error", onMissing);
}
