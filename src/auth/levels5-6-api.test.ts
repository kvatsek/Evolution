import { afterAll, describe, expect, it } from "vitest";
import { Readable } from "node:stream";
import type { IncomingMessage, ServerResponse } from "node:http";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { handleSubmitAnswer } from "./api";
import { createSession } from "./session";
import { getAllExpressionsForLevel, getUserDataDir, getUserSolvedPath, writeUserCurrentWeights } from "./csv";

const LOGIN = "levels56api";
const USERS_CSV_NAME = "users.levels56.test.csv";
process.env.TEST_USERS_CSV = USERS_CSV_NAME;
const TEST_CSV = join(process.cwd(), "data", USERS_CSV_NAME);
const SOLVED_HEADER = "expression,level";
const USERS_HEADER = "login,passwordHash,lastLogin,totalScore,level,worldTime";

/** Создаёт IncomingMessage с JSON телом. */
function createMockReq(body: unknown, extraHeaders: Record<string, string> = {}): IncomingMessage {
  const json = JSON.stringify(body);
  const stream = Readable.from([Buffer.from(json)]);
  const req = stream as unknown as IncomingMessage;
  req.headers = { ...extraHeaders, "content-length": `${Buffer.byteLength(json)}` };
  return req;
}

/** Создаёт ServerResponse, собирающий данные. */
function createMockRes(): { res: ServerResponse; _data: string; _status: number } {
  let _status = 200;
  let _data = "";
  return {
    res: {
      writeHead(status: number) { _status = status; },
      end(data?: string) { _data = data ?? ""; },
    } as unknown as ServerResponse,
    get _data() { return _data; },
    get _status() { return _status; },
  };
}

/** Готовит пользователя на уровне `level`: один пример остаётся в current с весом 1, все остальные — в solved. */
function prepareFinalAnswer(level: number): string {
  const expressions = getAllExpressionsForLevel(level);
  expect(expressions.length).toBeGreaterThan(0);
  const expression = expressions[0];

  rmSync(getUserDataDir(LOGIN), { recursive: true, force: true });
  mkdirSync(getUserDataDir(LOGIN), { recursive: true });
  mkdirSync(join(process.cwd(), "data"), { recursive: true });
  writeFileSync(
    TEST_CSV,
    `${USERS_HEADER}\n${LOGIN},salt:hash,,0,${level},{}\n`,
    "utf-8",
  );

  writeUserCurrentWeights(LOGIN, [{ expression, weight: 1, level }]);
  const solvedOthers = expressions
    .filter((e) => e !== expression)
    .map((e) => `${e},${level}`)
    .join("\n");
  writeFileSync(getUserSolvedPath(LOGIN), `${SOLVED_HEADER}\n${solvedOthers}${solvedOthers ? "\n" : ""}`, "utf-8");
  return expression;
}

/** Отправляет верный ответ. */
async function submitCorrect(expression: string): Promise<{ _status: number; _data: string }> {
  const token = createSession(LOGIN).token;
  const req = createMockReq(
    { expression, correct: true, correctStreak: 1 },
    { authorization: `Bearer ${token}` },
  );
  const mock = createMockRes();
  await handleSubmitAnswer(req, mock.res);
  expect(mock._status).toBe(200);
  return mock;
}

/** Возвращает текущий уровень временного пользователя из отдельного тестового CSV. */
function readLevel(): number {
  const lines = readFileSync(TEST_CSV, "utf-8").split("\n");
  const line = lines.find((l) => l.startsWith(`${LOGIN},`));
  if (!line) throw new Error("user not found");
  const parts = line.split(",");
  return Number(parts[4]) || 1;
}

afterAll(() => {
  rmSync(TEST_CSV, { force: true });
  rmSync(getUserDataDir(LOGIN), { recursive: true, force: true });
});

describe("API: переходы уровней 4→8", () => {
  it("переходит 4→5", async () => {
    const expression = prepareFinalAnswer(4);
    await submitCorrect(expression);
    expect(readLevel()).toBe(5);
  });

  it("переходит 5→6", async () => {
    const expression = prepareFinalAnswer(5);
    await submitCorrect(expression);
    expect(readLevel()).toBe(6);
  });

  it("переходит 6→7", async () => {
    const expression = prepareFinalAnswer(6);
    await submitCorrect(expression);
    expect(readLevel()).toBe(7);
  });

  it("переходит 7→8", async () => {
    const expression = prepareFinalAnswer(7);
    await submitCorrect(expression);
    expect(readLevel()).toBe(8);
  });

  it("на 8-м уровне не создаёт уровень 9 и остаётся на 8", async () => {
    const expression = prepareFinalAnswer(8);
    await submitCorrect(expression);
    expect(readLevel()).toBe(8);
    expect(getAllExpressionsForLevel(9)).toEqual([]);
  });
});
