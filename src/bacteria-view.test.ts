import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearBacteria,
  hideBacteriaLayer,
  renderBacteria,
  showBacteriaLayer,
} from "./bacteria-view";

function setupDom(): HTMLElement {
  document.body.innerHTML = `<div id="bacteria-layer" hidden></div><div class="game"></div>`;
  return document.getElementById("bacteria-layer")!;
}

function layerChildren(): HTMLElement[] {
  const layer = document.getElementById("bacteria-layer")!;
  return [...layer.querySelectorAll(".bacterium")] as HTMLElement[];
}

beforeEach(() => setupDom());
afterEach(() => {
  clearBacteria();
  document.body.innerHTML = "";
  vi.restoreAllMocks();
});

describe("renderBacteria", () => {
  it("создаётся один <video> на вид", () => {
    renderBacteria([
      { species: "11111", count: 4 },
      { species: "21211", count: 1 },
      { species: "11312", count: 2 },
    ]);
    const children = layerChildren();
    expect(children).toHaveLength(3);
    expect(children.map((c) => c.dataset.species).sort()).toEqual(["11111", "11312", "21211"]);
    for (const child of children) {
      expect(child.querySelectorAll("video")).toHaveLength(1);
      const video = child.querySelector("video")!;
      expect(video.autoplay).toBe(true);
      expect(video.muted).toBe(true);
      expect(video.loop).toBe(true);
      expect(video.querySelector("source")?.src.endsWith(`/gif/bacteria/${child.dataset.species}.mp4`)).toBe(true);
    }
  });

  it("показывает подпись редкости по уникальности без числа", () => {
    renderBacteria([
      { species: "11111", count: 1 }, // уникальность 1
      { species: "11312", count: 1 }, // уникальность 2
      { species: "12243", count: 1 }, // уникальность 3
      { species: "future4", count: 1 }, // уникальность 4 (будущие виды)
      { species: "future5", count: 1 }, // уникальность 5 (будущие виды)
    ]);

    const labels = new Map<string, string | null>();
    for (const child of layerChildren()) {
      labels.set(child.dataset.species ?? "", child.querySelector(".bacterium-uniqueness")!.textContent);
    }

    expect(labels.get("11111")).toBe("Обычная");
    expect(labels.get("11312")).toBe("Редкая");
    expect(labels.get("12243")).toBe("Очень редкая");
    expect(labels.get("future4")).toBe("Крайне редкая");
    expect(labels.get("future5")).toBe("Уникальный экземпляр");

    for (const child of layerChildren()) {
      expect(child.querySelector(".bacterium-uniqueness")!.textContent).not.toMatch(/[0-9]/);
      expect(child.querySelector(".bacterium-count")!.textContent).toBe("1"); // счётчик отдельно
    }
  });

  it("неизвестная уникальность показывается безопасной подписью", () => {
    renderBacteria([{ species: "futureX", count: 1 }]);
    expect(layerChildren()[0].querySelector(".bacterium-uniqueness")!.textContent).toBe("Неизвестно");
  });

  it("показывает название сверху и пустое название не скрывает бактерию", () => {
    renderBacteria([
      { species: "11111", count: 1, displayName: "Кокус конфетус" },
      { species: "11312", count: 1, displayName: "" },
      { species: "12243", count: 1 },
    ]);

    const withName = layerChildren().find((child) => child.dataset.species === "11111")!;
    expect(withName.querySelector(".bacterium-name")!.textContent).toBe("Кокус конфетус");
    expect(withName.title).toBe("Кокус конфетус");

    const emptyName = layerChildren().find((child) => child.dataset.species === "11312")!;
    expect(emptyName.querySelector(".bacterium-name")!.textContent).toBe("");
    expect(emptyName.querySelector("video")).not.toBeNull();

    const missingName = layerChildren().find((child) => child.dataset.species === "12243")!;
    expect(missingName.querySelector(".bacterium-name")!.textContent).toBe("");
    expect(missingName.querySelector("video")).not.toBeNull();
  });

  it("название вставляется как текст, не как HTML", () => {
    renderBacteria([{ species: "11111", count: 1, displayName: "<b>Кокус</b>" }]);
    const nameEl = layerChildren()[0].querySelector(".bacterium-name")!;
    expect(nameEl.textContent).toBe("<b>Кокус</b>");
    expect(nameEl.querySelector("b")).toBeNull();
  });

  it("счётчик и название обновляются; вид не пересоздаётся и не перемещается", () => {
    renderBacteria([{ species: "11111", count: 4, displayName: "Кокус" }]);
    const first = layerChildren()[0];
    const firstLeft = first.style.left;
    const firstTop = first.style.top;
    const videoEl = first.querySelector("video");
    const badge = first.querySelector(".bacterium-count")!;
    const uniquenessEl = first.querySelector(".bacterium-uniqueness")!;
    const nameEl = first.querySelector(".bacterium-name")!;
    expect(badge.textContent).toBe("4");

    renderBacteria([{ species: "11111", count: 5, displayName: "Кокус конфетус" }]);
    const second = layerChildren()[0];
    expect(layerChildren()).toHaveLength(1);
    expect(second).toBe(first); // тот же элемент
    expect(second.querySelector("video")).toBe(videoEl); // видео не пересоздано
    expect(second.querySelector(".bacterium-uniqueness")).toBe(uniquenessEl); // подпись редкости не пересоздана
    expect(second.querySelector(".bacterium-name")).toBe(nameEl); // название не пересоздано
    expect(second.querySelector(".bacterium-name")!.textContent).toBe("Кокус конфетус");
    expect(second.style.left).toBe(firstLeft); // не перемещается
    expect(second.style.top).toBe(firstTop);
    expect(second.querySelector(".bacterium-count")!.textContent).toBe("5");
    // счётчик отображается полностью, без сокращений
    renderBacteria([{ species: "11111", count: 12345 }]);
    expect(layerChildren()[0].querySelector(".bacterium-count")!.textContent).toBe("12345");
  });

  it("новый вид добавляется; отсутствующий вид удаляется", () => {
    renderBacteria([{ species: "11111", count: 1 }, { species: "21211", count: 1 }]);
    expect(layerChildren()).toHaveLength(2);

    renderBacteria([{ species: "11111", count: 1 }, { species: "12243", count: 3 }]);
    const species = layerChildren().map((c) => c.dataset.species).sort();
    expect(species).toEqual(["11111", "12243"]);
  });

  it("виды с count = 0 не отображаются; отрицательные и нечисловые — не отображаются", () => {
    renderBacteria([
      { species: "11111", count: 0 },
      { species: "21211", count: -1 },
      { species: "12243", count: NaN },
      { species: "51321", count: 1 },
    ]);
    expect(layerChildren().map((c) => c.dataset.species)).toEqual(["51321"]);

    renderBacteria([{ species: "51321", count: 0 }]);
    expect(layerChildren()).toHaveLength(0);
  });

  it("позиция: внутри viewport, не пересекает карточку .game с отступом (если место есть); позиции не сохраняются", () => {
    // happy-dom rect карточки — нули; проверяем, что заданы left/top внутри viewport
    renderBacteria([{ species: "11111", count: 1 }]);
    const child = layerChildren()[0];
    const left = parseFloat(child.style.left);
    const top = parseFloat(child.style.top);
    expect(Number.isFinite(left)).toBe(true);
    expect(Number.isFinite(top)).toBe(true);
    expect(left).toBeGreaterThanOrEqual(0);
    expect(top).toBeGreaterThanOrEqual(0);
    const viewportWidth = window.innerWidth || document.documentElement.clientWidth || 0;
    const viewportHeight = window.innerHeight || document.documentElement.clientHeight || 0;
    if (viewportWidth > 100) expect(left).toBeLessThanOrEqual(viewportWidth - 100);
    if (viewportHeight > 100) expect(top).toBeLessThanOrEqual(viewportHeight - 100);
  });

  it("новые бактерии не пересекают таймер `#world-time`, если свободное место есть", () => {
    document.body.innerHTML = `
      <div id="bacteria-layer" hidden></div>
      <div class="game"></div>
      <div id="world-time"></div>
    `;

    const worldTimeEl = document.getElementById("world-time")!;
    worldTimeEl.getBoundingClientRect = () =>
      ({
        left: 0,
        top: 0,
        width: 300,
        height: 120,
        right: 300,
        bottom: 120,
        x: 0,
        y: 0,
        toJSON() { return {}; },
      }) as DOMRect;

    window.innerWidth = 800;
    window.innerHeight = 600;

    let randomCall = 0;
    vi.spyOn(Math, "random").mockImplementation(() => (randomCall++ < 2 ? 0 : 0.8));

    renderBacteria([{ species: "11111", count: 1 }]);
    const child = layerChildren()[0];
    const left = parseFloat(child.style.left);
    const top = parseFloat(child.style.top);
    const size = 100;

    const overlapsWorldTime =
      !(left + size <= 0 || 300 <= left || top + size <= 0 || 120 <= top);
    expect(overlapsWorldTime).toBe(false);
    expect(randomCall).toBe(4); // первая позиция внутри времени отклонена, вторая — принята
  });

  it("отсутствующий видеофайл: пропускаем + предупреждение", () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    renderBacteria([{ species: "no-such-species1", count: 1 }]);
    const child = layerChildren()[0];
    expect(child).toBeDefined();
    const video = child.querySelector("video")!;
    video.dispatchEvent(new Event("error"));
    expect(layerChildren()).toHaveLength(0);
    expect(warnSpy).toHaveBeenCalled();
  });
});

describe("clearBacteria", () => {
  it("очищает слой", () => {
    renderBacteria([{ species: "11111", count: 4 }, { species: "21211", count: 1 }]);
    clearBacteria();
    expect(layerChildren()).toHaveLength(0);
    expect(document.getElementById("bacteria-layer")!.children).toHaveLength(0);
  });
});

describe("слой", () => {
  it("скрывается и показывается", () => {
    const layer = document.getElementById("bacteria-layer")!;
    expect(layer.hidden).toBe(true);
    showBacteriaLayer();
    expect(layer.hidden).toBe(false);
    hideBacteriaLayer();
    expect(layer.hidden).toBe(true);
  });
});
