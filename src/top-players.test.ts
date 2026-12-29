import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { addUser, getUserDataDir } from "./auth/csv.js";
import {
  TOP_PLAYERS_CACHE_TTL_MS,
  getTopPlayers,
  pickRandomLeaders,
  resetTopPlayersCache,
} from "./top-players.js";
import { countBacteriaSpecies } from "./bacteria-collection.js";
import type { TopPlayerItem } from "./auth/types.js";

process.env.TEST_USERS_CSV = "users.topplayers.unit.test.csv";
const TEST_CSV = join(process.cwd(), "data", "users.topplayers.unit.test.csv");

const USERS = ["tp_a", "tp_b", "tp_c", "tp_d"];

function cleanup(): void {
  rmSync(TEST_CSV, { force: true });
  for (const login of USERS) {
    rmSync(getUserDataDir(login), { recursive: true, force: true });
  }
  resetTopPlayersCache();
}

function seedUsers(): void {
  addUser({
    login: "tp_a",
    passwordHash: "hash",
    lastLogin: "",
    totalScore: 0,
    level: 5,
    worldTime: { correctAnswers: 100, totalHours: 10 },
  });
  addUser({
    login: "tp_b",
    passwordHash: "hash",
    lastLogin: "",
    totalScore: 0,
    level: 3,
    worldTime: { correctAnswers: 200, totalHours: 20 },
  });
  addUser({
    login: "tp_c",
    passwordHash: "hash",
    lastLogin: "",
    totalScore: 0,
    level: 5,
    worldTime: { correctAnswers: 50, totalHours: 5 },
  });
  addUser({
    login: "tp_d",
    passwordHash: "hash",
    lastLogin: "",
    totalScore: 0,
    level: 1,
    worldTime: { correctAnswers: 20, totalHours: 2 },
  });

  writeBacteria("tp_a", { "11111": 2, "22222": 1, "00000": 0, "bad": -1 });
  writeBacteria("tp_b", { "11111": 1 });
  writeBacteria("tp_c", { "11111": 1, "33333": 4 });
  // tp_d has no bacteria.json on purpose
}

function writeBacteria(login: string, species: Record<string, number>): void {
  const dir = getUserDataDir(login);
  mkdirSync(dir, { recursive: true });
  const state = {
    lastProcessedHour: 1,
    species: Object.fromEntries(
      Object.entries(species).map(([name, count]) => [name, { count, lastReproductionHour: 1 }]),
    ),
  };
  writeFileSync(join(dir, "bacteria.json"), JSON.stringify(state), "utf-8");
}

describe("top-players", () => {
  beforeEach(() => {
    vi.useRealTimers();
    cleanup();
    seedUsers();
  });

  afterEach(() => {
    vi.useRealTimers();
    cleanup();
  });

  it("countBacteriaSpecies считает только виды с count > 0 и не создаёт файл", async () => {
    expect(countBacteriaSpecies("tp_a")).toBe(2);
    expect(countBacteriaSpecies("tp_d")).toBe(0);
    // файл tp_d не должен появиться
    expect(() => countBacteriaSpecies("tp_d")).not.toThrow();
    const fs = await import("node:fs");
    expect(fs.existsSync(join(getUserDataDir("tp_d"), "bacteria.json"))).toBe(false);
  });

  it("countBacteriaSpecies возвращает 0 на битом JSON", () => {
    const dir = getUserDataDir("tp_d");
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "bacteria.json"), "{broken", "utf-8");
    expect(countBacteriaSpecies("tp_d")).toBe(0);
  });

  it("выбирает правильных лидеров по трём номинациям", () => {
    const result = getTopPlayers(() => 0);
    expect(result.highestLevel.map((p) => p.login).sort()).toEqual(["tp_a", "tp_c"]);
    expect(result.highestLevel.every((p) => p.value === 5)).toBe(true);
    expect(result.longestWorldTime).toEqual([{ login: "tp_b", value: 20 }]);
    const species = result.mostBacteriaSpecies.slice().sort((a, b) => a.login.localeCompare(b.login));
    expect(species).toEqual([
      { login: "tp_a", value: 2 },
      { login: "tp_c", value: 2 },
    ]);
  });

  it("pickRandomLeaders возвращает всех при <= limit и не мутирует исходник", () => {
    const items: TopPlayerItem[] = [
      { login: "a", value: 1 },
      { login: "b", value: 1 },
    ];
    const copy = items.slice();
    const picked = pickRandomLeaders(items, 3, () => 0);
    expect(picked).toEqual(items);
    expect(items).toEqual(copy);
  });

  it("pickRandomLeaders выбирает ровно 3 уникальных лидера детерминированно", () => {
    const items: TopPlayerItem[] = [
      { login: "a", value: 5 },
      { login: "b", value: 5 },
      { login: "c", value: 5 },
      { login: "d", value: 5 },
      { login: "e", value: 5 },
    ];
    const original = items.map((i) => ({ ...i }));
    // random() всегда 0 => j = i, выбор будет a,b,c (первые позиции после swap с самим собой)
    const picked = pickRandomLeaders(items, 3, () => 0);
    expect(picked).toHaveLength(3);
    expect(new Set(picked.map((p) => p.login)).size).toBe(3);
    for (const p of picked) {
      expect(items.some((i) => i.login === p.login && i.value === p.value)).toBe(true);
    }
    // исходник не мутирован
    expect(items).toEqual(original);
  });

  it("pickRandomLeaders может выбрать разных лидеров при другом random", () => {
    const items: TopPlayerItem[] = [
      { login: "a", value: 5 },
      { login: "b", value: 5 },
      { login: "c", value: 5 },
      { login: "d", value: 5 },
    ];
    // random close to 0.999 picks last elements
    const picked = pickRandomLeaders(items, 3, () => 0.9999);
    expect(picked).toHaveLength(3);
    expect(new Set(picked.map((p) => p.login)).size).toBe(3);
    // should include d (last) in first swap when i=0? i=0: j = 0 + floor(0.9999*4)=3 => swap 0,3 => [d,b,c,a]
    expect(picked[0].login).toBe("d");
  });

  it("кэширует пулы на 15 секунд, но выборку делает каждый раз", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));

    const randomSeq = [0, 0.9999, 0, 0.9999, 0, 0.9999];
    let idx = 0;
    const random = () => randomSeq[Math.min(idx++, randomSeq.length - 1)];

    const first = getTopPlayers(random);
    // меняем данные на диске — в пределах TTL пул не должен измениться
    writeBacteria("tp_b", { "11111": 1, "22222": 1, "33333": 1, "44444": 1 }); // стало бы 4 вида
    addUser({
      login: "tp_b",
      passwordHash: "hash",
      lastLogin: "",
      totalScore: 0,
      level: 99,
      worldTime: { correctAnswers: 200, totalHours: 20 },
    });

    const second = getTopPlayers(() => 0); // другой random, но тот же пул
    expect(second.mostBacteriaSpecies.map((p) => p.login).sort()).toEqual(["tp_a", "tp_c"]);
    expect(second.highestLevel.map((p) => p.login).sort()).toEqual(["tp_a", "tp_c"]);

    // первый вызов тоже использовал тот же пул
    expect(first.mostBacteriaSpecies.map((p) => p.login).sort()).toEqual(["tp_a", "tp_c"]);

    // после TTL пул пересчитывается
    vi.setSystemTime(new Date(Date.now() + TOP_PLAYERS_CACHE_TTL_MS + 1));
    const third = getTopPlayers(() => 0);
    expect(third.highestLevel).toEqual([{ login: "tp_b", value: 99 }]);
    expect(third.mostBacteriaSpecies).toEqual([{ login: "tp_b", value: 4 }]);
  });

  it("пустой users.csv даёт три пустых массива", () => {
    cleanup();
    // recreate empty csv
    mkdirSync(join(process.cwd(), "data"), { recursive: true });
    writeFileSync(TEST_CSV, "login,passwordHash,lastLogin,totalScore,level,worldTime\n", "utf-8");
    const result = getTopPlayers(() => 0);
    expect(result).toEqual({
      highestLevel: [],
      longestWorldTime: [],
      mostBacteriaSpecies: [],
    });
  });
});
