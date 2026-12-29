import { describe, expect, it } from "vitest";
import { createPeekSummary, formatLastLogin, renderPeekSummary } from "./peek-summary";

function mountSummary(): HTMLElement {
  const root = document.createElement("div");
  root.innerHTML = `
    <h2 id="peek-summary-login"></h2>
    <strong id="peek-level"></strong>
    <strong id="peek-world-time"></strong>
    <strong id="peek-last-login"></strong>
    <strong id="peek-species-count"></strong>
    <ul id="peek-bacteria-list"></ul>
    <p id="peek-bacteria-empty" hidden></p>
  `;
  document.body.appendChild(root);
  return root;
}

describe("peek-summary", () => {
  it("форматирует дату последнего входа по-русски и имеет fallback", () => {
    const iso = "2026-04-04T12:34:56.000Z";
    const expected = new Intl.DateTimeFormat("ru-RU", {
      dateStyle: "short",
      timeStyle: "short",
    }).format(new Date(iso));
    expect(formatLastLogin(iso)).toBe(expected);
    expect(formatLastLogin("")).toBe("—");
    expect(formatLastLogin("не дата")).toBe("—");
  });

  it("строит модель с уровнем/временем/видами и без лишних полей", () => {
    const summary = createPeekSummary({
      login: "друг",
      level: 4,
      worldTime: { correctAnswers: 33, totalHours: 3 },
      lastLogin: "2026-04-04T12:34:56.000Z",
      speciesCount: 5,
      bacteria: [
        { species: "21211", count: 2, displayName: "Вторая" },
        { species: "11111", count: 3, displayName: "Первая" },
      ],
    });

    expect(summary.login).toBe("друг");
    expect(summary.level).toBe(4);
    expect(summary.worldTime).toBe("3 часа");
    expect(summary.lastLogin).toBe(formatLastLogin("2026-04-04T12:34:56.000Z"));
    expect(summary.speciesCount).toBe(5);
    expect(summary.familiarSpeciesCount).toBe(2);
    expect(summary.bacteria).toEqual([
      { name: "Вторая", count: 2 },
      { name: "Первая", count: 3 },
    ]);
    expect("totalBacteria" in summary).toBe(false);
    expect("score" in summary).toBe(false);
  });

  it("рендерит поля и список через textContent, очищая прежние строки", () => {
    const root = mountSummary();
    const summary = createPeekSummary({
      login: "<b>друг</b>",
      level: 2,
      worldTime: { correctAnswers: 25, totalHours: 2 },
      lastLogin: "2026-04-04T12:34:56.000Z",
      speciesCount: 3,
      bacteria: [{ species: "11111", count: 2, displayName: "Первая" }],
    });

    renderPeekSummary(root, summary);
    expect(root.querySelector("#peek-summary-login")!.textContent).toBe("<b>друг</b>");
    expect(root.querySelector("#peek-summary-login")!.innerHTML).toBe("&lt;b&gt;друг&lt;/b&gt;");
    expect(root.querySelector("#peek-level")!.textContent).toBe("2");
    expect(root.querySelector("#peek-world-time")!.textContent).toBe("2 часа");
    expect(root.querySelector("#peek-last-login")!.textContent).toBe(summary.lastLogin);
    expect(root.querySelector("#peek-species-count")!.textContent).toBe("3");
    expect(root.querySelectorAll("#peek-bacteria-list li")).toHaveLength(1);
    expect(root.querySelector("#peek-bacteria-list li")!.textContent).toContain("Первая");
    expect((root.querySelector("#peek-bacteria-empty") as HTMLElement).hidden).toBe(true);

    renderPeekSummary(root, createPeekSummary({
      login: "друг",
      level: 1,
      worldTime: { correctAnswers: 20, totalHours: 2 },
      lastLogin: "",
      speciesCount: 2,
      bacteria: [],
    }));
    expect(root.querySelector("#peek-species-count")!.textContent).toBe("2");
    expect(root.querySelectorAll("#peek-bacteria-list li")).toHaveLength(0);
    const empty = root.querySelector("#peek-bacteria-empty") as HTMLElement;
    expect(empty.hidden).toBe(false);
    expect(empty.textContent).toBe("Знакомых тебе видов пока нет.");

    root.remove();
  });
});
