import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  TOP_PLAYERS_LOAD_ERROR_MESSAGE,
  closeTopPlayersModal,
  initTopPlayersModal,
  isTopPlayersModalOpen,
  openTopPlayersModal,
  showTopPlayersError,
} from "./top-players-modal";

function mountModal(): void {
  document.body.innerHTML = `
    <div id="top-players-modal" hidden>
      <button id="top-players-close" type="button">×</button>
      <p id="top-players-loading" hidden>Смотрю, кто в лидерах…</p>
      <div id="top-players-error-banner" hidden></div>
      <div id="top-players-content" hidden>
        <ul id="top-players-level-list"></ul>
        <ul id="top-players-time-list"></ul>
        <ul id="top-players-species-list"></ul>
        <p id="top-players-empty" hidden></p>
      </div>
      <button id="top-players-understand" type="button">Понятно</button>
    </div>
    <input id="answer-input" type="text" />
  `;
}

describe("top-players-modal", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
    mountModal();
    initTopPlayersModal();
  });

  it("открывается, показывает загрузку и рендерит результат", async () => {
    let resolveFetch!: (value: unknown) => void;
    const fetchPromise = new Promise((resolve) => {
      resolveFetch = resolve;
    });
    vi.stubGlobal("fetch", vi.fn().mockReturnValue(fetchPromise));
    localStorage.setItem("authToken", "test-token");

    const openPromise = openTopPlayersModal();
    expect(isTopPlayersModalOpen()).toBe(true);
    expect(document.getElementById("top-players-loading")!.hidden).toBe(false);
    expect(document.getElementById("top-players-content")!.hidden).toBe(true);

    resolveFetch({
      ok: true,
      json: () =>
        Promise.resolve({
          highestLevel: [{ login: "a", value: 5 }],
          longestWorldTime: [{ login: "b", value: 20 }],
          mostBacteriaSpecies: [{ login: "c", value: 3 }],
        }),
    });
    await openPromise;

    expect(document.getElementById("top-players-loading")!.hidden).toBe(true);
    expect(document.getElementById("top-players-content")!.hidden).toBe(false);
    expect(document.querySelectorAll("#top-players-level-list li")).toHaveLength(1);
    expect(document.querySelector("#top-players-level-list")!.textContent).toContain("a");
    expect(document.querySelector("#top-players-level-list")!.textContent).toContain("Уровень 5");
  });

  it("закрывается по кнопке и возвращает фокус в поле ответа", () => {
    localStorage.setItem("authToken", "test-token");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ highestLevel: [], longestWorldTime: [], mostBacteriaSpecies: [] }),
    }));

    void openTopPlayersModal();
    expect(isTopPlayersModalOpen()).toBe(true);
    document.getElementById("top-players-understand")!.click();

    expect(isTopPlayersModalOpen()).toBe(false);
    expect(document.activeElement?.id).toBe("answer-input");
  });

  it("показывает баннер ошибки при сбое загрузки", async () => {
    localStorage.setItem("authToken", "test-token");
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("Failed to fetch")));

    await openTopPlayersModal();

    expect(document.getElementById("top-players-error-banner")!.hidden).toBe(false);
    expect(document.getElementById("top-players-error-banner")!.textContent).toBe(
      TOP_PLAYERS_LOAD_ERROR_MESSAGE,
    );
  });

  it("showTopPlayersError/closeTopPlayersModal сбрасывают состояние", () => {
    showTopPlayersError("ошибка");
    expect(document.getElementById("top-players-error-banner")!.hidden).toBe(false);
    closeTopPlayersModal(false);
    expect(document.getElementById("top-players-error-banner")!.hidden).toBe(true);
    expect(isTopPlayersModalOpen()).toBe(false);
  });
});
