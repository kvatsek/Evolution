import { describe, expect, it } from "vitest";
import { getAllExpressionsForLevel, MAX_LEVEL } from "./csv";

/** Возвращает {a,b} для простого положительного сложения. */
function parseAddition(expression: string): { a: number; b: number } {
  const match = expression.match(/^(\d+)\+(\d+)$/);
  expect(match, expression).not.toBeNull();
  return { a: Number(match![1]), b: Number(match![2]) };
}

/** Возвращает {a,b} для простого положительного вычитания. */
function parseSubtraction(expression: string): { a: number; b: number } {
  const match = expression.match(/^(\d+)-(\d+)$/);
  expect(match, expression).not.toBeNull();
  return { a: Number(match![1]), b: Number(match![2]) };
}

/** Возвращает все примеры уровней 1..level без header. */
function expressionsUpTo(level: number): string[] {
  const expressions: string[] = [];
  for (let lvl = 1; lvl <= level; lvl++) {
    expressions.push(...getAllExpressionsForLevel(lvl));
  }
  return expressions;
}

describe("уровни 5-8", () => {
  it("MAX_LEVEL = 8", () => {
    expect(MAX_LEVEL).toBe(8);
  });

  it("5_example.csv: двухзначное + однозначное, без перехода через десяток, без повторов и пересечений", () => {
    const expressions = getAllExpressionsForLevel(5);
    expect(expressions).toHaveLength(360);

    const seen = new Set<string>();
    const previous = new Set(expressionsUpTo(4));
    for (const expression of expressions) {
      const { a, b } = parseAddition(expression);
      expect(a, expression).toBeGreaterThanOrEqual(20);
      expect(a, expression).toBeLessThanOrEqual(99);
      expect(b, expression).toBeGreaterThanOrEqual(1);
      expect(b, expression).toBeLessThanOrEqual(9);
      expect(Math.floor(a / 10), expression).toBe(Math.floor((a + b) / 10));
      expect(seen.has(expression), expression).toBe(false);
      expect(previous.has(expression), expression).toBe(false);
      seen.add(expression);
    }

    // Полный пул условия задачи минус уже использованные выражения.
    const expected = new Set<string>();
    for (let a = 20; a <= 99; a++) {
      for (let b = 1; b <= 9; b++) {
        const expression = `${a}+${b}`;
        if (Math.floor(a / 10) === Math.floor((a + b) / 10) && !previous.has(expression)) {
          expected.add(expression);
        }
      }
    }
    expect(seen).toEqual(expected);
  });

  it("6_example.csv: оставшиеся двухзначное + однозначное, ровно 50% перевёрнуто, без пересечений", () => {
    const expressions = getAllExpressionsForLevel(6);
    expect(expressions).toHaveLength(396);

    const previous = new Set(expressionsUpTo(5));
    const seen = new Set<string>();
    let normal = 0;
    let swapped = 0;
    const canonicalSeen = new Set<string>();

    for (const expression of expressions) {
      const { a, b } = parseAddition(expression);
      expect(seen.has(expression), expression).toBe(false);
      expect(previous.has(expression), expression).toBe(false);
      seen.add(expression);

      if (a >= 10 && a <= 99 && b >= 1 && b <= 9) {
        normal++;
        canonicalSeen.add(`${a}+${b}`);
      } else if (b >= 10 && b <= 99 && a >= 1 && a <= 9) {
        swapped++;
        canonicalSeen.add(`${b}+${a}`);
      } else {
        throw new Error(`Некорректная форма примера: ${expression}`);
      }
    }

    expect(normal).toBe(198);
    expect(swapped).toBe(198);
    expect(swapped / expressions.length).toBe(0.5);

    const expectedOriginals = new Set<string>();
    for (let a = 10; a <= 99; a++) {
      for (let b = 1; b <= 9; b++) {
        const expression = `${a}+${b}`;
        if (!previous.has(expression)) expectedOriginals.add(expression);
      }
    }
    expect(canonicalSeen).toEqual(expectedOriginals);
  });

  it("7_example.csv: двухзначное - однозначное без перехода через десяток", () => {
    const expressions = getAllExpressionsForLevel(7);
    expect(expressions).toHaveLength(360);

    const seen = new Set<string>();
    const previous = new Set(expressionsUpTo(6));
    for (const expression of expressions) {
      const { a, b } = parseSubtraction(expression);
      expect(a, expression).toBeGreaterThanOrEqual(21);
      expect(a, expression).toBeLessThanOrEqual(99);
      expect(b, expression).toBeGreaterThanOrEqual(1);
      expect(b, expression).toBeLessThanOrEqual(9);
      expect(Math.floor(a / 10), expression).toBe(Math.floor((a - b) / 10));
      expect(a % 10 >= b, expression).toBe(true);
      expect(seen.has(expression), expression).toBe(false);
      expect(previous.has(expression), expression).toBe(false);
      seen.add(expression);
    }

    const expected = new Set<string>();
    for (let a = 21; a <= 99; a++) {
      for (let b = 1; b <= 9; b++) {
        if (a % 10 >= b) expected.add(`${a}-${b}`);
      }
    }
    expect(seen).toEqual(expected);
  });

  it("8_example.csv: остальные двухзначное - однозначное (с переходом через десяток)", () => {
    const expressions = getAllExpressionsForLevel(8);
    expect(expressions).toHaveLength(351);

    const seen = new Set<string>();
    const previous = new Set(expressionsUpTo(7));
    for (const expression of expressions) {
      const { a, b } = parseSubtraction(expression);
      expect(a, expression).toBeGreaterThanOrEqual(21);
      expect(a, expression).toBeLessThanOrEqual(99);
      expect(b, expression).toBeGreaterThanOrEqual(1);
      expect(b, expression).toBeLessThanOrEqual(9);
      expect(a % 10 < b, expression).toBe(true);
      expect(Math.floor(a / 10), expression).not.toBe(Math.floor((a - b) / 10));
      expect(seen.has(expression), expression).toBe(false);
      expect(previous.has(expression), expression).toBe(false);
      seen.add(expression);
    }

    const expected = new Set<string>();
    for (let a = 21; a <= 99; a++) {
      for (let b = 1; b <= 9; b++) {
        if (a % 10 < b) expected.add(`${a}-${b}`);
      }
    }
    expect(seen).toEqual(expected);
  });

  it("нет пересечений expression между всеми уровнями 1..8", () => {
    const expressions = expressionsUpTo(MAX_LEVEL);
    expect(new Set(expressions).size).toBe(expressions.length);
    expect(expressions).toHaveLength(1909);
  });
});
