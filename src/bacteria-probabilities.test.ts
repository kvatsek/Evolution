import { describe, expect, it } from "vitest";
import {
  NO_REPRODUCTION_INTERVAL,
  REPRODUCTION_INTERVAL_HOURS,
  getReproductionIntervalHours,
  getUniqueness,
  parseBacteriaProbabilities,
  pickChildFromProbabilities,
  pickChildSpecies,
  readBacteriaProbabilities,
} from "./bacteria-probabilities";

describe("getUniqueness", () => {
  it("берёт последнюю цифру имени файла", () => {
    expect(getUniqueness("11111")).toBe(1);
    expect(getUniqueness("11312")).toBe(2);
    expect(getUniqueness("12243")).toBe(3);
    expect(getUniqueness("42332")).toBe(2);
    expect(getUniqueness("51321")).toBe(1);
  });

  it("возвращает NaN для пустой строки и нецифры", () => {
    expect(getUniqueness("")).toBeNaN();
    expect(getUniqueness("1111x")).toBeNaN();
    expect(getUniqueness("1111.")).toBeNaN();
  });
});

describe("REPRODUCTION_INTERVAL_HOURS", () => {
  it("интервалы 1/2/4 для уникальности 1/2/3", () => {
    expect(REPRODUCTION_INTERVAL_HOURS).toEqual({ 1: 1, 2: 2, 3: 4 });
  });
});

describe("getReproductionIntervalHours", () => {
  it("возвращает интервал по уникальности", () => {
    expect(getReproductionIntervalHours("11111")).toBe(1);
    expect(getReproductionIntervalHours("11312")).toBe(2);
    expect(getReproductionIntervalHours("12243")).toBe(4);
  });

  it("для неизвестной уникальности вид не размножается", () => {
    expect(getReproductionIntervalHours("11110")).toBe(NO_REPRODUCTION_INTERVAL);
    expect(getReproductionIntervalHours("11114")).toBe(NO_REPRODUCTION_INTERVAL);
    expect(getReproductionIntervalHours("11115")).toBe(NO_REPRODUCTION_INTERVAL);
    expect(getReproductionIntervalHours("1111x")).toBe(NO_REPRODUCTION_INTERVAL);
    expect(NO_REPRODUCTION_INTERVAL).toBe(Infinity);
  });
});

describe("parseBacteriaProbabilities", () => {
  it("парсит CSV: заголовок parent + колонки детей, строки родителей", () => {
    const content = [
      "parent,a1,b2",
      "a1,70.00,30.00",
      "b2,0.00,100.00",
    ].join("\n");
    const table = parseBacteriaProbabilities(content);

    expect(table.size).toBe(2);
    expect(table.get("a1")?.get("a1")).toBe(70);
    expect(table.get("a1")?.get("b2")).toBe(30);
    expect(table.get("b2")?.get("a1")).toBe(0);
    expect(table.get("b2")?.get("b2")).toBe(100);
  });

  it("пропускает пустые строки; некорректные значения → 0; нулевые вероятности сохраняются как 0", () => {
    const table = parseBacteriaProbabilities(
      ["parent,x1,y2,z3", "", "x1,0.00,abc,", "  ", "z3,5.5,0.00,1.0"].join("\n") + "\n",
    );
    expect(table.get("x1")?.get("x1")).toBe(0);
    expect(table.get("x1")?.get("y2")).toBe(0);
    expect(table.get("x1")?.get("z3")).toBe(0);
    expect(table.get("z3")?.get("x1")).toBe(5.5);
    expect(table.get("z3")?.get("y2")).toBe(0);
    expect(table.get("z3")?.get("z3")).toBe(1);
    expect(table.size).toBe(2);
  });
});

describe("readBacteriaProbabilities", () => {
  it("читает data/bacteria_probabilities.csv", () => {
    const table = readBacteriaProbabilities();
    expect(table.size).toBe(10);
    const row = table.get("11111");
    expect(row).toBeDefined();
    expect(row?.get("11111")).toBe(70);
    expect(row?.get("11312")).toBeCloseTo(7 / 3, 1); // 7% между тремя видами U2
    expect(row?.get("12243")).toBeCloseTo(1.5, 1); // 3% между двумя видами U3
    expect(row?.get("42332")).toBeCloseTo(7 / 3, 1);
    expect(row?.get("12243")).not.toBe(undefined);
    expect(table.has("parent")).toBe(false);
    // нулевые вероятности присутствуют
    expect(table.get("11312")?.get("11111")).toBe(0);
    expect(table.get("12243")?.get("11111")).toBe(0);
  });
});

describe("pickChildFromProbabilities", () => {
  const table = new Map<string, Map<string, number>>([
    ["p1", new Map([["a1", 70], ["b2", 30]])],
    ["zero1", new Map([["a1", 0], ["b2", 0]])],
    ["zeros-and-positive1", new Map([["a1", 0], ["b2", 50], ["c3", 50]])],
    ["empty1", new Map<string, number>()],
  ]);

  it("выбор ребёнка при детерминированном random", () => {
    expect(pickChildFromProbabilities(table, "p1", () => 0)).toBe("a1");
    expect(pickChildFromProbabilities(table, "p1", () => 0.5)).toBe("a1"); // 50 < 70
    expect(pickChildFromProbabilities(table, "p1", () => 0.7)).toBe("b2"); // граница 70
    expect(pickChildFromProbabilities(table, "p1", () => 0.99)).toBe("b2");
  });

  it("корректная обработка нулевых вероятностей", () => {
    // нулевые вероятности пропускаются
    expect(pickChildFromProbabilities(table, "zeros-and-positive1", () => 0)).toBe("b2");
    expect(pickChildFromProbabilities(table, "zeros-and-positive1", () => 0.99)).toBe("c3");
    // random указывает в область нулевой вероятности — невозможно; выбирается по сумме только положительных
  });

  it("fallback при отсутствующей строке родителя", () => {
    expect(pickChildFromProbabilities(table, "no-such-parent", () => 0.5)).toBe("no-such-parent");
    expect(pickChildFromProbabilities(new Map(), "p1", () => 0.5)).toBe("p1");
    expect(pickChildFromProbabilities(table, "empty1", () => 0.5)).toBe("empty1");
  });

  it("fallback при нулевой сумме", () => {
    expect(pickChildFromProbabilities(table, "zero1", () => 0)).toBe("zero1");
    expect(pickChildFromProbabilities(table, "zero1", () => 0.5)).toBe("zero1");
    expect(pickChildFromProbabilities(table, "zero1", () => 0.99)).toBe("zero1");
  });
});

describe("pickChildSpecies", () => {
  it("выбирает ребёнка по таблице data/bacteria_probabilities.csv", () => {
    // вид уникальности 3; он же является самым высоким уровнем
    expect(pickChildSpecies("12243", () => 0)).toBe("12243");
    expect(pickChildSpecies("12243", () => 0.99)).toBe("12243");
    // у 11111 первым положительным ребёнком идёт он сам
    expect(pickChildSpecies("11111", () => 0)).toBe("11111");
    expect(pickChildSpecies("11111", () => 0.71)).toBe("11312");
  });

  it("fallback: нет строки родителя → сам родитель", () => {
    expect(pickChildSpecies("no-such-parent", () => 0.5)).toBe("no-such-parent");
  });
});
