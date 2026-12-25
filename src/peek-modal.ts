/**
 * Окно ввода логина друга и отображение сводки «Подглядеть».
 */
import { peekUser } from "./auth-client.js";
import { createPeekSummary, renderPeekSummary } from "./peek-summary.js";

/** Сообщение при пустом вводе. */
export const PEEK_EMPTY_LOGIN_MESSAGE = "Введи логин друга";

/** Возвращает элемент окна подглядывания. */
function getModalEl(): HTMLElement | null {
  return document.getElementById("peek-modal");
}

/** Проверяет, открыто ли окно подглядывания. */
export function isPeekModalOpen(): boolean {
  const modal = getModalEl();
  return modal ? !modal.hidden : false;
}

/** Показывает красивый баннер с сообщением об ошибке. */
export function showPeekError(message: string): void {
  const banner = document.getElementById("peek-error-banner");
  if (!banner) return;
  banner.textContent = message;
  banner.hidden = false;
}

/** Скрывает баннер ошибки. */
export function hidePeekError(): void {
  const banner = document.getElementById("peek-error-banner");
  if (!banner) return;
  banner.textContent = "";
  banner.hidden = true;
}

/** Очищает поля и результат окна. */
export function resetPeekModal(): void {
  const input = document.getElementById("peek-login-input") as HTMLInputElement | null;
  if (input) input.value = "";
  hidePeekError();
  const summary = document.getElementById("peek-summary");
  if (summary) summary.hidden = true;
}

/** Открывает окно ввода логина. */
export function openPeekModal(): void {
  const modal = getModalEl();
  if (!modal) return;
  resetPeekModal();
  modal.hidden = false;
  document.getElementById("peek-login-input")?.focus();
}

/** Закрывает окно; при `restoreFocus` возвращает фокус в поле ответа. */
export function closePeekModal(restoreFocus: boolean = true): void {
  const modal = getModalEl();
  if (modal) modal.hidden = true;
  resetPeekModal();
  if (restoreFocus) {
    const answerInput = document.getElementById("answer-input") as HTMLInputElement | null;
    answerInput?.focus();
  }
}

/**
 * Привязывает обработчики окна. Вызывать один раз при старте.
 * `onClose` вызывается при закрытии окна (например, для показа следующего баннера).
 */
export function initPeekModal(onClose?: () => void): void {
  document.getElementById("peek-close")?.addEventListener("click", () => {
    closePeekModal();
    onClose?.();
  });

  const form = document.getElementById("peek-form") as HTMLFormElement | null;
  const submitButton = document.getElementById("peek-submit") as HTMLButtonElement | null;

  form?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const input = document.getElementById("peek-login-input") as HTMLInputElement | null;
    const targetLogin = (input?.value ?? "").trim();

    hidePeekError();
    const summary = document.getElementById("peek-summary");
    if (summary) summary.hidden = true;

    if (!targetLogin) {
      showPeekError(PEEK_EMPTY_LOGIN_MESSAGE);
      input?.focus();
      return;
    }

    if (submitButton) submitButton.disabled = true;
    try {
      const data = await peekUser(targetLogin);
      if (summary) {
        renderPeekSummary(summary, createPeekSummary(data));
        summary.hidden = false;
      }
    } catch (err) {
      const message = (err as Error)?.message;
      showPeekError(message && message.length > 0 ? message : "Не удалось подглядеть, попробуй ещё раз");
    } finally {
      if (submitButton) submitButton.disabled = false;
    }
  });
}
