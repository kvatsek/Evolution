import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Readable } from "node:stream";
import type { IncomingMessage, ServerResponse } from "node:http";
import { rmSync } from "node:fs";
import { join } from "node:path";
import {
  PEEK_SELF_MESSAGE,
  PEEK_USER_NOT_FOUND,
  handleMarkBacteriaNotice,
  handlePeek,
  peekWorldTooYoungMessage,
} from "./api";
import { addUser, findUserByLogin, getUserDataDir, updateUser } from "./csv";
import { createSession } from "./session";
import { writeBacteriaState } from "../bacteria-collection.js";
import type { BacteriaState } from "../bacteria-collection.js";

process.env.TEST_USERS_CSV = "users.peek.test.csv";
const TEST_CSV = join(process.cwd(), "data", "users.peek.test.csv");

const CURRENT_LOGIN = "peek_current";
const TARGET_LOGIN = "peek_friend";

function createGetReq(url: string, token?: string): IncomingMessage {
  const req = Readable.from([]) as unknown as IncomingMessage;
  req.url = url;
  req.headers = token ? { authorization: `Bearer ${token}` } : {};
  return req;
}

function createPostReq(body: unknown, token?: string): IncomingMessage {
  const json = JSON.stringify(body);
  const req = Readable.from([Buffer.from(json)]) as unknown as IncomingMessage;
  req.url = "/api/bacteria-notice";
  req.headers = {
    "content-length": `${Buffer.byteLength(json)}`,
    ...(token ? { authorization: `Bearer ${token}` } : {}),
  };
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

function addTestUser(login: string, options: { totalHours?: number; level?: number; lastLogin?: string } = {}): void {
  const totalHours = options.totalHours ?? 2;
  addUser({
    login,
    passwordHash: "hash",
    lastLogin: options.lastLogin ?? "2026-04-04T12:34:56.000Z",
    totalScore: 10,
    level: options.level ?? 1,
    worldTime: { correctAnswers: totalHours * 10, totalHours },
  });
}

function setBacteria(login: string, state: BacteriaState): void {
  writeBacteriaState(login, state);
}

function cleanup(): void {
  rmSync(TEST_CSV, { force: true });
  for (const login of [CURRENT_LOGIN, TARGET_LOGIN, "peek_young", "peek_unknown_target"]) {
    rmSync(getUserDataDir(login), { recursive: true, force: true });
  }
}

beforeEach(() => {
  cleanup();
  addTestUser(CURRENT_LOGIN, { totalHours: 2 });
  setBacteria(CURRENT_LOGIN, {
    lastProcessedHour: 2,
    species: { "11111": { count: 2, lastReproductionHour: 2 } },
    firstBacteriaNoticeShown: true,
    firstReproductionNoticeShown: true,
    peekNoticeShown: false,
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("GET /api/peek", () => {
  it("без токена → 401", async () => {
    const mock = createMockRes();
    await handlePeek(createGetReq(`/api/peek?login=${TARGET_LOGIN}`), mock.res);
    expect(mock._status).toBe(401);
  });

  it("с недействительным токеном → 401", async () => {
    const mock = createMockRes();
    await handlePeek(
      createGetReq(`/api/peek?login=${TARGET_LOGIN}`, "no-such-token"),
      mock.res,
    );
    expect(mock._status).toBe(401);
  });

  it("пустой логин → 400", async () => {
    const token = createSession(CURRENT_LOGIN).token;
    const mock = createMockRes();
    await handlePeek(createGetReq("/api/peek?login=", token), mock.res);
    expect(mock._status).toBe(400);
  });

  it("неизвестный логин → 404 с текстом про друга", async () => {
    const token = createSession(CURRENT_LOGIN).token;
    const mock = createMockRes();
    await handlePeek(createGetReq("/api/peek?login=unknown_friend", token), mock.res);
    expect(mock._status).toBe(404);
    expect(JSON.parse(mock._data)).toEqual({ error: PEEK_USER_NOT_FOUND });
  });

  it("свой логин → 400", async () => {
    const token = createSession(CURRENT_LOGIN).token;
    const mock = createMockRes();
    await handlePeek(createGetReq(`/api/peek?login=${CURRENT_LOGIN}`, token), mock.res);
    expect(mock._status).toBe(400);
    expect(JSON.parse(mock._data)).toEqual({ error: PEEK_SELF_MESSAGE });
  });

  it("мир целевого игрока моложе 2 часов → 400 со специальным баннером", async () => {
    addTestUser("peek_young", { totalHours: 1 });
    const token = createSession(CURRENT_LOGIN).token;
    const mock = createMockRes();
    await handlePeek(createGetReq("/api/peek?login=peek_young", token), mock.res);
    expect(mock._status).toBe(400);
    expect(JSON.parse(mock._data)).toEqual({
      error: "Мир peek_young еще только зарождается, и за этим волшебным моментом пока нельзя подглядывать",
    });
    expect(peekWorldTooYoungMessage("peek_young")).toBe(
      "Мир peek_young еще только зарождается, и за этим волшебным моментом пока нельзя подглядывать",
    );
  });

  it("возвращает сводку и только общие виды бактерий", async () => {
    addTestUser(TARGET_LOGIN, { totalHours: 3, level: 4, lastLogin: "2026-04-04T12:34:56.000Z" });
    setBacteria(TARGET_LOGIN, {
      lastProcessedHour: 3,
      species: {
        "11111": { count: 3, lastReproductionHour: 3 },
        "21211": { count: 1, lastReproductionHour: 3 },
      },
      firstBacteriaNoticeShown: true,
      firstReproductionNoticeShown: true,
    });
    const token = createSession(CURRENT_LOGIN).token;
    const mock = createMockRes();
    await handlePeek(createGetReq(`/api/peek?login=${TARGET_LOGIN}`, token), mock.res);

    expect(mock._status).toBe(200);
    const parsed = JSON.parse(mock._data);
    expect(parsed).toEqual({
      login: TARGET_LOGIN,
      level: 4,
      worldTime: { correctAnswers: 30, totalHours: 3 },
      lastLogin: "2026-04-04T12:34:56.000Z",
      bacteria: [{ species: "11111", count: 3, displayName: expect.any(String) }],
    });
    expect(parsed.passwordHash).toBeUndefined();
    expect(parsed.totalBacteria).toBeUndefined();
  });

  it("при неожиданно пустом пересечении пишет ошибку в лог и возвращает пустой список", async () => {
    addTestUser(TARGET_LOGIN, { totalHours: 2 });
    setBacteria(TARGET_LOGIN, {
      lastProcessedHour: 2,
      species: { "11111": { count: 2, lastReproductionHour: 2 } },
    });
    updateUser(CURRENT_LOGIN, { worldTime: { correctAnswers: 0, totalHours: 0 } });
    setBacteria(CURRENT_LOGIN, {
      lastProcessedHour: 0,
      species: { "21211": { count: 1, lastReproductionHour: 0 } },
    });

    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const token = createSession(CURRENT_LOGIN).token;
    const mock = createMockRes();
    await handlePeek(createGetReq(`/api/peek?login=${TARGET_LOGIN}`, token), mock.res);

    expect(mock._status).toBe(200);
    expect(JSON.parse(mock._data).bacteria).toEqual([]);
    expect(errorSpy).toHaveBeenCalled();
  });
});

describe("POST /api/bacteria-notice: peek", () => {
  it("помечает peekNoticeShown", async () => {
    expect(findUserByLogin(CURRENT_LOGIN)).toBeDefined();
    const token = createSession(CURRENT_LOGIN).token;
    const mock = createMockRes();
    await handleMarkBacteriaNotice(createPostReq({ notice: "peek" }, token), mock.res);

    expect(mock._status).toBe(200);
    expect(JSON.parse(mock._data)).toMatchObject({ ok: true, peekNoticeShown: true });
  });

  it("неизвестный тип уведомления → 400", async () => {
    const token = createSession(CURRENT_LOGIN).token;
    const mock = createMockRes();
    await handleMarkBacteriaNotice(createPostReq({ notice: "unknown" }, token), mock.res);
    expect(mock._status).toBe(400);
  });
});
