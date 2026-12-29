import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import {
  FIRST_BACTERIUM_SPECIES,
  firstBacteriaStorageKey,
  firstReproductionStorageKey,
  hasFirstBacteria,
  hasFirstReproduction,
  hideFirstBacteriaNotice,
  hideFirstReproductionNotice,
  hidePeekNotice,
  initFirstBacteriaNotice,
  initPeekNotice,
  isFirstBacteriaNoticeOpen,
  isFirstReproductionNoticeOpen,
  isPeekNoticeOpen,
  maybeShowFirstBacteriaNotice,
  maybeShowFirstReproductionNotice,
  maybeShowPeekNotice,
  peekNoticeStorageKey,
  resetBacteriaNoticeFlags,
  setBacteriaNoticeFlags,
  showFirstBacteriaHelp,
  showFirstBacteriaNotice,
  showFirstReproductionNotice,
} from "./first-bacteria-notice";

/** Создаёт минимальную разметку события. */
function mountNotice(): void {
  document.body.innerHTML = `
    <div id="first-bacteria-notice" hidden>
      <div id="first-bacteria-main"></div>
      <div id="first-bacteria-help" hidden></div>
      <button id="first-bacteria-understand" type="button">Понятно</button>
      <button id="first-bacteria-confused" type="button">Непонятно</button>
      <button id="first-bacteria-back" type="button">Назад</button>
      <button id="first-bacteria-help-understand" type="button">Понятно</button>
    </div>
    <div id="first-reproduction-notice" hidden>
      <button id="first-reproduction-understand" type="button">Погнали скорее решать!</button>
    </div>
    <div id="new-species-notice" hidden></div>
    <div id="peek-notice" hidden>
      <button id="peek-notice-understand" type="button">Понятно</button>
    </div>
    <button id="peek-button" hidden>Подглядеть</button>
    <button id="top-players-button" hidden>Лучшие игроки</button>
    <input id="answer-input" type="text" />
  `;
}

describe("first-bacteria-notice", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
    localStorage.clear();
    resetBacteriaNoticeFlags();
    mountNotice();
  });

  it("распознаёт только первую бактерию `11111` с положительным количеством", () => {
    expect(FIRST_BACTERIUM_SPECIES).toBe("11111");
    expect(hasFirstBacteria([{ species: "11111", count: 1 }])).toBe(true);
    expect(hasFirstBacteria([{ species: "11111", count: 3 }])).toBe(true);
    expect(hasFirstBacteria([{ species: "11111", count: 0 }])).toBe(false);
    expect(hasFirstBacteria([{ species: "11111", count: -1 }])).toBe(false);
    expect(hasFirstBacteria([{ species: "11111", count: NaN }])).toBe(false);
    expect(hasFirstBacteria([{ species: "12232", count: 1 }])).toBe(false);
    expect(hasFirstBacteria([])).toBe(false);
    expect(hasFirstBacteria(undefined)).toBe(false);
  });

  it("показывает событие один раз для игрока, только когда `11111` появилась", () => {
    expect(maybeShowFirstBacteriaNotice([{ species: "12232", count: 1 }], "ivan")).toBe(false);
    expect(isFirstBacteriaNoticeOpen()).toBe(false);

    expect(maybeShowFirstBacteriaNotice([{ species: "11111", count: 1 }], "ivan")).toBe(true);
    expect(isFirstBacteriaNoticeOpen()).toBe(true);
    expect(localStorage.getItem(firstBacteriaStorageKey("ivan"))).toBe("1");

    hideFirstBacteriaNotice(false);
    expect(maybeShowFirstBacteriaNotice([{ species: "11111", count: 2 }], "ivan")).toBe(false);
    expect(isFirstBacteriaNoticeOpen()).toBe(false);

    expect(maybeShowFirstBacteriaNotice([{ species: "11111", count: 1 }], "mary")).toBe(true);
  });

  it("использует отдельный `localStorage`-флаг для каждого логина", () => {
    expect(firstBacteriaStorageKey("ivan")).toBe("firstBacteriaNoticeShown_ivan");
    expect(firstBacteriaStorageKey("ivan")).not.toBe(firstBacteriaStorageKey("mary"));
  });

  it("берёт логин из `authLogin`, если он не передан явно", () => {
    localStorage.setItem("authLogin", "ivan");
    expect(maybeShowFirstBacteriaNotice([{ species: "11111", count: 1 }])).toBe(true);
    expect(localStorage.getItem(firstBacteriaStorageKey("ivan"))).toBe("1");
  });

  it("переключает `Непонятно` на 3 вопроса + ответа, `Назад` и `Понятно`", () => {
    initFirstBacteriaNotice();
    showFirstBacteriaNotice();

    const notice = document.getElementById("first-bacteria-notice")!;
    const main = document.getElementById("first-bacteria-main")!;
    const help = document.getElementById("first-bacteria-help")!;
    expect(notice.hidden).toBe(false);
    expect(main.hidden).toBe(false);
    expect(help.hidden).toBe(true);

    document.getElementById("first-bacteria-confused")!.click();
    expect(main.hidden).toBe(true);
    expect(help.hidden).toBe(false);

    document.getElementById("first-bacteria-back")!.click();
    expect(main.hidden).toBe(false);
    expect(help.hidden).toBe(true);

    document.getElementById("first-bacteria-confused")!.click();
    document.getElementById("first-bacteria-help-understand")!.click();
    expect(notice.hidden).toBe(true);
  });

  it("кнопка `Понятно` на основном экране закрывает событие", () => {
    initFirstBacteriaNotice();
    showFirstBacteriaNotice();
    document.getElementById("first-bacteria-understand")!.click();
    expect(isFirstBacteriaNoticeOpen()).toBe(false);
  });

  it("экспортирует `showFirstBacteriaHelp`", () => {
    showFirstBacteriaNotice();
    showFirstBacteriaHelp();
    expect(document.getElementById("first-bacteria-main")!.hidden).toBe(true);
    expect(document.getElementById("first-bacteria-help")!.hidden).toBe(false);
  });

  it("распознаёт первое размножение: ещё одна такая же бактерия или новый вид", () => {
    expect(hasFirstReproduction([{ species: "11111", count: 1 }])).toBe(false);
    expect(hasFirstReproduction([{ species: "11111", count: 2 }])).toBe(true);
    expect(hasFirstReproduction([{ species: "11111", count: 1 }, { species: "12232", count: 1 }])).toBe(true);
    expect(hasFirstReproduction([{ species: "12232", count: 1 }, { species: "41131", count: 1 }])).toBe(false);
    expect(hasFirstReproduction([{ species: "11111", count: 1 }, { species: "12232", count: 0 }])).toBe(false);
    expect(hasFirstReproduction([{ species: "11111", count: 1 }, { species: "12232", count: NaN }])).toBe(false);
    expect(hasFirstReproduction(undefined)).toBe(false);
  });

  it("после первого размножения показывает сообщение один раз для игрока", () => {
    expect(maybeShowFirstReproductionNotice([{ species: "11111", count: 1 }], "ivan")).toBe(false);
    expect(maybeShowFirstReproductionNotice([{ species: "11111", count: 1 }, { species: "12232", count: 1 }], "ivan")).toBe(true);
    expect(isFirstReproductionNoticeOpen()).toBe(true);
    expect(localStorage.getItem(firstReproductionStorageKey("ivan"))).toBe("1");
    expect(firstReproductionStorageKey("ivan")).not.toBe(firstReproductionStorageKey("mary"));

    hideFirstReproductionNotice(false);
    expect(maybeShowFirstReproductionNotice([{ species: "11111", count: 2 }], "ivan")).toBe(false);
    expect(isFirstReproductionNoticeOpen()).toBe(false);
    expect(maybeShowFirstReproductionNotice([{ species: "11111", count: 2 }], "mary")).toBe(true);
  });

  it("после первого размножения кнопка «Погнали скорее решать!» закрывает сообщение", () => {
    initFirstBacteriaNotice();
    expect(maybeShowFirstReproductionNotice([{ species: "11111", count: 2 }], "ivan")).toBe(true);
    document.getElementById("first-reproduction-understand")!.click();
    expect(isFirstReproductionNoticeOpen()).toBe(false);
  });

  it("баннер «Подглядеть» появляется при totalCount >= 2, один раз, и открывает обе кнопки", () => {
    initPeekNotice();
    const button = document.getElementById("peek-button")!;
    const topPlayersButton = document.getElementById("top-players-button")!;

    expect(maybeShowPeekNotice([{ species: "11111", count: 1 }], "ivan")).toBe(false);
    expect(button.hidden).toBe(true);
    expect(topPlayersButton.hidden).toBe(true);
    expect(isPeekNoticeOpen()).toBe(false);

    expect(maybeShowPeekNotice([{ species: "11111", count: 2 }], "ivan")).toBe(true);
    expect(isPeekNoticeOpen()).toBe(true);
    expect(button.hidden).toBe(true);
    expect(topPlayersButton.hidden).toBe(true);
    expect(localStorage.getItem(peekNoticeStorageKey("ivan"))).toBe("1");
    expect(peekNoticeStorageKey("ivan")).not.toBe(peekNoticeStorageKey("mary"));

    document.getElementById("peek-notice-understand")!.click();
    expect(isPeekNoticeOpen()).toBe(false);
    expect(button.hidden).toBe(false);
    expect(topPlayersButton.hidden).toBe(false);

    expect(maybeShowPeekNotice([{ species: "11111", count: 3 }], "ivan")).toBe(false);
    expect(isPeekNoticeOpen()).toBe(false);
    expect(button.hidden).toBe(false);
    expect(topPlayersButton.hidden).toBe(false);
  });

  it("для пользователя с уже установленным флагом просто показывает обе кнопки (при первом входе)", () => {
    const button = document.getElementById("peek-button")!;
    const topPlayersButton = document.getElementById("top-players-button")!;
    setBacteriaNoticeFlags({ peekNoticeShown: true }, "olduser");

    expect(maybeShowPeekNotice([{ species: "11111", count: 5 }], "olduser")).toBe(false);
    expect(isPeekNoticeOpen()).toBe(false);
    expect(button.hidden).toBe(false);
    expect(topPlayersButton.hidden).toBe(false);
    expect(localStorage.getItem(peekNoticeStorageKey("olduser"))).toBe("1");
  });

  it("не открывается поверх другого обучающего баннера, но кнопки разблокирует", () => {
    const topPlayersButton = document.getElementById("top-players-button")!;
    showFirstReproductionNotice();
    expect(maybeShowPeekNotice([{ species: "11111", count: 2 }], "ivan")).toBe(false);
    expect(isPeekNoticeOpen()).toBe(false);
    expect(localStorage.getItem(peekNoticeStorageKey("ivan"))).toBeNull();

    hideFirstReproductionNotice(false);
    expect(maybeShowPeekNotice([{ species: "11111", count: 2 }], "ivan")).toBe(true);
    hidePeekNotice(false);
    expect(document.getElementById("peek-button")!.hidden).toBe(false);
    expect(topPlayersButton.hidden).toBe(false);
  });
});

describe("разметка первого появления бактерии", () => {
  it("содержит утверждённый текст, две кнопки и ровно три вопроса с ответами", () => {
    const html = readFileSync(join(process.cwd(), "index.html"), "utf-8");
    const noticeHtml = html.slice(
      html.indexOf('id="first-bacteria-notice"'),
      html.indexOf('<div class="game-end" id="game-end"'),
    );

    expect(noticeHtml).toContain("Твоя первая бактерия!");
    expect(noticeHtml).toContain("Каждые 10 правильно решённых примеров");
    expect(noticeHtml).toContain("проходит один час");
    expect(noticeHtml).toContain("новые виды живых организмов");
    expect(noticeHtml).toContain("Пока это маленькие бактерии");
    expect(noticeHtml).toContain("всё более трудные примеры");
    expect(noticeHtml).toContain("Эволюция не остановится!");
    expect(noticeHtml).toContain("Понятно</button>");
    expect(noticeHtml).toContain("Непонятно");
    expect(noticeHtml).toContain("<summary>Открыть ответ</summary>");
    expect((noticeHtml.match(/<summary>Открыть ответ<\/summary>/g) ?? [])).toHaveLength(3);
    expect((noticeHtml.match(/<details>/g) ?? [])).toHaveLength(3);

    expect(noticeHtml).toContain("Что такое эволюция?");
    expect(noticeHtml).toContain("Зачем решать примеры?");
    expect(noticeHtml).toContain(
      "Когда ты решаешь 10 примеров правильно, в твоём мире проходит один час.",
    );
    expect(noticeHtml).toContain(
      "новые живые организмы будут удивлять тебя",
    );
    expect(noticeHtml).toContain("своим неожиданным появлением.");
    expect(noticeHtml).toContain("Что значит «всё более трудные примеры»?");
  });
});

describe("разметка первого размножения", () => {
  it("содержит утверждённый текст и кнопку «Погнали скорее решать!»", () => {
    const html = readFileSync(join(process.cwd(), "index.html"), "utf-8");
    const noticeHtml = html.slice(
      html.indexOf('id="first-reproduction-notice"'),
      html.indexOf('<div class="game-end" id="game-end"'),
    );

    expect(noticeHtml).toContain("ОГО! Бактерии начали размножаться! 🦠");
    expect(noticeHtml).toContain("Теперь живых существ становится больше.");
    expect(noticeHtml).toContain("Может появиться ещё одна");
    expect(noticeHtml).toContain("такая же");
    expect(noticeHtml).toContain("бактерия, а может —");
    expect(noticeHtml).toContain("новый вид");
    expect(noticeHtml).toContain("правом верхнем уголке");
    expect(noticeHtml).toContain("сколько бактерий такого же вида");
    expect(noticeHtml).toContain("сейчас есть в твоём мире");
    expect(noticeHtml).toContain("если стоит");
    expect(noticeHtml).toContain("таких бактерий две");
    expect(noticeHtml).toContain("У нового вида обычно стоит");
    expect(noticeHtml).toContain("Погнали скорее решать!");
  });
});

describe("разметка баннера «Подглядеть»", () => {
  it("содержит утверждённый текст и кнопку «Понятно»", () => {
    const html = readFileSync(join(process.cwd(), "index.html"), "utf-8");
    const noticeHtml = html.slice(
      html.indexOf('id="peek-notice"'),
      html.indexOf('id="peek-modal"'),
    );

    expect(noticeHtml).toContain("Можно подглядывать за мирами друзей!");
    expect(noticeHtml).toContain("Теперь ты можешь заглянуть к друзьям");
    expect(noticeHtml).toContain("какой у них уровень");
    expect(noticeHtml).toContain("сколько времени прошло в их мире");
    expect(noticeHtml).toContain("какие знакомые тебе виды бактерий");
    expect(noticeHtml).toContain("Понятно");
    expect(html).toContain('id="peek-button"');
    expect(html).toContain(">Подглядеть</button>");
  });
});
