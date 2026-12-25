import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  PEEK_EMPTY_LOGIN_MESSAGE,
  closePeekModal,
  initPeekModal,
  isPeekModalOpen,
  openPeekModal,
  showPeekError,
} from "./peek-modal";

function mountModal(): void {
  document.body.innerHTML = `
    <div id="peek-modal" hidden>
      <button id="peek-close" type="button">×</button>
      <form id="peek-form">
        <input id="peek-login-input" type="text" />
        <button id="peek-submit" type="submit">Посмотреть</button>
      </form>
      <div id="peek-error-banner" hidden></div>
      <div id="peek-summary" hidden>
        <h2 id="peek-summary-login"></h2>
        <strong id="peek-level"></strong>
        <strong id="peek-world-time"></strong>
        <strong id="peek-last-login"></strong>
        <strong id="peek-species-count"></strong>
        <ul id="peek-bacteria-list"></ul>
        <p id="peek-bacteria-empty" hidden></p>
      </div>
    </div>
    <input id="answer-input" type="text" />
  `;
}

describe("peek-modal", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
    mountModal();
    initPeekModal();
  });

  it("открывается и закрывается, сбрасывая поля и фокусируя ввод ответа", () => {
    expect(isPeekModalOpen()).toBe(false);
    openPeekModal();
    expect(isPeekModalOpen()).toBe(true);
    expect(document.activeElement?.id).toBe("peek-login-input");

    const input = document.getElementById("peek-login-input") as HTMLInputElement;
    input.value = "друг";
    showPeekError("Ошибка");

    closePeekModal();
    expect(isPeekModalOpen()).toBe(false);
    expect(input.value).toBe("");
    expect(document.getElementById("peek-error-banner")!.hidden).toBe(true);
    expect(document.activeElement?.id).toBe("answer-input");
  });

  it("при пустом логине показывает баннер и не делает запрос", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    openPeekModal();

    (document.getElementById("peek-form") as HTMLFormElement).dispatchEvent(
      new Event("submit", { bubbles: true, cancelable: true }),
    );
    await Promise.resolve();

    expect(fetchMock).not.toHaveBeenCalled();
    expect(document.getElementById("peek-error-banner")!.textContent).toBe(PEEK_EMPTY_LOGIN_MESSAGE);
    expect(document.getElementById("peek-error-banner")!.hidden).toBe(false);
  });

  it("при ошибке API показывает текст ошибки баннером", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      ok: false,
      json: () => Promise.resolve({ error: "Ой, а такого игрока нет, уточни логин своего друга" }),
    }));
    localStorage.setItem("authToken", "test-token");
    openPeekModal();
    (document.getElementById("peek-login-input") as HTMLInputElement).value = "ghost";

    (document.getElementById("peek-form") as HTMLFormElement).dispatchEvent(
      new Event("submit", { bubbles: true, cancelable: true }),
    );
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(document.getElementById("peek-error-banner")!.textContent).toBe(
      "Ой, а такого игрока нет, уточни логин своего друга",
    );
    expect(document.getElementById("peek-error-banner")!.hidden).toBe(false);
    expect(document.getElementById("peek-summary")!.hidden).toBe(true);
  });

  it("при успехе рендерит сводку по другу", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({
        login: "друг",
        level: 3,
        worldTime: { correctAnswers: 25, totalHours: 2 },
        lastLogin: "2026-04-04T12:34:56.000Z",
        bacteria: [{ species: "11111", count: 2, displayName: "Первая" }],
      }),
    });
    vi.stubGlobal("fetch", fetchMock);
    localStorage.setItem("authToken", "test-token");
    openPeekModal();
    (document.getElementById("peek-login-input") as HTMLInputElement).value = "друг";

    (document.getElementById("peek-form") as HTMLFormElement).dispatchEvent(
      new Event("submit", { bubbles: true, cancelable: true }),
    );
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(fetchMock).toHaveBeenCalledWith("/api/peek?login=%D0%B4%D1%80%D1%83%D0%B3", {
      method: "GET",
      headers: { Authorization: "Bearer test-token" },
    });
    expect(document.getElementById("peek-error-banner")!.hidden).toBe(true);
    expect(document.getElementById("peek-summary")!.hidden).toBe(false);
    expect(document.getElementById("peek-summary-login")!.textContent).toBe("друг");
    expect(document.getElementById("peek-level")!.textContent).toBe("3");
    expect(document.getElementById("peek-world-time")!.textContent).toBe("2 часа");
    expect(document.getElementById("peek-species-count")!.textContent).toBe("1");
    expect(document.querySelectorAll("#peek-bacteria-list li")).toHaveLength(1);
  });
});
