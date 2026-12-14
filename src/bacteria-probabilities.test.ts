import { describe, expect, it } from "vitest";
import {
  NO_REPRODUCTION_INTERVAL,
  REPRODUCTION_INTERVAL_HOURS,
  buildBacteriaProbabilities,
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
  it("читает data/bacteria_probabilities.csv (согласован с текущим набором видов)", () => {
    const table = readBacteriaProbabilities();
    const species = [...table.keys()].sort();

    // CSV может пересчитываться при добавлении новых .mp4-видов, поэтому проверяем инварианты.
    expect(species.length).toBeGreaterThan(0);
    expect(species).toContain("11111");
    expect(table.has("parent")).toBe(false);

    const expected = buildBacteriaProbabilities(species);
    expect([...expected.keys()].sort()).toEqual(species);

    for (const parent of species) {
      const row = table.get(parent);
      const expectedRow = expected.get(parent);
      expect(row, parent).toBeDefined();
      expect(expectedRow, parent).toBeDefined();
      expect([...row!.keys()].sort()).toEqual(species);

      let sum = 0;
      for (const child of species) {
        const value = row!.get(child) ?? 0;
        expect(value, `${parent}->${child}`).toBeCloseTo(expectedRow!.get(child) ?? 0, 2);
        sum += value;
      }
      expect(sum, parent).toBeCloseTo(100, 1);
    }

    // Базовый инвариант: обычный вид с 70% вероятностью рождает себе подобного.
    expect(table.get("11111")?.get("11111")).toBe(70);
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
    const table = readBacteriaProbabilities();
    const species = [...table.keys()];
    expect(species.length).toBeGreaterThan(0);

    // Результат должен совпадать с выбором по той же таблице (таблица может пересчитываться).
    expect(pickChildSpecies("11111", () => 0)).toBe(pickChildFromProbabilities(table, "11111", () => 0));
    expect(pickChildSpecies("11111", () => 0.99)).toBe(pickChildFromProbabilities(table, "11111", () => 0.99));

    // Самый высокий уровень уникальности в текущем наборе рождает только себе подобных.
    const maxUniqueness = Math.max(...species.map((name) => getUniqueness(name)));
    const highest = species.find((name) => getUniqueness(name) === maxUniqueness);
    expect(highest).toBeDefined();
    expect(pickChildSpecies(highest!, () => 0)).toBe(highest);
    expect(pickChildSpecies(highest!, () => 0.99)).toBe(highest);
  });

  it("fallback: нет строки родителя → сам родитель", () => {
    expect(pickChildSpecies("no-such-parent", () => 0.5)).toBe("no-such-parent");
  });
});
