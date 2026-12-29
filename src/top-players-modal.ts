/**
 * Окно «Лучшие игроки»: загрузка рейтинга и отображение трёх номинаций.
 */
import { loadTopPlayers } from "./auth-client.js";
import { renderTopPlayersSummary } from "./top-players-summary.js";

/** Сообщение об ошибке загрузки рейтинга по умолчанию. */
export const TOP_PLAYERS_LOAD_ERROR_MESSAGE =
  "Не удалось загрузить список лучших игроков. Попробуй ещё раз.";

let isLoading = false;

/** Возвращает элемент модалки рейтинга. */
function getModalEl(): HTMLElement | null {
  return document.getElementById("top-players-modal");
}

/** Проверяет, открыто ли окно рейтинга. */
export function isTopPlayersModalOpen(): boolean {
  const modal = getModalEl();
  return modal ? !modal.hidden : false;
}

/** Показывает баннер ошибки. */
export function showTopPlayersError(message: string): void {
  const banner = document.getElementById("top-players-error-banner");
  if (!banner) return;
  banner.textContent = message;
  banner.hidden = false;
}

/** Скрывает баннер ошибки. */
export function hideTopPlayersError(): void {
  const banner = document.getElementById("top-players-error-banner");
  if (!banner) return;
  banner.textContent = "";
  banner.hidden = true;
}

function setLoading(loading: boolean): void {
  const loadingEl = document.getElementById("top-players-loading");
  if (loadingEl) loadingEl.hidden = !loading;
}

function setContentVisible(visible: boolean): void {
  const content = document.getElementById("top-players-content");
  if (content) content.hidden = !visible;
}

function clearLists(): void {
  for (const id of [
    "top-players-level-list",
    "top-players-time-list",
    "top-players-species-list",
  ]) {
    document.getElementById(id)?.replaceChildren();
  }
  const empty = document.getElementById("top-players-empty");
  if (empty) empty.hidden = true;
}

/** Закрывает окно рейтинга. */
export function closeTopPlayersModal(restoreFocus: boolean = true): void {
  const modal = getModalEl();
  if (modal) modal.hidden = true;
  hideTopPlayersError();
  setLoading(false);
  clearLists();
  setContentVisible(false);
  isLoading = false;

  if (restoreFocus) {
    const answerInput = document.getElementById("answer-input") as HTMLInputElement | null;
    answerInput?.focus();
  }
}

/** Сбрасывает состояние окна рейтинга. */
export function resetTopPlayersModal(): void {
  closeTopPlayersModal(false);
}

/** Открывает окно рейтинга и загружает данные. */
export async function openTopPlayersModal(): Promise<void> {
  const modal = getModalEl();
  if (!modal || isLoading) return;

  modal.hidden = false;
  hideTopPlayersError();
  clearLists();
  setContentVisible(false);
  setLoading(true);
  isLoading = true;
  document.getElementById("top-players-understand")?.focus();

  try {
    const data = await loadTopPlayers();
    renderTopPlayersSummary(modal, data);
    setContentVisible(true);
  } catch (err) {
    const raw = err instanceof Error ? err.message : "";
    const message =
      !raw || raw === "Failed to fetch" || raw.includes("Unexpected")
        ? TOP_PLAYERS_LOAD_ERROR_MESSAGE
        : raw;
    showTopPlayersError(message);
  } finally {
    setLoading(false);
    isLoading = false;
  }
}

/** Инициализирует окно рейтинга. */
export function initTopPlayersModal(onClose?: () => void): void {
  const close = () => {
    closeTopPlayersModal();
    onClose?.();
  };

  document.getElementById("top-players-close")?.addEventListener("click", close);
  document.getElementById("top-players-understand")?.addEventListener("click", close);
}
