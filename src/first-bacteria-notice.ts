import type { BacteriaSpeciesView } from "./auth/types.js";

/** Первый вид, после появления которого показывается обучающее событие. */
export const FIRST_BACTERIUM_SPECIES = "11111";

/** Серверные флаги показа обучающих сообщений. */
export interface BacteriaNoticeFlags {
  firstBacteriaNoticeShown?: boolean;
  firstReproductionNoticeShown?: boolean;
  peekNoticeShown?: boolean;
}

interface NoticeFlags {
  firstBacteriaNoticeShown: boolean;
  firstReproductionNoticeShown: boolean;
  peekNoticeShown: boolean;
}

/** Текущее состояние флагов по логину (сервер — источник истины, localStorage — fallback). */
let noticeFlagsByLogin: Record<string, NoticeFlags> = {};

/** Обновляет локальный кэш флагов из ответа сервера. */
export function setBacteriaNoticeFlags(
  flags: BacteriaNoticeFlags | undefined,
  login: string = localStorage.getItem("authLogin") ?? "",
): void {
  if (!flags || !login) return;
  noticeFlagsByLogin[login] = {
    firstBacteriaNoticeShown: flags.firstBacteriaNoticeShown === true,
    firstReproductionNoticeShown: flags.firstReproductionNoticeShown === true,
    peekNoticeShown: flags.peekNoticeShown === true,
  };
}

/** Сбрасывает локальный кэш флагов (при смене пользователя / тестах). */
export function resetBacteriaNoticeFlags(login?: string): void {
  if (login) {
    delete noticeFlagsByLogin[login];
    return;
  }
  noticeFlagsByLogin = {};
}

function getFlags(login: string): NoticeFlags {
  return noticeFlagsByLogin[login] ?? {
    firstBacteriaNoticeShown: false,
    firstReproductionNoticeShown: false,
    peekNoticeShown: false,
  };
}

/** Отправляет отметку на сервер (fire-and-forget). */
async function persistNoticeShown(notice: "firstBacteria" | "firstReproduction" | "peek"): Promise<void> {
  try {
    const token = localStorage.getItem("authToken");
    if (!token) return;
    await fetch("/api/bacteria-notice", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ notice }),
    });
  } catch {
    // Не критично: localStorage остаётся fallback-ом.
  }
}

/** Ключ `localStorage`, отмечающий, что событие уже было показано пользователю. */
export function firstBacteriaStorageKey(login: string): string {
  return `firstBacteriaNoticeShown_${login}`;
}

/** Ключ `localStorage`, отмечающий, что событие первого размножения уже было показано. */
export function firstReproductionStorageKey(login: string): string {
  return `firstBacteriaReproductionNoticeShown_${login}`;
}

/** Ключ `localStorage`, отмечающий, что баннер про подглядывание уже был показан. */
export function peekNoticeStorageKey(login: string): string {
  return `peekNoticeShown_${login}`;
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
  const flags = getFlags(login);
  const localShown = localStorage.getItem(key) === "1";
  if (flags.firstBacteriaNoticeShown === true || localShown) {
    if (flags.firstBacteriaNoticeShown === true && !localShown) {
      localStorage.setItem(key, "1");
    }
    // Миграция: если был только localStorage-флаг, дублируем на сервер.
    if (localShown && flags.firstBacteriaNoticeShown !== true) {
      setBacteriaNoticeFlags({ ...flags, firstBacteriaNoticeShown: true }, login);
      void persistNoticeShown("firstBacteria");
    }
    return false;
  }

  localStorage.setItem(key, "1");
  setBacteriaNoticeFlags({ ...flags, firstBacteriaNoticeShown: true }, login);
  void persistNoticeShown("firstBacteria");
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
  const flags = getFlags(login);
  const localShown = localStorage.getItem(key) === "1";
  if (flags.firstReproductionNoticeShown === true || localShown) {
    if (flags.firstReproductionNoticeShown === true && !localShown) {
      localStorage.setItem(key, "1");
    }
    if (localShown && flags.firstReproductionNoticeShown !== true) {
      setBacteriaNoticeFlags({ ...flags, firstReproductionNoticeShown: true }, login);
      void persistNoticeShown("firstReproduction");
    }
    return false;
  }
  if (!getReproductionNoticeEl()) return false;

  localStorage.setItem(key, "1");
  setBacteriaNoticeFlags({ ...flags, firstReproductionNoticeShown: true }, login);
  void persistNoticeShown("firstReproduction");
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

// --- Баннер разблокировки «Подглядеть» ---

/** Возвращает элемент баннера «Подглядеть». */
function getPeekNoticeEl(): HTMLElement | null {
  return document.getElementById("peek-notice");
}

/** Показывает или скрывает кнопки «Подглядеть» и «Лучшие игроки» на игровом экране. */
export function setPeekButtonVisible(visible: boolean): void {
  const peekButton = document.getElementById("peek-button");
  if (peekButton) peekButton.hidden = !visible;

  const topPlayersButton = document.getElementById("top-players-button");
  if (topPlayersButton) topPlayersButton.hidden = !visible;
}

/** Проверяет, открыт ли баннер нового вида через DOM (без циклического импорта). */
function isNewSpeciesNoticeDomOpen(): boolean {
  const notice = document.getElementById("new-species-notice");
  return notice ? !notice.hidden : false;
}

/** Проверяет, открыты ли другие обучающие баннеры. */
function isAnyOtherNoticeOpen(): boolean {
  return (
    isFirstBacteriaNoticeOpen() ||
    isFirstReproductionNoticeOpen() ||
    isNewSpeciesNoticeDomOpen()
  );
}

/** Проверяет, открыт ли баннер «Подглядеть». */
export function isPeekNoticeOpen(): boolean {
  const notice = getPeekNoticeEl();
  return notice ? !notice.hidden : false;
}

/** Открывает баннер «Подглядеть». */
export function showPeekNotice(): void {
  const notice = getPeekNoticeEl();
  if (!notice) return;
  notice.hidden = false;
  document.getElementById("peek-notice-understand")?.focus();
}

/** Закрывает баннер «Подглядеть», разблокируя кнопку. */
export function hidePeekNotice(restoreFocus: boolean = true): void {
  const notice = getPeekNoticeEl();
  if (notice) notice.hidden = true;
  setPeekButtonVisible(true);

  if (restoreFocus) {
    const answerInput = document.getElementById("answer-input") as HTMLInputElement | null;
    answerInput?.focus();
  }
}

/**
 * Показывает баннер «Подглядеть» один раз, когда произошло первое размножение
 * (`totalCount >= 2`), либо просто показывает кнопку, если баннер уже видели.
 * Возвращает `true`, если баннер был открыт этим вызовом.
 */
export function maybeShowPeekNotice(
  collection: BacteriaSpeciesView[] | undefined,
  login: string = localStorage.getItem("authLogin") ?? "",
): boolean {
  if (!hasFirstReproduction(collection)) {
    setPeekButtonVisible(false);
    return false;
  }

  const key = peekNoticeStorageKey(login);
  const flags = getFlags(login);
  const localShown = localStorage.getItem(key) === "1";
  if (flags.peekNoticeShown === true || localShown) {
    if (flags.peekNoticeShown === true && !localShown) {
      localStorage.setItem(key, "1");
    }
    if (localShown && flags.peekNoticeShown !== true) {
      setBacteriaNoticeFlags({ ...flags, peekNoticeShown: true }, login);
      void persistNoticeShown("peek");
    }
    setPeekButtonVisible(true);
    return false;
  }

  if (!getPeekNoticeEl() || isAnyOtherNoticeOpen()) {
    // Баннер покажем позже (после закрытия других окон), но кнопку уже откроем,
    // чтобы функция не потерялась для уже размножавшихся пользователей.
    setPeekButtonVisible(true);
    return false;
  }

  localStorage.setItem(key, "1");
  setBacteriaNoticeFlags({ ...flags, peekNoticeShown: true }, login);
  void persistNoticeShown("peek");
  setPeekButtonVisible(false);
  showPeekNotice();
  return true;
}

/** Привязывает кнопку баннера «Подглядеть». Вызывать один раз при старте. */
export function initPeekNotice(onClose?: () => void): void {
  document
    .getElementById("peek-notice-understand")
    ?.addEventListener("click", () => {
      hidePeekNotice();
      onClose?.();
    });
}
