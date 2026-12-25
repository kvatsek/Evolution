import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { getUserDataDir } from "./auth/csv";
import {
  advanceBacteria,
  ensureBacteriaState,
  getBacteriaStatePath,
  getBacteriaNoticeFlags,
  getVisibleBacteria,
  markBacteriaNoticeShown,
  readBacteriaState,
  writeBacteriaState,
  type BacteriaState,
} from "./bacteria-collection";
import { readBacteriaProbabilities } from "./bacteria-probabilities";

const TEST_LOGIN = `__bacteria_collection_test__${process.pid}`;

function resetUserDir(): void {
  rmSync(getUserDataDir(TEST_LOGIN), { recursive: true, force: true });
}

function writeRawState(content: string): void {
  mkdirSync(getUserDataDir(TEST_LOGIN), { recursive: true });
  writeFileSync(getBacteriaStatePath(TEST_LOGIN), content, "utf-8");
}

/** Всего бактерий в коллекции. */
function totalCount(views: { count: number }[]): number {
  return views.reduce((sum, v) => sum + v.count, 0);
}

beforeEach(() => resetUserDir());
afterEach(() => resetUserDir());

// `random`, выбирающий самого родителя где возможно (детерминированные тесты таймеров)
const randomSelf = (): number => 0;

/** Выбирает `random()`, который даст нужного ребёнка по текущей таблице вероятностей. */
function randomForChild(parent: string, wantedChild: string): () => number {
  const table = readBacteriaProbabilities();
  const row = table.get(parent);
  if (!row) return randomSelf;

  let total = 0;
  for (const probability of row.values()) {
    if (probability > 0 && Number.isFinite(probability)) total += probability;
  }
  if (total <= 0) return randomSelf;

  let cumulative = 0;
  for (const [child, probability] of row) {
    if (!(probability > 0) || !Number.isFinite(probability)) continue;
    if (child === wantedChild) return () => Math.min(0.999999999, (cumulative + probability / 2) / total);
    cumulative += probability;
  }
  return randomSelf;
}

describe("до появления первой бактерии", () => {
  it("до 10 правильных ответов коллекция пустая", () => {
    expect(advanceBacteria(TEST_LOGIN, 0, randomSelf)).toEqual([]);
    expect(advanceBacteria(TEST_LOGIN, 5, randomSelf)).toEqual([]);
    expect(advanceBacteria(TEST_LOGIN, 9, randomSelf)).toEqual([]);
    expect(getVisibleBacteria(TEST_LOGIN)).toEqual([]);
  });
});

describe("появление первой бактерии", () => {
  it("на часе 1 появляется 11111 с count = 1", () => {
    const result = advanceBacteria(TEST_LOGIN, 10, randomSelf);
    expect(result).toMatchObject([{ species: "11111", count: 1 }]);
    const state = readBacteriaState(TEST_LOGIN);
    expect(state.lastProcessedHour).toBe(1);
    expect(state.species["11111"]).toEqual({ count: 1, lastReproductionHour: 1 });
  });

  it("на часе 1 размножения нет; появление не считается размножением", () => {
    advanceBacteria(TEST_LOGIN, 10, randomSelf);
    expect(totalCount(advanceBacteria(TEST_LOGIN, 10, randomSelf))).toBe(1);
  });

  it("на часе 2 11111 размножается", () => {
    advanceBacteria(TEST_LOGIN, 10, randomSelf);
    const result = advanceBacteria(TEST_LOGIN, 20, randomSelf);
    expect(totalCount(result)).toBe(2);
    const state = readBacteriaState(TEST_LOGIN);
    expect(state.species["11111"].lastReproductionHour).toBe(2);
    expect(state.species["11111"].count).toBe(2); // случайность выбирает самого родителя
  });
});

describe("интервалы и таймеры", () => {
  it("вид уникальности 2, рождённый на часе 3, размножается на часе 5", () => {
    writeRawState(
      JSON.stringify({
        lastProcessedHour: 3,
        species: {
          "11111": { count: 1, lastReproductionHour: 1 },
          "11312": { count: 1, lastReproductionHour: 3 },
        },
      } satisfies BacteriaState),
    );
    advanceBacteria(TEST_LOGIN, 50, randomSelf); // час 5
    const state = readBacteriaState(TEST_LOGIN);
    expect(state.species["11312"].lastReproductionHour).toBe(5);
  });

  it("вид уникальности 3, рождённый на часе 2, размножается на часе 6", () => {
    writeRawState(
      JSON.stringify({
        lastProcessedHour: 2,
        species: {
          "11111": { count: 1, lastReproductionHour: 1 },
          "12243": { count: 1, lastReproductionHour: 2 },
        },
      } satisfies BacteriaState),
    );
    advanceBacteria(TEST_LOGIN, 60, randomForChild("12243", "12243")); // час 6; тот же вид
    const state = readBacteriaState(TEST_LOGIN);
    expect(state.species["12243"].lastReproductionHour).toBe(6);
    expect(state.species["12243"].count).toBe(2);
  });

  it("два вида одной уникальности с разными датами рождения размножаются независимо", () => {
    // 11312 и 42332 — обе уникальность 2, интервал 2 часа; рождены/размножались в разные часы
    writeRawState(
      JSON.stringify({
        lastProcessedHour: 3,
        species: {
          "11111": { count: 1, lastReproductionHour: 3 },
          "11312": { count: 1, lastReproductionHour: 2 },
          "42332": { count: 1, lastReproductionHour: 3 },
        },
      } satisfies BacteriaState),
    );

    advanceBacteria(TEST_LOGIN, 40, randomSelf); // час 4
    let state = readBacteriaState(TEST_LOGIN);
    expect(state.species["11312"].lastReproductionHour).toBe(4); // по своему расписанию
    expect(state.species["42332"].lastReproductionHour).toBe(3); // ещё не пора

    advanceBacteria(TEST_LOGIN, 50, randomSelf); // час 5
    state = readBacteriaState(TEST_LOGIN);
    expect(state.species["11312"].lastReproductionHour).toBe(4); // свой интервал ещё не прошёл
    expect(state.species["42332"].lastReproductionHour).toBe(5); // по своему расписанию
  });
});

describe("результат размножения", () => {
  it("рождение того же вида увеличивает count", () => {
    // выбираем ребёнка = родителю по текущей таблице вероятностей
    writeRawState(
      JSON.stringify({
        lastProcessedHour: 1,
        species: { "12243": { count: 1, lastReproductionHour: 0 } },
      } satisfies BacteriaState),
    );
    advanceBacteria(TEST_LOGIN, 40, randomForChild("12243", "12243")); // час 4; 12243 интервал 4
    const state = readBacteriaState(TEST_LOGIN);
    expect(state.species["12243"].count).toBe(2);
  });

  it("рождение нового вида добавляет его с count = 1 и lastReproductionHour = текущий час", () => {
    // Выбираем реального ребёнка != родителю по текущей таблице вероятностей.
    const table = readBacteriaProbabilities();
    const row = table.get("11111");
    const child = [...(row?.entries() ?? [])].find(([name, p]) => name !== "11111" && p > 0)?.[0];
    expect(child).toBeDefined();

    writeRawState(
      JSON.stringify({
        lastProcessedHour: 1,
        species: { "11111": { count: 1, lastReproductionHour: 1 } },
      } satisfies BacteriaState),
    );
    advanceBacteria(TEST_LOGIN, 20, randomForChild("11111", child!)); // час 2
    const state = readBacteriaState(TEST_LOGIN);
    expect(state.species[child!]).toEqual({ count: 1, lastReproductionHour: 2 });
    expect(state.species["11111"].count).toBe(1); // родитель не получил ребёнка
    expect(state.species["11111"].lastReproductionHour).toBe(2); // таймер родителя обновлён
  });

  it("несколько родителей в одном часе, производящие один вид, увеличивают счётчик несколько раз", () => {
    // 21211 и 51321 (уникальность 1); с random=0 они выбирают 11111
    writeRawState(
      JSON.stringify({
        lastProcessedHour: 1,
        species: {
          "11111": { count: 1, lastReproductionHour: 1 },
          "21211": { count: 1, lastReproductionHour: 0 },
          "51321": { count: 1, lastReproductionHour: 0 },
        },
      } satisfies BacteriaState),
    );
    advanceBacteria(TEST_LOGIN, 20, randomSelf); // час 2; три вида размножаются; все → 11111 по random=0
    const state = readBacteriaState(TEST_LOGIN);
    expect(state.species["11111"].count).toBe(4); // было 1; +1 от каждого из трёх родителей
    expect(Object.keys(state.species)).toHaveLength(3); // новых видов не появилось
  });
});

describe("пропущенные часы", () => {
  it("обрабатываются последовательно; нельзя делать один «двойной» тик", () => {
    advanceBacteria(TEST_LOGIN, 10, randomSelf); // час 1
    const result = advanceBacteria(TEST_LOGIN, 40, randomSelf); // час 4; пропущены 2,3
    const state = readBacteriaState(TEST_LOGIN);
    expect(state.lastProcessedHour).toBe(4);
    expect(state.species["11111"].count).toBe(4); // +1 за часы 2,3,4
    expect(state.species["11111"].lastReproductionHour).toBe(4);
    expect(totalCount(result)).toBe(4);
  });

  it("повторный вызов с тем же correctAnswers не даёт повторных размножений", () => {
    advanceBacteria(TEST_LOGIN, 30, randomSelf);
    const after = readBacteriaState(TEST_LOGIN);
    const again = advanceBacteria(TEST_LOGIN, 30, randomSelf);
    expect(readBacteriaState(TEST_LOGIN)).toEqual(after);
    expect(again).toEqual(getVisibleBacteria(TEST_LOGIN));
  });

  it("correctAnswers не уменьшается; вызов с меньшим значением ничего не меняет", () => {
    advanceBacteria(TEST_LOGIN, 30, randomSelf);
    const before = readBacteriaState(TEST_LOGIN);
    advanceBacteria(TEST_LOGIN, 20, randomSelf);
    expect(readBacteriaState(TEST_LOGIN)).toEqual(before);
  });
});

describe("чтение и запись bacteria.json", () => {
  it("запись и чтение roundtrip", () => {
    const state: BacteriaState = {
      lastProcessedHour: 3,
      species: {
        "11111": { count: 4, lastReproductionHour: 3 },
        "21211": { count: 1, lastReproductionHour: 2 },
      },
      firstBacteriaNoticeShown: true,
      firstReproductionNoticeShown: false,
      peekNoticeShown: false,
    };
    writeBacteriaState(TEST_LOGIN, state);
    expect(readBacteriaState(TEST_LOGIN)).toEqual(state);
  });

  it("если файла нет — создать состояние", () => {
    expect(readBacteriaState(TEST_LOGIN)).toEqual({
      lastProcessedHour: 0,
      species: {},
      firstBacteriaNoticeShown: false,
      firstReproductionNoticeShown: false,
      peekNoticeShown: false,
    });
  });

  it("путь к bacteria.json внутри папки пользователя", () => {
    expect(getBacteriaStatePath(TEST_LOGIN)).toBe(join(getUserDataDir(TEST_LOGIN), "bacteria.json"));
  });

  it("существующий пользователь с 10+ ответами получает 11111 без обратной симуляции", () => {
    const result = advanceBacteria(TEST_LOGIN, 32, randomSelf); // час 3
    expect(result).toMatchObject([{ species: "11111", count: 1 }]);
    const state = readBacteriaState(TEST_LOGIN);
    expect(state.lastProcessedHour).toBe(3);
    expect(state.species["11111"]).toEqual({ count: 1, lastReproductionHour: 3 });
    // следующее размножение — на часе 4
    advanceBacteria(TEST_LOGIN, 40, randomSelf);
    expect(readBacteriaState(TEST_LOGIN).species["11111"].count).toBe(2);
  });

  it("повреждённый JSON не ломает приложение; состояние пересоздаётся; ошибка в console.error", () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    writeRawState("{ это не json");
    const result = advanceBacteria(TEST_LOGIN, 10, randomSelf);
    expect(result).toMatchObject([{ species: "11111", count: 1 }]);
    expect(errorSpy).toHaveBeenCalled();
    expect(readBacteriaState(TEST_LOGIN).species["11111"].count).toBe(1);
    errorSpy.mockRestore();
  });

  it("повреждённый файл при чтении → пустое состояние + console.error", () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    writeRawState("]]]");
    expect(readBacteriaState(TEST_LOGIN)).toEqual({
      lastProcessedHour: 0,
      species: {},
      firstBacteriaNoticeShown: false,
      firstReproductionNoticeShown: false,
      peekNoticeShown: false,
    });
    expect(errorSpy).toHaveBeenCalled();
    errorSpy.mockRestore();
  });

  it("в существующем состоянии без 11111 при часе >= 1 добавляется 11111", () => {
    writeRawState(JSON.stringify({ lastProcessedHour: 3, species: {} }));
    advanceBacteria(TEST_LOGIN, 30, randomSelf);
    const state = readBacteriaState(TEST_LOGIN);
    expect(state.species["11111"]).toBeDefined();
    expect(state.species["11111"].count).toBe(1);
  });

  it("если lastProcessedHour отсутствует — установить текущий час без обратной симуляции", () => {
    writeRawState(JSON.stringify({ species: { "11111": { count: 4, lastReproductionHour: 1 } } }));
    advanceBacteria(TEST_LOGIN, 30, randomSelf); // час 3
    const state = readBacteriaState(TEST_LOGIN);
    expect(state.lastProcessedHour).toBe(3);
    // не симулируем часы 2,3 для 11111; текущий count сохранён
    expect(state.species["11111"].count).toBe(4);
  });
});

describe("ensureBacteriaState", () => {
  it("создаёт состояние; добавляет 11111; проставляет lastProcessedHour; записывает", () => {
    const state = ensureBacteriaState(TEST_LOGIN, 30); // час 3
    expect(state.lastProcessedHour).toBe(3);
    expect(state.species["11111"]).toEqual({ count: 1, lastReproductionHour: 3 });
    expect(readBacteriaState(TEST_LOGIN)).toEqual(state);
  });

  it("пустое состояние до часа 1; повреждённый файл пересоздаётся", () => {
    expect(ensureBacteriaState(TEST_LOGIN, 5)).toEqual({
      lastProcessedHour: 0,
      species: {},
      firstBacteriaNoticeShown: false,
      firstReproductionNoticeShown: false,
      peekNoticeShown: false,
    });
    resetUserDir();
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    writeRawState("nope");
    expect(ensureBacteriaState(TEST_LOGIN, 10).species["11111"].count).toBe(1);
    errorSpy.mockRestore();
  });
});

describe("getVisibleBacteria", () => {
  it("не показывает count = 0; отсортировано по виду", () => {
    writeRawState(
      JSON.stringify({
        lastProcessedHour: 3,
        species: {
          "21211": { count: 2, lastReproductionHour: 3 },
          "11111": { count: 4, lastReproductionHour: 3 },
          "12243": { count: 0, lastReproductionHour: 3 },
        },
      }),
    );
    expect(getVisibleBacteria(TEST_LOGIN)).toMatchObject([
      { species: "11111", count: 4 },
      { species: "21211", count: 2 },
    ]);
  });
});

describe("флаги обучающих сообщений", () => {
  it("peekNoticeShown сохраняется и читается", () => {
    expect(getBacteriaNoticeFlags(TEST_LOGIN)).toEqual({
      firstBacteriaNoticeShown: false,
      firstReproductionNoticeShown: false,
      peekNoticeShown: false,
    });

    const flags = markBacteriaNoticeShown(TEST_LOGIN, "peek");
    expect(flags).toEqual({
      firstBacteriaNoticeShown: false,
      firstReproductionNoticeShown: false,
      peekNoticeShown: true,
    });
    expect(readBacteriaState(TEST_LOGIN).peekNoticeShown).toBe(true);
    expect(getBacteriaNoticeFlags(TEST_LOGIN).peekNoticeShown).toBe(true);
  });
});
