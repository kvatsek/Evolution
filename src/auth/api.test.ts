import { describe, expect, it, beforeEach } from "vitest";

beforeEach(() => {
  cleanCsv();
  initCsv();
});
import { Readable } from "node:stream";
import type { IncomingMessage, ServerResponse } from "node:http";
import {
  handleRegister,
  handleLogin,
  handleSaveScore,
  handleMe,
  handleUsers,
  handleSubmitAnswer,
  handleGetWeights,
  handleGetBacteria,
} from "./api";
import { createSession } from "./session";
import { appendFileSync, existsSync, mkdirSync, rmSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import {
  readUserCurrentWeights,
  readSolvedExamples,
  findUserByLogin,
  getUserDataDir,
  updateUser,
  writeUserCurrentWeights,
} from "./csv";
import type { BacteriaSpeciesView } from "./types";

const TEST_CSV = join(process.cwd(), "data", "users.test.csv");

function ensureDataDir(): void {
  const dataDir = join(process.cwd(), "data");
  if (!existsSync(dataDir)) {
    mkdirSync(dataDir, { recursive: true });
  }
}

function cleanCsv(): void {
  ensureDataDir();
  try {
    unlinkSync(TEST_CSV);
  } catch {
    // файл может отсутствовать
  }
}

function initCsv(): void {
  ensureDataDir();
  appendFileSync(TEST_CSV, "login,passwordHash,lastLogin,totalScore,level,worldTime\n", "utf-8");
}

/** Создаёт IncomingMessage с JSON телом. */
function createMockReq(
  body: unknown,
  extraHeaders: Record<string, string> = {}
): IncomingMessage {
  const json = JSON.stringify(body);
  const stream = Readable.from([Buffer.from(json)]);
  const req = stream as unknown as IncomingMessage;
  req.headers = { ...extraHeaders, "content-length": `${Buffer.byteLength(json)}` };
  return req;
}

/** Создаёт ServerResponse, собирающий данные. */
function createMockRes(): {
  res: ServerResponse;
  _data: string;
  _status: number;
} {
  let _status = 200;
  let _data = "";
  return {
    res: {
      writeHead(status: number, _headers?: Record<string, string>) {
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

describe("api", () => {
  beforeEach(() => {
    cleanCsv();
    initCsv();
  });

  describe("handleRegister", () => {
    it("создаёт пользователя и возвращает 201", async () => {
      const req = createMockReq({ login: "ivan", password: "secret" });
      const mock = createMockRes();
      await handleRegister(req, mock.res);

      expect(mock._status).toBe(201);
      const parsed = JSON.parse(mock._data);
      expect(parsed.user.login).toBe("ivan");
      expect(parsed.user.totalScore).toBe(0);
    });

    it("возвращает 400 при дубликате", async () => {
      // Сначала регистрируем
      const req1 = createMockReq({ login: "ivan", password: "secret" });
      const mock1 = createMockRes();
      await handleRegister(req1, mock1.res);

      // Пытаемся зарегистрировать того же
      const req2 = createMockReq({ login: "ivan", password: "secret2" });
      const mock2 = createMockRes();
      await handleRegister(req2, mock2.res);

      expect(mock2._status).toBe(400);
      const parsed = JSON.parse(mock2._data);
      expect(parsed.error).toBe("Пользователь уже существует");
    });

    it("возвращает 400 при пустом теле", async () => {
      const req = createMockReq({});
      const mock = createMockRes();
      await handleRegister(req, mock.res);

      expect(mock._status).toBe(400);
      const parsed = JSON.parse(mock._data);
      expect(parsed.error).toBe("Укажите логин и пароль");
    });
  });

  describe("handleLogin", () => {
    it("возвращает токен при правильном пароле", async () => {
      // Сначала регистрируем
      const regReq = createMockReq({ login: "ivan", password: "secret" });
      const regMock = createMockRes();
      await handleRegister(regReq, regMock.res);

      // Теперь входим
      const loginReq = createMockReq({ login: "ivan", password: "secret" });
      const loginMock = createMockRes();
      await handleLogin(loginReq, loginMock.res);

      expect(loginMock._status).toBe(200);
      const parsed = JSON.parse(loginMock._data);
      expect(parsed.token).toBeDefined();
      expect(parsed.token).toHaveLength(64);
      expect(parsed.user.login).toBe("ivan");
    });

    it("возвращает 401 при неверном пароле", async () => {
      // Сначала регистрируем
      const regReq = createMockReq({ login: "ivan", password: "secret" });
      const regMock = createMockRes();
      await handleRegister(regReq, regMock.res);

      // Пытаемся войти с неверным паролем
      const loginReq = createMockReq({ login: "ivan", password: "wrong" });
      const loginMock = createMockRes();
      await handleLogin(loginReq, loginMock.res);

      expect(loginMock._status).toBe(401);
      const parsed = JSON.parse(loginMock._data);
      expect(parsed.error).toBe("Неверный пароль");
    });
  });

  describe("handleSaveScore", () => {
    it("возвращает 401 без токена", async () => {
      const req = createMockReq({ score: 5 });
      const mock = createMockRes();
      await handleSaveScore(req, mock.res);

      expect(mock._status).toBe(401);
    });

    it("возвращает 400 при некорректном счёте", async () => {
      const token = createSession("ivan").token;
      const req = createMockReq({ score: -1 }, { authorization: `Bearer ${token}` });
      const mock = createMockRes();
      await handleSaveScore(req, mock.res);

      expect(mock._status).toBe(400);
    });
  });

  describe("handleMe", () => {
    it("возвращает 401 без токена", async () => {
      const req = createMockReq({});
      const mock = createMockRes();
      await handleMe(req, mock.res);

      expect(mock._status).toBe(401);
    });
  });

  describe("handleUsers", () => {
    it("возвращает список логинов пользователей", async () => {
      // Сначала регистрируем двух пользователей
      const regReq1 = createMockReq({ login: "alice", password: "secret" });
      const regMock1 = createMockRes();
      await handleRegister(regReq1, regMock1.res);

      const regReq2 = createMockReq({ login: "bob", password: "secret" });
      const regMock2 = createMockRes();
      await handleRegister(regReq2, regMock2.res);

      // Теперь запрашиваем список
      const usersReq = createMockReq({});
      const usersMock = createMockRes();
      await handleUsers(usersReq, usersMock.res);

      expect(usersMock._status).toBe(200);
      const parsed = JSON.parse(usersMock._data);
      expect(parsed.users).toContain("alice");
      expect(parsed.users).toContain("bob");
    });

    it("возвращает пустой список, если пользователей нет", async () => {
      const usersReq = createMockReq({});
      const usersMock = createMockRes();
      await handleUsers(usersReq, usersMock.res);

      expect(usersMock._status).toBe(200);
      const parsed = JSON.parse(usersMock._data);
      expect(parsed.users).toEqual([]);
    });
  });

  describe("handleSubmitAnswer", () => {
    it("возвращает 401 без токена", async () => {
      const req = createMockReq({ expression: "2+3", correct: true });
      const mock = createMockRes();
      await handleSubmitAnswer(req, mock.res);

      expect(mock._status).toBe(401);
    });

    it("возвращает 400 при отсутствии выражения", async () => {
      const token = createSession("ivan").token;
      const req = createMockReq({ correct: true }, { authorization: `Bearer ${token}` });
      const mock = createMockRes();
      await handleSubmitAnswer(req, mock.res);

      expect(mock._status).toBe(400);
    });

    it("корректно обрабатывает верный ответ", async () => {
      // Сначала регистрируем пользователя
      const regReq = createMockReq({ login: "ivan", password: "secret" });
      const regMock = createMockRes();
      await handleRegister(regReq, regMock.res);

      // Создаём сессию
      const token = createSession("ivan").token;

      // Отправляем верный ответ
      const submitReq = createMockReq(
        { expression: "2+3", correct: true, correctStreak: 0 },
        { authorization: `Bearer ${token}` }
      );
      const submitMock = createMockRes();
      await handleSubmitAnswer(submitReq, submitMock.res);

      expect(submitMock._status).toBe(200);
      const parsed = JSON.parse(submitMock._data);
      expect(parsed.newWeights).toBeDefined();
      expect(Array.isArray(parsed.newWeights)).toBe(true);

      // Проверяем, что вес для "2+3" уменьшился с 5 до 4
      const weightEntry = parsed.newWeights.find(
        (w: { expression: string }) => w.expression === "2+3"
      );
      expect(weightEntry).toBeDefined();
      expect(weightEntry!.weight).toBe(4);
    });

    it("корректно обрабатывает неверный ответ", async () => {
      // Сначала регистрируем пользователя
      const regReq = createMockReq({ login: "bob", password: "secret" });
      const regMock = createMockRes();
      await handleRegister(regReq, regMock.res);

      const token = createSession("bob").token;

      // Отправляем неверный ответ
      const submitReq = createMockReq(
        { expression: "1+2", correct: false, correctStreak: 0 },
        { authorization: `Bearer ${token}` }
      );
      const submitMock = createMockRes();
      await handleSubmitAnswer(submitReq, submitMock.res);

      expect(submitMock._status).toBe(200);
      const parsed = JSON.parse(submitMock._data);

      // Проверяем, что вес для "1+2" увеличился с 5 до 7
      const weightEntry = parsed.newWeights.find((w: { expression: string }) => w.expression === "1+2");
      expect(weightEntry).toBeDefined();
      expect(weightEntry.weight).toBe(7);
    });

    it("создаёт папку пользователя с current.csv при регистрации", async () => {
      const regReq = createMockReq({ login: "charlie", password: "secret" });
      const regMock = createMockRes();
      await handleRegister(regReq, regMock.res);

      expect(regMock._status).toBe(201);

      // Проверяем, что current.csv создан
      const entries = readUserCurrentWeights("charlie");
      expect(entries.length).toBeGreaterThan(0);

      // Все веса должны быть равны 5
      for (const entry of entries) {
        expect(entry.weight).toBe(5);
      }
    });

    it("применяет глобальное снижение после 10 верных ответов", async () => {
      const regReq = createMockReq({ login: "globaltest", password: "secret" });
      const regMock = createMockRes();
      await handleRegister(regReq, regMock.res);

      const token = createSession("globaltest").token;

      // Отправляем 10 верных ответов разными выражениями,
      // чтобы adjustWeight не обнулил веса до глобального снижения
      const expressions = [
        "0+0", "0+1", "0+2", "0+3", "0+4",
        "1+0", "1+1", "1+2", "1+3", "1+4",
      ];
      for (let i = 0; i < 10; i++) {
        const submitReq = createMockReq(
          { expression: expressions[i], correct: true, correctStreak: i + 1 },
          { authorization: `Bearer ${token}` }
        );
        const submitMock = createMockRes();
        await handleSubmitAnswer(submitReq, submitMock.res);
        expect(submitMock._status).toBe(200);
      }

      // После 10 верных ответов все веса должны быть 3 (5 - 1 adjustWeight - 1 глобальное)
      const currentEntries = readUserCurrentWeights("globaltest");
      const currentMap = new Map(currentEntries.map((e) => [e.expression, e.weight]));
      for (const expression of expressions) {
        expect(currentMap.get(expression)).toBe(3);
      }
      // Неиспользованные выражения: только глобальное снижение 5→4
      let untouchedCount = 0;
      for (const entry of currentEntries) {
        if (!expressions.includes(entry.expression)) {
          expect(entry.weight).toBe(4);
          untouchedCount++;
        }
      }
      expect(untouchedCount).toBeGreaterThan(0);
    });

    it("не применяет глобальное снижение до 10 верных ответов", async () => {
      const regReq = createMockReq({ login: "nostreak", password: "secret" });
      const regMock = createMockRes();
      await handleRegister(regReq, regMock.res);

      const token = createSession("nostreak").token;

      // Отправляем 5 верных ответов
      for (let i = 0; i < 5; i++) {
        const submitReq = createMockReq(
          { expression: "1+2", correct: true, correctStreak: i + 1 },
          { authorization: `Bearer ${token}` }
        );
        const submitMock = createMockRes();
        await handleSubmitAnswer(submitReq, submitMock.res);
        expect(submitMock._status).toBe(200);
      }

      // "1+2" должен быть перенесён в solved и удалён из current (вес достиг 0)
      const currentEntries = readUserCurrentWeights("nostreak");
      expect(currentEntries.some((e) => e.expression === "1+2")).toBe(false);

      // Другие веса должны быть 5
      let otherCount = 0;
      for (const entry of currentEntries) {
        expect(entry.weight).toBe(5);
        otherCount++;
      }
      expect(otherCount).toBeGreaterThan(0);
    });

    it("сбрасывает streak при ошибке — не применяет глобальное снижение", async () => {
      const regReq = createMockReq({ login: "errorstreak", password: "secret" });
      const regMock = createMockRes();
      await handleRegister(regReq, regMock.res);

      const token = createSession("errorstreak").token;

      // 9 верных ответов подряд
      for (let i = 0; i < 9; i++) {
        const submitReq = createMockReq(
          { expression: "0+0", correct: true, correctStreak: i + 1 },
          { authorization: `Bearer ${token}` }
        );
        const submitMock = createMockRes();
        await handleSubmitAnswer(submitReq, submitMock.res);
        expect(submitMock._status).toBe(200);
      }

      // ОШИБКА — streak сбрасывается на 0
      const errorReq = createMockReq(
        { expression: "0+0", correct: false, correctStreak: 0 },
        { authorization: `Bearer ${token}` }
      );
      const errorMock = createMockRes();
      await handleSubmitAnswer(errorReq, errorMock.res);
      expect(errorMock._status).toBe(200);

      // 9 верных ответов подряд (после ошибки)
      for (let i = 0; i < 9; i++) {
        const submitReq = createMockReq(
          { expression: "0+1", correct: true, correctStreak: i + 1 },
          { authorization: `Bearer ${token}` }
        );
        const submitMock = createMockRes();
        await handleSubmitAnswer(submitReq, submitMock.res);
        expect(submitMock._status).toBe(200);
      }

      // Итого streak = 9 (не 18), глобальное снижение НЕ должно применяться
      const currentEntries = readUserCurrentWeights("errorstreak");

      // Главное: streak не достиг 10, значит глобального снижения не было
      // Неиспользованные выражения должны остаться на уровне 5 (без глобального снижения)
      let untouchedCount = 0;
      for (const entry of currentEntries) {
        if (entry.expression !== "0+0" && entry.expression !== "0+1") {
          expect(entry.weight).toBe(5);
          untouchedCount++;
        }
      }
      expect(untouchedCount).toBeGreaterThan(0);
    });
  });

  describe("handleGetWeights", () => {
    it("возвращает 401 без токена", async () => {
      const req = createMockReq({});
      const mock = createMockRes();
      await handleGetWeights(req, mock.res);

      expect(mock._status).toBe(401);
    });

    it("возвращает веса пользователя", async () => {
      // Сначала регистрируем пользователя
      const regReq = createMockReq({ login: "diana", password: "secret" });
      const regMock = createMockRes();
      await handleRegister(regReq, regMock.res);

      const token = createSession("diana").token;

      // Запрашиваем веса
      const weightsReq = createMockReq({}, { authorization: `Bearer ${token}` });
      const weightsMock = createMockRes();
      await handleGetWeights(weightsReq, weightsMock.res);

      expect(weightsMock._status).toBe(200);
      const parsed = JSON.parse(weightsMock._data);
      expect(parsed.weights).toBeDefined();
      expect(Array.isArray(parsed.weights)).toBe(true);
      expect(parsed.weights.length).toBeGreaterThan(0);

      // Проверяем, что все веса равны 5 (по умолчанию)
      for (const weightEntry of parsed.weights) {
        expect(weightEntry.weight).toBe(5);
      }
    });
  });

  describe("handleRegister with levels", () => {
    it("создаёт папку пользователя с current.csv и solved.csv", async () => {
      const regReq = createMockReq({ login: "leveluser", password: "secret" });
      const regMock = createMockRes();
      await handleRegister(regReq, regMock.res);

      expect(regMock._status).toBe(201);

      // Проверяем, что current.csv создан
      const currentEntries = readUserCurrentWeights("leveluser");
      expect(currentEntries.length).toBeGreaterThan(0);

      // Все примеры должны быть уровня 1
      for (const entry of currentEntries) {
        expect(entry.level).toBe(1);
        expect(entry.weight).toBe(5);
      }

      // Проверяем, что solved.csv создан
      const solved = readSolvedExamples("leveluser");
      expect(solved).toEqual([]);
    });
  });

  describe("handleSubmitAnswer with weight=0", () => {
    it("переносит пример в solved.csv при весе 0", async () => {
      // Сначала регистрируем пользователя
      const regReq = createMockReq({ login: "zeroweight", password: "secret" });
      const regMock = createMockRes();
      await handleRegister(regReq, regMock.res);

      const token = createSession("zeroweight").token;

      // Отправляем много верных ответов, чтобы обнулить вес
      // Вес начинается с 5, каждый верный ответ -1
      for (let i = 0; i < 5; i++) {
        const submitReq = createMockReq(
          { expression: "2+3", correct: true, correctStreak: i + 1 },
          { authorization: `Bearer ${token}` }
        );
        const submitMock = createMockRes();
        await handleSubmitAnswer(submitReq, submitMock.res);
        expect(submitMock._status).toBe(200);
      }

      // Проверяем, что пример перенесён в solved
      const solved = readSolvedExamples("zeroweight");
      expect(solved.some((e) => e.expression === "2+3")).toBe(true);

      // Проверяем, что пример удалён из current
      const currentAfter = readUserCurrentWeights("zeroweight");
      expect(currentAfter.some((e) => e.expression === "2+3")).toBe(false);
    });
  });

  describe("handleSaveScore", () => {
    it("возвращает 401 без токена", async () => {
      const req = createMockReq({ score: 10 });
      const mock = createMockRes();
      await handleSaveScore(req, mock.res);

      expect(mock._status).toBe(401);
    });

    it("сохраняет счёт пользователя", async () => {
      // Сначала регистрируем пользователя
      const regReq = createMockReq({ login: "testsavescor", password: "secret" });
      const regMock = createMockRes();
      await handleRegister(regReq, regMock.res);

      const token = createSession("testsavescor").token;

      // Сохраняем счёт
      const scoreReq = createMockReq({ score: 15 }, { authorization: `Bearer ${token}` });
      const scoreMock = createMockRes();
      await handleSaveScore(scoreReq, scoreMock.res);

      expect(scoreMock._status).toBe(200);
      const parsed = JSON.parse(scoreMock._data);
      expect(parsed.totalScore).toBe(15);
    });

    it("сохраняет worldTime при correctAnswers > 0", async () => {
      // Сначала регистрируем пользователя
      const regReq = createMockReq({ login: "worldtimetest", password: "secret" });
      const regMock = createMockRes();
      await handleRegister(regReq, regMock.res);

      const token = createSession("worldtimetest").token;

      // Сохраняем счёт с correctAnswers
      const scoreReq = createMockReq({ score: 10, correctAnswers: 25 }, { authorization: `Bearer ${token}` });
      const scoreMock = createMockRes();
      await handleSaveScore(scoreReq, scoreMock.res);

      expect(scoreMock._status).toBe(200);

      // Проверяем, что worldTime сохранён в CSV
      const user = findUserByLogin("worldtimetest");
      expect(user?.worldTime).toEqual({ correctAnswers: 25, totalHours: 2 });
    });

    it("не обновляет worldTime при correctAnswers = 0", async () => {
      // Сначала регистрируем пользователя
      const regReq = createMockReq({ login: "notimeupdate", password: "secret" });
      const regMock = createMockRes();
      await handleRegister(regReq, regMock.res);

      const token = createSession("notimeupdate").token;

      // Сохраняем счёт с correctAnswers = 0
      const scoreReq = createMockReq({ score: 10, correctAnswers: 0 }, { authorization: `Bearer ${token}` });
      const scoreMock = createMockRes();
      await handleSaveScore(scoreReq, scoreMock.res);

      expect(scoreMock._status).toBe(200);

      // Проверяем, что worldTime не изменился (остался начальным)
      const user = findUserByLogin("notimeupdate");
      expect(user?.worldTime).toEqual({ correctAnswers: 0, totalHours: 0 });
    });
  });
});

// ---------- Бактерии ----------

function bacteriaTotal(views: BacteriaSpeciesView[]): number {
  return views.reduce((sum, v) => sum + v.count, 0);
}

async function registerBacteriaUser(login: string): Promise<string> {
  const regReq = createMockReq({ login, password: "secret" });
  const regMock = createMockRes();
  await handleRegister(regReq, regMock.res);
  return createSession(login).token;
}

function cleanupBacteriaUser(login: string): void {
  rmSync(getUserDataDir(login), { recursive: true, force: true });
}

async function submitCorrect(
  token: string,
  i: number,
  correctAnswers?: number,
): Promise<{ _data: string; _status: number }> {
  const body: Record<string, unknown> = {
    expression: `1+${(i % 5) + 1}`,
    correct: true,
    correctStreak: i + 1,
    correctAnswers: correctAnswers ?? i + 1,
  };
  const req = createMockReq(body, { authorization: `Bearer ${token}` });
  const mock = createMockRes();
  await handleSubmitAnswer(req, mock.res);
  return mock;
}

describe("GET /api/bacteria", () => {
  const LOGIN = `bacteria_api_get_${process.pid}`;

  it("без токена → 401", async () => {
    const req = createMockReq({});
    const mock = createMockRes();
    await handleGetBacteria(req, mock.res);
    expect(mock._status).toBe(401);
  });

  it("недействительный токен → 401", async () => {
    const req = createMockReq({}, { authorization: "Bearer no-such-token" });
    const mock = createMockRes();
    await handleGetBacteria(req, mock.res);
    expect(mock._status).toBe(401);
  });

  it("с токеном → коллекция; новые часы обрабатываются", async () => {
    cleanupBacteriaUser(LOGIN);
    const token = await registerBacteriaUser(LOGIN);

    // пустая коллекция до 10 правильных ответов
    let req = createMockReq({}, { authorization: `Bearer ${token}` });
    let mock = createMockRes();
    await handleGetBacteria(req, mock.res);
    expect(mock._status).toBe(200);
    expect(JSON.parse(mock._data)).toEqual({
      bacteria: [],
      firstBacteriaNoticeShown: false,
      firstReproductionNoticeShown: false,
      peekNoticeShown: false,
    });

    updateUser(LOGIN, { worldTime: { correctAnswers: 10, totalHours: 1 } });

    req = createMockReq({}, { authorization: `Bearer ${token}` });
    mock = createMockRes();
    await handleGetBacteria(req, mock.res);
    expect(mock._status).toBe(200);
    const parsed = JSON.parse(mock._data) as { bacteria: BacteriaSpeciesView[] };
    expect(parsed.bacteria).toMatchObject([{ species: "11111", count: 1 }]);

    cleanupBacteriaUser(LOGIN);
  });

  it("пользователь не найден → 404", async () => {
    const token = createSession("no-such-user-ever").token;
    const req = createMockReq({}, { authorization: `Bearer ${token}` });
    const mock = createMockRes();
    await handleGetBacteria(req, mock.res);
    expect(mock._status).toBe(404);
  });
});

describe("submit-answer: обновление коллекции бактерий", () => {
  it("на 10-м ответе возвращает 11111", async () => {
    const LOGIN = `bacteria_api_10_${process.pid}`;
    cleanupBacteriaUser(LOGIN);
    const token = await registerBacteriaUser(LOGIN);

    let last: { _data: string; _status: number } | null = null;
    for (let i = 0; i < 10; i++) last = await submitCorrect(token, i);

    expect(last!._status).toBe(200);
    const parsed = JSON.parse(last!._data) as { bacteria?: BacteriaSpeciesView[] };
    expect(parsed.bacteria).toBeDefined();
    expect(parsed.bacteria!.find((s) => s.species === "11111")?.count).toBe(1);

    cleanupBacteriaUser(LOGIN);
  });

  it("на 20-м ответе возвращает изменённую коллекцию; повторный запрос не дублирует размножение", async () => {
    const LOGIN = `bacteria_api_20_${process.pid}`;
    cleanupBacteriaUser(LOGIN);
    const token = await registerBacteriaUser(LOGIN);

    let last: { _data: string; _status: number } | null = null;
    for (let i = 0; i < 20; i++) last = await submitCorrect(token, i);

    const parsed = JSON.parse(last!._data) as { bacteria?: BacteriaSpeciesView[] };
    expect(parsed.bacteria).toBeDefined();
    expect(bacteriaTotal(parsed.bacteria!)).toBe(2); // на часе 1 + часе 2 по одному размножению

    // повторный запрос с тем же correctAnswers не дублирует
    const repeated = createMockReq(
      { expression: "1+1", correct: true, correctStreak: 20, correctAnswers: 20 },
      { authorization: `Bearer ${token}` },
    );
    const repeatedMock = createMockRes();
    await handleSubmitAnswer(repeated, repeatedMock.res);
    expect(repeatedMock._status).toBe(200);

    const checkReq = createMockReq({}, { authorization: `Bearer ${token}` });
    const checkMock = createMockRes();
    await handleGetBacteria(checkReq, checkMock.res);
    const checkParsed = JSON.parse(checkMock._data) as { bacteria: BacteriaSpeciesView[] };
    expect(bacteriaTotal(checkParsed.bacteria)).toBe(2);

    cleanupBacteriaUser(LOGIN);
  });

  it("ответы без correctAnswers не ломают API; верные и неверные ответы", async () => {
    const LOGIN = `bacteria_api_noca_${process.pid}`;
    cleanupBacteriaUser(LOGIN);
    const token = await registerBacteriaUser(LOGIN);

    // верный без correctAnswers
    let req = createMockReq({ expression: "1+2", correct: true, correctStreak: 1 }, { authorization: `Bearer ${token}` });
    let mock = createMockRes();
    await handleSubmitAnswer(req, mock.res);
    expect(mock._status).toBe(200);

    // неверный без correctAnswers
    req = createMockReq({ expression: "1+2", correct: false, correctStreak: 0 }, { authorization: `Bearer ${token}` });
    mock = createMockRes();
    await handleSubmitAnswer(req, mock.res);
    expect(mock._status).toBe(200);

    // неверный с correctAnswers — тоже не ломает
    req = createMockReq({ expression: "1+2", correct: false, correctStreak: 0, correctAnswers: 3 }, { authorization: `Bearer ${token}` });
    mock = createMockRes();
    await handleSubmitAnswer(req, mock.res);
    expect(mock._status).toBe(200);

    cleanupBacteriaUser(LOGIN);
  });
});

describe("replenish current.csv до минимума 66", () => {
  it("GET /api/weights восстанавливает недостающие примеры, если current.csv слишком короткий", async () => {
    const LOGIN = `replenish_api_get_${process.pid}`;
    cleanupBacteriaUser(LOGIN);
    const token = await registerBacteriaUser(LOGIN);
    writeUserCurrentWeights(LOGIN, [{ expression: "0+0", weight: 5, level: 1 }]);

    const req = createMockReq({}, { authorization: `Bearer ${token}` });
    const mock = createMockRes();
    await handleGetWeights(req, mock.res);
    expect(mock._status).toBe(200);
    const parsed = JSON.parse(mock._data) as { weights: { expression: string; weight: number }[] };
    expect(parsed.weights).toHaveLength(66);
    expect(new Set(parsed.weights.map((w) => w.expression)).size).toBe(66);

    cleanupBacteriaUser(LOGIN);
  });

  it("POST /api/submit-answer восстанавливает недостающие примеры, если current.csv слишком короткий", async () => {
    const LOGIN = `replenish_api_submit_${process.pid}`;
    cleanupBacteriaUser(LOGIN);
    const token = await registerBacteriaUser(LOGIN);
    writeUserCurrentWeights(LOGIN, [{ expression: "0+0", weight: 5, level: 1 }]);

    const req = createMockReq(
      { expression: "0+0", correct: false, correctStreak: 0 },
      { authorization: `Bearer ${token}` },
    );
    const mock = createMockRes();
    await handleSubmitAnswer(req, mock.res);
    expect(mock._status).toBe(200);
    const parsed = JSON.parse(mock._data) as { newWeights: { expression: string; weight: number }[] };
    expect(parsed.newWeights).toHaveLength(66);

    cleanupBacteriaUser(LOGIN);
  });
});

describe("save-score: обновление коллекции бактерий", () => {
  it("save-score не теряет часовой тик; повторный вызов ничего не меняет", async () => {
    const LOGIN = `bacteria_api_save_${process.pid}`;
    cleanupBacteriaUser(LOGIN);
    const token = await registerBacteriaUser(LOGIN);

    updateUser(LOGIN, { worldTime: { correctAnswers: 9, totalHours: 0 } });

    const scoreReq = createMockReq({ score: 0, correctAnswers: 10 }, { authorization: `Bearer ${token}` });
    const scoreMock = createMockRes();
    await handleSaveScore(scoreReq, scoreMock.res);
    expect(scoreMock._status).toBe(200);

    let checkReq = createMockReq({}, { authorization: `Bearer ${token}` });
    let checkMock = createMockRes();
    await handleGetBacteria(checkReq, checkMock.res);
    let checkParsed = JSON.parse(checkMock._data) as { bacteria: BacteriaSpeciesView[] };
    expect(checkParsed.bacteria.find((s) => s.species === "11111")?.count).toBe(1);

    // повторный вызов с тем же correctAnswers
    const againReq = createMockReq({ score: 0, correctAnswers: 10 }, { authorization: `Bearer ${token}` });
    const againMock = createMockRes();
    await handleSaveScore(againReq, againMock.res);

    checkReq = createMockReq({}, { authorization: `Bearer ${token}` });
    checkMock = createMockRes();
    await handleGetBacteria(checkReq, checkMock.res);
    checkParsed = JSON.parse(checkMock._data) as { bacteria: BacteriaSpeciesView[] };
    expect(bacteriaTotal(checkParsed.bacteria)).toBe(1);

    cleanupBacteriaUser(LOGIN);
  });

  it("save-score без correctAnswers не ломает API", async () => {
    const LOGIN = `bacteria_api_savenoca_${process.pid}`;
    cleanupBacteriaUser(LOGIN);
    const token = await registerBacteriaUser(LOGIN);

    const req = createMockReq({ score: 5 }, { authorization: `Bearer ${token}` });
    const mock = createMockRes();
    await handleSaveScore(req, mock.res);
    expect(mock._status).toBe(200);

    cleanupBacteriaUser(LOGIN);
  });
});
