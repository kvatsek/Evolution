import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  buildBacteriaProbabilities,
  parseBacteriaProbabilities,
  writeBacteriaProbabilitiesCsv,
} from "./bacteria-probabilities";

const ORIGINAL_SPECIES = ["11111", "11312", "12243", "21211", "21321", "42332", "51321"];
const NEW_SPECIES = ["12232", "41131", "51313"];
const ALL_SPECIES = [...ORIGINAL_SPECIES, ...NEW_SPECIES];

/** Проверяет сумму строки. */
function rowSum(row: Map<string, number>): number {
  return [...row.values()].reduce((sum, value) => sum + value, 0);
}

describe("генерация bacteria_probabilities.csv", () => {
  it("формирует строки 70% + 20% + 7% + 3%, масштабирует группы и переносит +3% при отсутствии +2", () => {
    const table = buildBacteriaProbabilities(ORIGINAL_SPECIES);
    expect(table.size).toBe(ORIGINAL_SPECIES.length);

    const first = table.get("11111")!;
    expect(first.get("11111")).toBe(70);
    // 20% между тремя другими видами уникальности 1.
    expect(first.get("21211")).toBeCloseTo(20 / 3, 1);
    expect(first.get("21321")).toBeCloseTo(20 / 3, 1);
    expect(first.get("51321")).toBeCloseTo(20 / 3, 1);
    // Сумма 6.67 + 6.67 + 6.66 округляется до 20 с коррекцией остатка.
    expect((first.get("21211") ?? 0) + (first.get("21321") ?? 0) + (first.get("51321") ?? 0)).toBeCloseTo(20, 1);
    expect(first.get("11312")).toBe(3.5); // уникальность +1: 7% между двумя видами
    expect(first.get("42332")).toBe(3.5);
    expect(first.get("12243")).toBe(3); // уникальность +2
    expect(rowSum(first)).toBeCloseTo(100, 5);

    // Для U2 на U4 нет: +3% добавляется к U3; +1% и +20% распределяются по имеющимся видам.
    const u2 = table.get("11312")!;
    expect(u2.get("11312")).toBe(70);
    expect(u2.get("42332")).toBe(20); // другой вид U2
    expect(u2.get("12243")).toBe(10); // 7% + 3% на U3
    expect(rowSum(u2)).toBeCloseTo(100, 5);

    // Самый высокий уровень производит только себе подобных.
    const highest = table.get("12243")!;
    expect(highest.get("12243")).toBe(100);
    for (const [child, value] of highest) if (child !== "12243") expect(value).toBe(0);
  });

  it("перегенерирует всю матрицу при добавлении новых видов и сохраняет сумму 100", () => {
    const table = buildBacteriaProbabilities(ALL_SPECIES);
    expect(table.size).toBe(ORIGINAL_SPECIES.length + NEW_SPECIES.length);
    expect([...table.keys()].sort()).toEqual([...ALL_SPECIES].sort());

    for (const parent of ALL_SPECIES) {
      const row = table.get(parent)!;
      expect(rowSum(row), parent).toBeCloseTo(100, 5);
      expect(row.size, parent).toBe(ALL_SPECIES.length);
    }

    // Новый вид U1 `41131` получает долю 20% среди U1 и участвует в U1-шаблоне.
    const first = table.get("11111")!;
    expect(first.get("41131")).toBeCloseTo(5, 1); // 20% / четыре других U1
    expect(first.get("21211")).toBeCloseTo(5, 1);
    expect(first.get("12243")).toBeCloseTo(1.5, 1); // 3% U+2 / два вида U3
    expect(first.get("51313")).toBeCloseTo(1.5, 1);

    // Новый вид U2 `12232` получает долю 20% среди других U2.
    const u2 = table.get("11312")!;
    expect(u2.get("12232")).toBeCloseTo(10, 1); // 20% / `12232`,`42332`
    expect(u2.get("42332")).toBeCloseTo(10, 1);
    expect(u2.get("12243")).toBeCloseTo(5, 1); // +1% + +2→+1: `12243`,`51313`
    expect(u2.get("51313")).toBeCloseTo(5, 1);

    // `51313` — второй вид U3; виды U3 являются самым высоким уровнем и производят только себя.
    expect(table.get("12243")!.get("12243")).toBe(100);
    expect(table.get("12243")!.get("51313")).toBe(0);
    expect(table.get("51313")!.get("51313")).toBe(100);
    expect(table.get("51313")!.get("12243")).toBe(0);
  });

  it("в неполном наборе uniqueness возвращает недостижимые доли к `child===parent`, сохраняя сумму 100", () => {
    for (const species of [["11111", "12243"], ["11111", "11312"], ["11111", "11312", "12243"], ["11111", "12243", "51313"]]) {
      const table = buildBacteriaProbabilities(species);
      for (const [parent, row] of table) {
        expect(rowSum(row), `${species.join(",")} / ${parent}`).toBeCloseTo(100, 5);
      }
    }
  });

  it("сохраняет CSV в прежнем формате `parent,...`, 2 знака, без потери видов", () => {
    const tempDir = mkdtempSync(join(tmpdir(), "bacteria-probabilities-"));
    const outputPath = join(tempDir, "nested", "bacteria_probabilities.csv");
    try {
      writeBacteriaProbabilitiesCsv(ALL_SPECIES, outputPath);
      const raw = readFileSync(outputPath, "utf-8");
      const lines = raw.trimEnd().split("\n");
      expect(lines[0].split(",")).toEqual(["parent", ...[...ALL_SPECIES].sort()]);
      expect(lines).toHaveLength(ALL_SPECIES.length + 1);
      expect(raw).toContain("11111,70.00,");
      expect(raw).toMatch(/\d+\.\d{2}/);

      const parsed = parseBacteriaProbabilities(raw);
      expect(parsed.size).toBe(ALL_SPECIES.length);
      for (const [parent, row] of parsed) {
        expect(rowSum(row), parent).toBeCloseTo(100, 1);
      }
    } finally {
      rmSync(tempDir, { recursive: true, force: true });
    }
  });
});
