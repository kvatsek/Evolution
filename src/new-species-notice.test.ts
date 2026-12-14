import { beforeEach, describe, expect, it } from "vitest";
import {
  bootstrapNewSpeciesNotice,
  clearNewSpeciesNoticeQueue,
  collectNewSpecies,
  enqueueNewSpeciesNotices,
  getNewSpeciesNoticeText,
  getSeenSpecies,
  hideNewSpeciesNotice,
  initNewSpeciesNotice,
  isNewSpeciesNoticeOpen,
  maybeShowNextNewSpeciesNotice,
  newSpeciesSeenKey,
} from "./new-species-notice.js";

function mount(): void {
  document.body.innerHTML = `
    <div id="first-bacteria-notice" hidden></div>
    <div id="first-reproduction-notice" hidden></div>
    <div id="new-species-notice" hidden>
      <h1 id="new-species-title"></h1>
      <video id="new-species-video"><source id="new-species-video-source" src="" type="video/mp4" /></video>
      <p id="new-species-name"></p>
      <p id="new-species-text"></p>
      <button id="new-species-close" type="button">Класс!</button>
    </div>
    <input id="answer-input" type="text" />
  `;
}

describe("new-species-notice", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
    localStorage.clear();
    clearNewSpeciesNoticeQueue();
    mount();
  });

  it("bootstrap запоминает текущие виды и не показывает баннер задним числом", () => {
    const changed = bootstrapNewSpeciesNotice([{ species: "11111", count: 1 }, { species: "11312", count: 2 }], "ivan");
    expect(changed).toBe(true);
    expect(getSeenSpecies("ivan").sort()).toEqual(["11111", "11312"]);
    expect(enqueueNewSpeciesNotices([{ species: "11111", count: 1 }, { species: "11312", count: 2 }], "ivan")).toBe(0);
    expect(isNewSpeciesNoticeOpen()).toBe(false);
  });

  it("новый вид (не 11111) добавляется один раз и открывает баннер", () => {
    bootstrapNewSpeciesNotice([{ species: "11111", count: 1 }], "ivan");
    expect(enqueueNewSpeciesNotices([{ species: "11111", count: 1 }, { species: "11312", count: 1, displayName: "Зубастикус коккус" }], "ivan")).toBe(1);
    expect(maybeShowNextNewSpeciesNotice()).toBe(true);
    expect(isNewSpeciesNoticeOpen()).toBe(true);
    expect(document.getElementById("new-species-name")?.textContent).toBe("Зубастикус коккус");
    expect((document.getElementById("new-species-video-source") as HTMLSourceElement).getAttribute("src")).toBe("/gif/bacteria/11312.mp4");
    expect(document.getElementById("new-species-text")?.textContent).toContain("редкий новый вид");
    expect(getSeenSpecies("ivan")).toContain("11312");

    hideNewSpeciesNotice(false);
    expect(enqueueNewSpeciesNotices([{ species: "11111", count: 1 }, { species: "11312", count: 3, displayName: "Зубастикус коккус" }], "ivan")).toBe(0);
  });

  it("11111 не вызывает баннер нового вида", () => {
    bootstrapNewSpeciesNotice([], "ivan");
    expect(enqueueNewSpeciesNotices([{ species: "11111", count: 1, displayName: "Кокус конфетус" }], "ivan")).toBe(0);
    expect(maybeShowNextNewSpeciesNotice()).toBe(false);
  });

  it("тексты зависят от уникальности", () => {
    expect(getNewSpeciesNoticeText(1, "А")).toContain("легко распространится по миру");
    expect(getNewSpeciesNoticeText(2, "Б")).toContain("редкий новый вид");
    expect(getNewSpeciesNoticeText(3, "В")).toContain("очень редкий вид");
    expect(getNewSpeciesNoticeText(4, "Г")).toContain("крайне редкий вид");
    expect(getNewSpeciesNoticeText(5, "Д")).toContain("уникальный вид");
    expect(getNewSpeciesNoticeText(99, "Е")).toContain("Эволюция не стоит на месте.");
  });

  it("несколько новых видов показываются по одному", () => {
    bootstrapNewSpeciesNotice([{ species: "11111", count: 1 }], "ivan");
    enqueueNewSpeciesNotices([
      { species: "11111", count: 1 },
      { species: "11312", count: 1, displayName: "Редкая" },
      { species: "12243", count: 1, displayName: "Очень редкая" },
    ], "ivan");
    expect(maybeShowNextNewSpeciesNotice()).toBe(true);
    expect(document.getElementById("new-species-name")?.textContent).toBe("Редкая");
    hideNewSpeciesNotice(true);
    expect(isNewSpeciesNoticeOpen()).toBe(true);
    expect(document.getElementById("new-species-name")?.textContent).toBe("Очень редкая");
    hideNewSpeciesNotice(true);
    expect(isNewSpeciesNoticeOpen()).toBe(false);
  });

  it("не показывается поверх других notice и показывает следующий после закрытия", () => {
    bootstrapNewSpeciesNotice([{ species: "11111", count: 1 }], "ivan");
    enqueueNewSpeciesNotices([{ species: "11111", count: 1 }, { species: "11312", count: 1, displayName: "Редкая" }], "ivan");
    const first = document.getElementById("first-bacteria-notice") as HTMLElement;
    first.hidden = false;
    expect(maybeShowNextNewSpeciesNotice()).toBe(false);
    first.hidden = true;
    expect(maybeShowNextNewSpeciesNotice()).toBe(true);
  });

  it("кнопка Класс! закрывает баннер и возвращает фокус", () => {
    initNewSpeciesNotice();
    bootstrapNewSpeciesNotice([{ species: "11111", count: 1 }], "ivan");
    enqueueNewSpeciesNotices([{ species: "11111", count: 1 }, { species: "11312", count: 1, displayName: "Редкая" }], "ivan");
    maybeShowNextNewSpeciesNotice();
    const input = document.getElementById("answer-input") as HTMLInputElement;
    input.blur();
    (document.getElementById("new-species-close") as HTMLButtonElement).click();
    expect(isNewSpeciesNoticeOpen()).toBe(false);
    expect(document.activeElement).toBe(input);
  });

  it("ключ seen привязан к логину", () => {
    expect(newSpeciesSeenKey("ivan")).toBe("newSpeciesSeen_ivan");
    bootstrapNewSpeciesNotice([{ species: "11111", count: 1 }], "ivan");
    expect(collectNewSpecies([{ species: "11111", count: 1 }, { species: "11312", count: 1 }], "mary")).toEqual([]);
  });
});
