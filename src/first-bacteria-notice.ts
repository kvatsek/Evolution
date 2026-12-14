import type { BacteriaSpeciesView } from "./auth/types.js";

/** Первый вид, после появления которого показывается обучающее событие. */
export const FIRST_BACTERIUM_SPECIES = "11111";

/** Ключ `localStorage`, отмечающий, что событие уже было показано пользователю. */
export function firstBacteriaStorageKey(login: string): string {
  return `firstBacteriaNoticeShown_${login}`;
}

/** Ключ `localStorage`, отмечающий, что событие первого размножения уже было показано. */
export function firstReproductionStorageKey(login: string): string {
  return `firstBacteriaReproductionNoticeShown_${login}`;
}

/** Проверяет, есть ли в коллекции первая бактерия с положительным количеством. */
export function hasFirstBacteria(collection: BacteriaSpeciesView[] | undefined): boolean {
  if (!Array.isArray(collection)) return false;
  return collection.some(
    (item) =>
      item &&
      item.species === FIRST_BACTERIUM_SPECIES &&
      typeof item.count === "number" &&
      Number.isFinite(item.count) &&
      item.count > 0,
  );
}

/**
 * Проверяет, что после появления первой бактерии в коллекции уже есть
 * результат первого размножения: общее количество особей не меньше двух.
 * Ребёнок может быть таким же видом (`count++`) или новым (`count=1` у нового вида).
 */
export function hasFirstReproduction(collection: BacteriaSpeciesView[] | undefined): boolean {
  if (!hasFirstBacteria(collection)) return false;

  let totalCount = 0;
  for (const item of collection ?? []) {
    if (!item || typeof item.count !== "number" || !Number.isFinite(item.count) || item.count <= 0) continue;
    totalCount += Math.floor(item.count);
  }
  return totalCount >= 2;
}

/** Возвращает DOM-элемент события. */
function getNoticeEl(): HTMLElement | null {
  return document.getElementById("first-bacteria-notice");
}

/** Возвращает раздел основного сообщения. */
function getMainEl(): HTMLElement | null {
  return document.getElementById("first-bacteria-main");
}

/** Возвращает раздел пояснений. */
function getHelpEl(): HTMLElement | null {
  return document.getElementById("first-bacteria-help");
}

/** Показывает основную часть сообщения. */
function showMain(): void {
  const main = getMainEl();
  const help = getHelpEl();
  if (main) main.hidden = false;
  if (help) help.hidden = true;
  document.querySelector(".first-bacteria-card")?.classList.add("first-bacteria-main-view");
}

/** Показывает три вопроса и ответа. */
export function showFirstBacteriaHelp(): void {
  const main = getMainEl();
  const help = getHelpEl();
  if (main) main.hidden = true;
  if (help) help.hidden = false;
  document.querySelector(".first-bacteria-card")?.classList.remove("first-bacteria-main-view");
}

/** Закрывает событие; при `restoreFocus` возвращает фокус в поле ответа. */
export function hideFirstBacteriaNotice(restoreFocus: boolean = true): void {
  const notice = getNoticeEl();
  if (notice) notice.hidden = true;
  showMain();

  if (restoreFocus) {
    const answerInput = document.getElementById("answer-input") as HTMLInputElement | null;
    answerInput?.focus();
  }
}

/** Открывает событие. */
export function showFirstBacteriaNotice(): void {
  const notice = getNoticeEl();
  if (!notice) return;

  showMain();
  notice.hidden = false;
  document.getElementById("first-bacteria-understand")?.focus();
}

/**
 * Показывает событие один раз для пользователя, если первая бактерия уже появилась.
 * Возвращает `true`, если событие было открыто этим вызовом.
 */
export function maybeShowFirstBacteriaNotice(
  collection: BacteriaSpeciesView[] | undefined,
  login: string = localStorage.getItem("authLogin") ?? "",
): boolean {
  if (!hasFirstBacteria(collection)) return false;

  const key = firstBacteriaStorageKey(login);
  if (localStorage.getItem(key) === "1") return false;

  localStorage.setItem(key, "1");
  showFirstBacteriaNotice();
  return true;
}

/** Возвращает модальное окно первого размножения. */
function getReproductionNoticeEl(): HTMLElement | null {
  return document.getElementById("first-reproduction-notice");
}

/** Открывает сообщение о первом размножении. */
export function showFirstReproductionNotice(): void {
  const notice = getReproductionNoticeEl();
  if (!notice) return;
  notice.hidden = false;
  document.getElementById("first-reproduction-understand")?.focus();
}

/** Закрывает сообщение о первом размножении; при `restoreFocus` возвращает фокус в поле ответа. */
export function hideFirstReproductionNotice(restoreFocus: boolean = true): void {
  const notice = getReproductionNoticeEl();
  if (notice) notice.hidden = true;

  if (restoreFocus) {
    const answerInput = document.getElementById("answer-input") as HTMLInputElement | null;
    answerInput?.focus();
  }
}

/**
 * Показывает сообщение о первом размножении один раз для пользователя.
 * Возвращает `true`, если событие было открыто этим вызовом.
 */
export function maybeShowFirstReproductionNotice(
  collection: BacteriaSpeciesView[] | undefined,
  login: string = localStorage.getItem("authLogin") ?? "",
): boolean {
  if (!hasFirstReproduction(collection)) return false;
  if (isFirstBacteriaNoticeOpen()) return false;

  const key = firstReproductionStorageKey(login);
  if (localStorage.getItem(key) === "1") return false;
  if (!getReproductionNoticeEl()) return false;

  localStorage.setItem(key, "1");
  showFirstReproductionNotice();
  return true;
}

/** Проверяет, открыто ли событие первого размножения. */
export function isFirstReproductionNoticeOpen(): boolean {
  const notice = getReproductionNoticeEl();
  return notice ? !notice.hidden : false;
}

/** Привязывает кнопки события. Вызывать один раз при старте. */
export function initFirstBacteriaNotice(onClose?: () => void): void {
  const closeFirst = (): void => {
    hideFirstBacteriaNotice();
    onClose?.();
  };
  const closeReproduction = (): void => {
    hideFirstReproductionNotice();
    onClose?.();
  };
  document
    .getElementById("first-bacteria-understand")
    ?.addEventListener("click", closeFirst);
  document
    .getElementById("first-bacteria-confused")
    ?.addEventListener("click", showFirstBacteriaHelp);
  document
    .getElementById("first-bacteria-back")
    ?.addEventListener("click", showMain);
  document
    .getElementById("first-bacteria-help-understand")
    ?.addEventListener("click", closeFirst);
  document
    .getElementById("first-reproduction-understand")
    ?.addEventListener("click", closeReproduction);
}

/** Проверяет, открыто ли событие. */
export function isFirstBacteriaNoticeOpen(): boolean {
  const notice = getNoticeEl();
  return notice ? !notice.hidden : false;
}
