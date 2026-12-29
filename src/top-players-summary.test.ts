import { describe, expect, it } from "vitest";
import {
  createTopPlayersSummary,
  formatSpeciesCount,
  formatTopPlayerValue,
  renderTopPlayersSummary,
} from "./top-players-summary.js";

function mount(): HTMLElement {
  const root = document.createElement("div");
  root.innerHTML = `
    <div id="top-players-content">
      <ul id="top-players-level-list"></ul>
      <ul id="top-players-time-list"></ul>
      <ul id="top-players-species-list"></ul>
      <p id="top-players-empty" hidden></p>
    </div>
  `;
  document.body.appendChild(root);
  return root;
}

describe("top-players-summary", () => {
  it("склоняет количество видов", () => {
    expect(formatSpeciesCount(0)).toBe("0 видов");
    expect(formatSpeciesCount(1)).toBe("1 вид");
    expect(formatSpeciesCount(2)).toBe("2 вида");
    expect(formatSpeciesCount(5)).toBe("5 видов");
    expect(formatSpeciesCount(11)).toBe("11 видов");
    expect(formatSpeciesCount(21)).toBe("21 вид");
    expect(formatSpeciesCount(22)).toBe("22 вида");
  });

  it("форматирует значения номинаций", () => {
    expect(formatTopPlayerValue("level", 5)).toBe("Уровень 5");
    expect(formatTopPlayerValue("worldTime", 0)).toBe("0 часов");
    expect(formatTopPlayerValue("worldTime", 2)).toBe("2 часа");
    expect(formatTopPlayerValue("species", 3)).toBe("3 вида");
  });

  it("создаёт модель трёх секций", () => {
    const sections = createTopPlayersSummary({
      highestLevel: [{ login: "a", value: 3 }],
      longestWorldTime: [{ login: "b", value: 10 }],
      mostBacteriaSpecies: [{ login: "c", value: 4 }],
    });
    expect(sections).toHaveLength(3);
    expect(sections[0].title).toBe("Самый высокий уровень");
    expect(sections[1].title).toBe("Самое большое время мира");
    expect(sections[2].title).toBe("Больше всего видов бактерий");
  });

  it("рендерит логины как текст и очищает прежние строки", () => {
    const root = mount();

    renderTopPlayersSummary(root, {
      highestLevel: [{ login: "<img src=x onerror=alert(1)>", value: 7 }],
      longestWorldTime: [{ login: "друг", value: 25 }],
      mostBacteriaSpecies: [],
    });

    const levelItem = root.querySelector("#top-players-level-list li");
    expect(levelItem?.textContent).toContain("<img src=x onerror=alert(1)>");
    expect(levelItem?.textContent).toContain("Уровень 7");
    expect(root.querySelector("#top-players-level-list")?.innerHTML).not.toContain("<img");

    const timeItem = root.querySelector("#top-players-time-list li");
    expect(timeItem?.textContent).toContain("друг");
    expect(timeItem?.textContent).toContain("1 день, 1 час");

    expect(root.querySelectorAll("#top-players-species-list li")).toHaveLength(0);
    expect((root.querySelector("#top-players-empty") as HTMLElement).hidden).toBe(true);

    renderTopPlayersSummary(root, {
      highestLevel: [],
      longestWorldTime: [],
      mostBacteriaSpecies: [],
    });

    expect(root.querySelectorAll("#top-players-level-list li")).toHaveLength(0);
    expect((root.querySelector("#top-players-empty") as HTMLElement).hidden).toBe(false);
    root.remove();
  });
});
