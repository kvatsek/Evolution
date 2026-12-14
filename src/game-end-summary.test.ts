import { afterEach, describe, expect, it } from "vitest";
import type { BacteriaSpeciesView } from "./auth/types.js";
import {
  createGameEndSummary,
  formatWorldProgress,
  GAME_END_FAREWELL,
  renderGameEndSummary,
} from "./game-end-summary.js";

function renderedRoot(): HTMLElement {
  const root = document.createElement("section");
  root.innerHTML = `
    <h1 id="game-end-title"></h1>
    <strong id="game-end-world-time"></strong>
    <strong id="game-end-world-progress"></strong>
    <strong id="final-score"></strong>
    <strong id="game-end-bacteria-total"></strong>
    <strong id="game-end-species-count"></strong>
    <ul id="game-end-bacteria-list"></ul>
    <p id="game-end-bacteria-empty"></p>
    <p id="game-end-bacteria-error"></p>
    <p id="game-end-message"></p>
    <button id="restart-button"></button>
    <button id="switch-user-button"></button>
  `;
  document.body.appendChild(root);
  return root;
}

function text(root: HTMLElement, id: string): string {
  return root.querySelector(`#${id}`)!.textContent ?? "";
}

afterEach(() => {
  document.body.innerHTML = "";
});

describe("createGameEndSummary", () => {
  it("пустая игра: нули, 0 часов, пустые бактерии", () => {
    const summary = createGameEndSummary({ score: 0, currentWorldHours: 0, worldHoursAtStart: 0, bacteria: [] });
    expect(summary.solvedThisGame).toBe(0);
    expect(summary.currentWorldTime).toBe("0 часов");
    expect(summary.worldProgress).toBe("0 часов");
    expect(summary.hoursAdvanced).toBe(0);
    expect(summary.totalBacteria).toBe(0);
    expect(summary.speciesCount).toBe(0);
    expect(summary.bacteria).toEqual([]);
    expect(summary.farewell).toBe(GAME_END_FAREWELL);
    expect(summary.restartLabel).toBe("Вернуться сейчас");
    expect(summary.switchUserLabel).toBe("До встречи!");
  });

  it("число решённых = score; неверные ответы не добавляются; invalid score не ломает", () => {
    expect(createGameEndSummary({ score: 3, currentWorldHours: 0, worldHoursAtStart: 0, bacteria: [] }).solvedThisGame).toBe(3);
    expect(createGameEndSummary({ score: 3.9, currentWorldHours: 0, worldHoursAtStart: 0, bacteria: [] }).solvedThisGame).toBe(3);
    expect(createGameEndSummary({ score: -1, currentWorldHours: 0, worldHoursAtStart: 0, bacteria: [] }).solvedThisGame).toBe(0);
    expect(createGameEndSummary({ score: NaN, currentWorldHours: 0, worldHoursAtStart: 0, bacteria: [] }).solvedThisGame).toBe(0);
  });

  it("время мира + прибавка за игру; не floor(score/10)", () => {
    const summary = createGameEndSummary({ score: 5, currentWorldHours: 1, worldHoursAtStart: 0, bacteria: [] });
    expect(summary.currentWorldTime).toBe("1 час");
    expect(summary.solvedThisGame).toBe(5);
    expect(summary.hoursAdvanced).toBe(1);
    expect(summary.worldProgress).toBe("+1 час");
  });

  it("сценарий correctAnswers=7 на входе, score=5 за игру, +1 час за игру", () => {
    const summary = createGameEndSummary({ score: 5, currentWorldHours: 1, worldHoursAtStart: 0, bacteria: [] });
    expect(summary.solvedThisGame).toBe(5);
    expect(summary.hoursAdvanced).toBe(1);
    expect(summary.worldProgress).toBe("+1 час");
  });

  it("restart/last-game snapshot: progress counts from worldHoursAtStart, not total world time", () => {
    const summary = createGameEndSummary({ score: 20, currentWorldHours: 12, worldHoursAtStart: 7, bacteria: [] });
    expect(summary.currentWorldTime).toBe("12 часов");
    expect(summary.hoursAdvanced).toBe(5);
    expect(summary.worldProgress).toBe("+5 часов");
  });

  it("formatWorldProgress: +X только при прибавке; дни/годы через getWorldTimeDisplay", () => {
    expect(formatWorldProgress(0)).toBe("0 часов");
    expect(formatWorldProgress(1)).toBe("+1 час");
    expect(formatWorldProgress(2)).toBe("+2 часа");
    expect(formatWorldProgress(5)).toBe("+5 часов");
    expect(formatWorldProgress(24)).toBe("+1 день");
    expect(formatWorldProgress(365 * 24)).toBe("+1 год");
  });

  it("бактерии: только count>0; integer; name=displayName||species; total; speciesCount; sorted", () => {
    const bacteria: BacteriaSpeciesView[] = [
      { species: "11111", count: 1, displayName: "" },
      { species: "11312", count: 2, displayName: "Зубастикус коккус" },
      { species: "12243", count: 3, displayName: "Микракоккус пукалус" },
      { species: "12232", count: 4.9, displayName: "Стелла сопливус" },
      { species: "21211", count: 0, displayName: "Нет" },
      { species: "21321", count: -1 },
      { species: "41131", count: NaN },
      { species: "42332", count: Infinity },
      { species: "", count: 10 },
      { species: "51313", count: 1, displayName: "<b>Бактериус грязнулис</b>" },
    ];

    const summary = createGameEndSummary({ score: 10, currentWorldHours: 1, worldHoursAtStart: 0, bacteria });
    expect(summary.totalBacteria).toBe(11);
    expect(summary.speciesCount).toBe(5);
    expect(summary.bacteria.find((item) => item.species === "11111")?.name).toBe("11111");
    expect(summary.bacteria.find((item) => item.species === "11312")?.name).toBe("Зубастикус коккус");
    expect(summary.bacteria.find((item) => item.species === "12232")?.count).toBe(4);
    expect(summary.bacteria.find((item) => item.species === "51313")?.name).toBe("<b>Бактериус грязнулис</b>");
    expect(summary.bacteria.map((item) => item.name)).toEqual([...summary.bacteria.map((item) => item.name)].sort((a, b) => a.localeCompare(b, "ru")));
  });

  it("реальные названия из data/bacteria-names + count; числовой код на итоговом экране не показывается", () => {
    const summary = createGameEndSummary({
      score: 1,
      currentWorldHours: 1,
      worldHoursAtStart: 0,
      bacteria: [{ species: "11111", count: 3, displayName: "Кокус конфетус" }],
    });
    expect(summary.bacteria).toEqual([{ species: "11111", name: "Кокус конфетус", count: 3 }]);
  });
});

describe("renderGameEndSummary", () => {
  it("заполняет stats + list + farewell + buttons; count=0 absent; empty separate", () => {
    const root = renderedRoot();
    renderGameEndSummary(
      root,
      createGameEndSummary({
        score: 4,
        currentWorldHours: 3,
        worldHoursAtStart: 1,
        bacteria: [
          { species: "11111", count: 4, displayName: "Кокус конфетус" },
          { species: "11312", count: 2, displayName: "Зубастикус коккус" },
          { species: "12243", count: 0 },
        ],
      }),
    );

    expect(text(root, "game-end-title")).toBe("🎉 Игра завершена!");
    expect(text(root, "game-end-world-time")).toBe("3 часа");
    expect(text(root, "game-end-world-progress")).toBe("+2 часа");
    expect(text(root, "final-score")).toBe("4");
    expect(text(root, "game-end-bacteria-total")).toBe("6");
    expect(text(root, "game-end-species-count")).toBe("2");
    expect(text(root, "game-end-message")).toBe(GAME_END_FAREWELL);
    expect(text(root, "restart-button")).toBe("Вернуться сейчас");
    expect(text(root, "switch-user-button")).toBe("До встречи!");
    expect((root.querySelector("#game-end-bacteria-empty") as HTMLElement).hidden).toBe(true);

    const rows = [...root.querySelectorAll(".game-end-bacterium")];
    expect(rows).toHaveLength(2);
    expect(rows[0].querySelector(".game-end-bacterium-name")?.textContent).toBe("Зубастикус коккус");
    expect(rows[0].querySelector(".game-end-bacterium-species")).toBeNull();
    expect(rows[0].querySelector(".game-end-bacterium-count")?.textContent).toBe("× 2");
    expect(rows[0].textContent).toBe("Зубастикус коккус× 2");
  });

  it("пустая коллекция показывает empty, не error; total=0 species=0", () => {
    const root = renderedRoot();
    renderGameEndSummary(root, createGameEndSummary({ score: 0, currentWorldHours: 0, worldHoursAtStart: 0, bacteria: [] }));
    expect((root.querySelector("#game-end-bacteria-empty") as HTMLElement).hidden).toBe(false);
    expect((root.querySelector("#game-end-bacteria-error") as HTMLElement).hidden).toBe(true);
    expect(text(root, "game-end-bacteria-total")).toBe("0");
    expect(text(root, "game-end-species-count")).toBe("0");
  });

  it("ошибка загрузки отдельно от пустой; totals —, не ложный 0", () => {
    const root = renderedRoot();
    renderGameEndSummary(root, createGameEndSummary({ score: 0, currentWorldHours: 0, worldHoursAtStart: 0, bacteria: [], bacteriaLoadFailed: true }));
    expect((root.querySelector("#game-end-bacteria-empty") as HTMLElement).hidden).toBe(true);
    expect((root.querySelector("#game-end-bacteria-error") as HTMLElement).hidden).toBe(false);
    expect(text(root, "game-end-bacteria-total")).toBe("—");
    expect(text(root, "game-end-species-count")).toBe("—");
  });

  it("вставка пользовательских строк как textContent, не HTML", () => {
    const root = renderedRoot();
    renderGameEndSummary(
      root,
      createGameEndSummary({
        score: 0,
        currentWorldHours: 0,
        worldHoursAtStart: 0,
        bacteria: [{ species: "<img>", count: 1, displayName: "<b>Кокус</b><script>x</script>" }],
      }),
    );
    const nameEl = root.querySelector(".game-end-bacterium-name")!;
    expect(nameEl.textContent).toBe("<b>Кокус</b><script>x</script>");
    expect(nameEl.querySelector("b")).toBeNull();
    expect(nameEl.querySelector("script")).toBeNull();
  });

  it("повторный render очищает старые строки; не трогает rendered-бактерии", () => {
    const root = renderedRoot();
    renderGameEndSummary(root, createGameEndSummary({ score: 1, currentWorldHours: 1, worldHoursAtStart: 0, bacteria: [{ species: "11111", count: 1 }] }));
    renderGameEndSummary(root, createGameEndSummary({ score: 2, currentWorldHours: 1, worldHoursAtStart: 0, bacteria: [] }));
    expect(root.querySelectorAll(".game-end-bacterium")).toHaveLength(0);
    expect(text(root, "final-score")).toBe("2");
  });
});
