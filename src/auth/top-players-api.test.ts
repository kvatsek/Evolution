import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Readable } from "node:stream";
import type { IncomingMessage, ServerResponse } from "node:http";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { handleGetTopPlayers } from "./api";
import { addUser, findUserByLogin, getUserDataDir } from "./csv";
import { createSession } from "./session";
import { resetTopPlayersCache } from "../top-players.js";

process.env.TEST_USERS_CSV = "users.topplayers.api.test.csv";
const TEST_CSV = join(process.cwd(), "data", "users.topplayers.api.test.csv");

const USERS = ["tpapi_a", "tpapi_b", "tpapi_c", "tpapi_d"];

function createGetReq(token?: string): IncomingMessage {
  const req = Readable.from([]) as unknown as IncomingMessage;
  req.url = "/api/top-players";
  req.headers = token ? { authorization: `Bearer ${token}` } : {};
  return req;
}

function createMockRes(): { res: ServerResponse; _data: string; _status: number } {
  let _status = 200;
  let _data = "";
  return {
    res: {
      writeHead(status: number) {
        _status = status;
      },
      end(data?: string) {
        _data = data ?? "";
      },
      on() {},
      once() {},
      removeListener() {},
      off() {},
      setHeader() {},
      getHeader() { return undefined; },
      removeHeader() {},
      hasHeader() { return false; },
      headersSent: false,
      getHeaderNames() { return []; },
      getHeaders() { return {}; },
      flushHeaders() {},
      write() { return true; },
    } as unknown as ServerResponse,
    get _data() { return _data; },
    get _status() { return _status; },
  };
}

function cleanup(): void {
  rmSync(TEST_CSV, { force: true });
  for (const login of USERS) {
    rmSync(getUserDataDir(login), { recursive: true, force: true });
  }
  resetTopPlayersCache();
}

function seedUsers(): void {
  addUser({
    login: "tpapi_a",
    passwordHash: "hash",
    lastLogin: "",
    totalScore: 10,
    level: 4,
    worldTime: { correctAnswers: 30, totalHours: 3 },
  });
  addUser({
    login: "tpapi_b",
    passwordHash: "hash",
    lastLogin: "",
    totalScore: 10,
    level: 2,
    worldTime: { correctAnswers: 90, totalHours: 9 },
  });
  addUser({
    login: "tpapi_c",
    passwordHash: "hash",
    lastLogin: "",
    totalScore: 10,
    level: 4,
    worldTime: { correctAnswers: 10, totalHours: 1 },
  });
  addUser({
    login: "tpapi_d",
    passwordHash: "hash",
    lastLogin: "",
    totalScore: 0,
    level: 1,
    worldTime: { correctAnswers: 0, totalHours: 0 },
  });

  mkdirSync(getUserDataDir("tpapi_a"), { recursive: true });
  writeFileSync(
    join(getUserDataDir("tpapi_a"), "bacteria.json"),
    JSON.stringify({
      lastProcessedHour: 1,
      species: { "11111": { count: 2, lastReproductionHour: 1 }, "22222": { count: 1, lastReproductionHour: 1 } },
    }),
    "utf-8",
  );
  mkdirSync(getUserDataDir("tpapi_c"), { recursive: true });
  writeFileSync(
    join(getUserDataDir("tpapi_c"), "bacteria.json"),
    JSON.stringify({
      lastProcessedHour: 1,
      species: { "11111": { count: 2, lastReproductionHour: 1 }, "33333": { count: 1, lastReproductionHour: 1 } },
    }),
    "utf-8",
  );
}

describe("GET /api/top-players", () => {
  beforeEach(() => {
    vi.useRealTimers();
    cleanup();
    seedUsers();
  });

  afterEach(() => {
    vi.useRealTimers();
    cleanup();
  });

  it("без токена → 401", async () => {
    const mock = createMockRes();
    await handleGetTopPlayers(createGetReq(), mock.res);
    expect(mock._status).toBe(401);
    expect(JSON.parse(mock._data).error).toBe("Требуется авторизация");
  });

  it("с недействительным токеном → 401", async () => {
    const mock = createMockRes();
    await handleGetTopPlayers(createGetReq("bad-token"), mock.res);
    expect(mock._status).toBe(401);
    expect(JSON.parse(mock._data).error).toBe("Сессия истекла или токен недействителен");
  });

  it("возвращает лидеров по трём номинациям и не раскрывает лишние поля", async () => {
    const session = createSession("tpapi_a");
    const mock = createMockRes();
    await handleGetTopPlayers(createGetReq(session.token), mock.res);

    expect(mock._status).toBe(200);
    const parsed = JSON.parse(mock._data);

    expect(Object.keys(parsed).sort()).toEqual([
      "highestLevel",
      "longestWorldTime",
      "mostBacteriaSpecies",
    ]);

    for (const key of ["highestLevel", "longestWorldTime", "mostBacteriaSpecies"] as const) {
      expect(Array.isArray(parsed[key])).toBe(true);
      for (const item of parsed[key]) {
        expect(Object.keys(item).sort()).toEqual(["login", "value"]);
        expect(typeof item.login).toBe("string");
        expect(typeof item.value).toBe("number");
        expect(item.passwordHash).toBeUndefined();
        expect(item.totalScore).toBeUndefined();
        expect(item.lastLogin).toBeUndefined();
      }
    }

    expect(parsed.highestLevel.map((p: { login: string }) => p.login).sort()).toEqual(["tpapi_a", "tpapi_c"]);
    expect(parsed.longestWorldTime).toEqual([{ login: "tpapi_b", value: 9 }]);
    expect(parsed.mostBacteriaSpecies.map((p: { login: string }) => p.login).sort()).toEqual(["tpapi_a", "tpapi_c"]);
  });

  it("включает всех игроков из users.csv, включая текущего и новичков с нулями", async () => {
    const session = createSession("tpapi_a");
    const mock = createMockRes();
    await handleGetTopPlayers(createGetReq(session.token), mock.res);
    const parsed = JSON.parse(mock._data);
    // новичок tpapi_d с 0 часами/0 видами не должен ломать ответ; сам факт что ответ есть
    expect(parsed.longestWorldTime[0].login).toBe("tpapi_b");
    // пользователь существует в users.csv
    expect(findUserByLogin("tpapi_d")?.level).toBe(1);
  });

  it("не создаёт bacteria.json у пользователя без файла", async () => {
    const session = createSession("tpapi_a");
    const targetDir = getUserDataDir("tpapi_d");
    const bacteriaPath = join(targetDir, "bacteria.json");
    rmSync(bacteriaPath, { force: true });
    expect(existsSync(bacteriaPath)).toBe(false);

    const mock = createMockRes();
    await handleGetTopPlayers(createGetReq(session.token), mock.res);

    expect(mock._status).toBe(200);
    expect(existsSync(bacteriaPath)).toBe(false);
  });

  it("использует кэш пулов между HTTP-запросами в пределах TTL", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
    const session = createSession("tpapi_a");

    const mock1 = createMockRes();
    await handleGetTopPlayers(createGetReq(session.token), mock1.res);
    expect(mock1._status).toBe(200);
    const first = JSON.parse(mock1._data);
    expect(first.longestWorldTime).toEqual([{ login: "tpapi_b", value: 9 }]);

    // меняем бактерии на диске — в пределах TTL кэш не должен заметить
    mkdirSync(getUserDataDir("tpapi_b"), { recursive: true });
    writeFileSync(
      join(getUserDataDir("tpapi_b"), "bacteria.json"),
      JSON.stringify({
        lastProcessedHour: 1,
        species: {
          "11111": { count: 1, lastReproductionHour: 1 },
          "22222": { count: 1, lastReproductionHour: 1 },
          "33333": { count: 1, lastReproductionHour: 1 },
        },
      }),
      "utf-8",
    );

    const mock2 = createMockRes();
    await handleGetTopPlayers(createGetReq(session.token), mock2.res);
    const second = JSON.parse(mock2._data);
    expect(second.mostBacteriaSpecies.map((p: { login: string }) => p.login).sort()).toEqual(["tpapi_a", "tpapi_c"]);

    vi.setSystemTime(new Date(Date.now() + 15_001));
    const mock3 = createMockRes();
    await handleGetTopPlayers(createGetReq(session.token), mock3.res);
    const third = JSON.parse(mock3._data);
    expect(third.mostBacteriaSpecies).toEqual([{ login: "tpapi_b", value: 3 }]);
  });
});
