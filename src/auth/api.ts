import type { IncomingMessage, ServerResponse } from "node:http";
import {
  advanceBacteria,
  getBacteriaNoticeFlags,
  markBacteriaNoticeShown,
} from "../bacteria-collection.js";
import { generateSalt, hashPassword, verifyPassword } from "./crypto";
import {
  addSolvedExample,
  createUserLevelFiles,
  findUserByLogin,
  getAllExpressionsForLevel,
  getUnsolvedExamplesFromLevel,
  INITIAL_WEIGHT,
  MAX_LEVEL,
  readSolvedExamples,
  readUserCurrentWeights,
  readUsers,
  updateUser,
  writeUserCurrentWeights,
  replenishCurrentExamples,
  addUser,
} from "./csv";
import { createSession, extractLoginByToken } from "./session";
import { logLogin } from "../logger.js";
import type {
  BacteriaResponse,
  LoginResponse,
  MeResponse,
  PeekResponse,
  RegisterResponse,
  SaveScoreResponse,
  SubmitAnswerResponse,
  WeightEntry,
  WorldTime,
} from "./types";
import { getTopPlayers } from "../top-players.js";

/** Парсит JSON тело запроса. */
function parseBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", (chunk: Buffer) => {
      body += chunk.toString();
    });
    req.on("end", () => {
      try {
        resolve(JSON.parse(body));
      } catch {
        reject(new Error("Invalid JSON"));
      }
    });
    req.on("error", reject);
  });
}

/** Отправляет JSON ответ. */
function sendJson(
  res: ServerResponse,
  status: number,
  data: unknown
): void {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(data));
}

/** Извлекает Bearer токен из заголовка Authorization. */
function extractBearerToken(req: IncomingMessage): string | null {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return null;
  }
  return authHeader.slice(7);
}

/**
 * POST /api/register
 * Регистрирует нового пользователя.
 */
export async function handleRegister(
  req: IncomingMessage,
  res: ServerResponse
): Promise<void> {
  const body = (await parseBody(req)) as { login?: string; password?: string };
  const { login, password } = body;

  if (!login || !password) {
    sendJson(res, 400, { error: "Укажите логин и пароль" });
    return;
  }

  const existing = findUserByLogin(login);
  if (existing) {
    sendJson(res, 400, { error: "Пользователь уже существует" });
    return;
  }

  const salt = generateSalt();
  const passwordHash = hashPassword(password, salt);

  addUser({
    login,
    passwordHash,
    lastLogin: "",
    totalScore: 0,
    level: 1,
    worldTime: { correctAnswers: 0, totalHours: 0 },
  });

  // Создаём папку пользователя с current.csv и solved.csv
  const examples = getAllExpressionsForLevel(1);
  createUserLevelFiles(login, examples);

  const response: RegisterResponse = {
    user: {
      login,
      totalScore: 0,
      lastLogin: "",
      worldTime: { correctAnswers: 0, totalHours: 0 },
    },
  };

  sendJson(res, 201, response);
}

/**
 * POST /api/login
 * Аутентифицирует пользователя и возвращает токен сессии.
 */
export async function handleLogin(
  req: IncomingMessage,
  res: ServerResponse
): Promise<void> {
  const body = (await parseBody(req)) as { login?: string; password?: string };
  const { login, password } = body;

  if (!login || !password) {
    sendJson(res, 400, { error: "Укажите логин и пароль" });
    return;
  }

  const user = findUserByLogin(login);
  if (!user || !verifyPassword(password, user.passwordHash)) {
    sendJson(res, 401, { error: "Неверный пароль" });
    return;
  }

  const session = createSession(login);

  logLogin(user.login);
  const newLastLogin = new Date().toISOString();
  updateUser(login, {
    lastLogin: newLastLogin,
  });

  const response: LoginResponse = {
    token: session.token,
    user: {
      login: user.login,
      totalScore: user.totalScore,
      lastLogin: newLastLogin,
      level: user.level,
      worldTime: user.worldTime,
    },
  };

  sendJson(res, 200, response);
}

/**
 * POST /api/save-score
 * Сохраняет счёт игрока. Требует Bearer токен.
 */
export async function handleSaveScore(
  req: IncomingMessage,
  res: ServerResponse
): Promise<void> {
  const token = extractBearerToken(req);
  if (!token) {
    sendJson(res, 401, { error: "Требуется авторизация" });
    return;
  }

  const body = (await parseBody(req)) as { score?: number; correctAnswers?: number };
  const { score, correctAnswers } = body;
  if (typeof score !== "number" || score < 0) {
    sendJson(res, 400, { error: "Укажите корректный счёт" });
    return;
  }

  const login = extractLoginByToken(token);
  if (!login) {
    sendJson(res, 401, { error: "Сессия истекла или токен недействителен" });
    return;
  }

  const user = findUserByLogin(login);
  if (!user) {
    sendJson(res, 404, { error: "Пользователь не найден" });
    return;
  }

  const storedCorrectAnswers = user.worldTime?.correctAnswers ?? 0;

  const newTotalScore = user.totalScore + score;
  updateUser(login, { totalScore: newTotalScore });

  // Обновляем worldTime, если передано количество правильных ответов
  if (typeof correctAnswers === "number" && Number.isFinite(correctAnswers) && correctAnswers > 0) {
    const newCorrectAnswers = Math.max(storedCorrectAnswers, correctAnswers); // время мира не уменьшается
    const newWorldTime: WorldTime = {
      correctAnswers: newCorrectAnswers,
      totalHours: Math.floor(newCorrectAnswers / 10),
    };
    updateUser(login, { worldTime: newWorldTime });
  }

  // Обработка бактерий: после обновления worldTime; если час уже обработан, вызов ничего не меняет
  const effectiveCorrectAnswers =
    findUserByLogin(login)?.worldTime?.correctAnswers ?? storedCorrectAnswers;
  advanceBacteria(login, effectiveCorrectAnswers);

  const response: SaveScoreResponse = {
    totalScore: newTotalScore,
  };

  sendJson(res, 200, response);
}

/**
 * GET /api/me
 * Возвращает информацию о текущем пользователе. Требует Bearer токен.
 */
export async function handleMe(
  req: IncomingMessage,
  res: ServerResponse
): Promise<void> {
  const token = extractBearerToken(req);
  if (!token) {
    sendJson(res, 401, { error: "Требуется авторизация" });
    return;
  }

  const login = extractLoginByToken(token);
  if (!login) {
    sendJson(res, 401, { error: "Сессия истекла или токен недействителен" });
    return;
  }

  const user = findUserByLogin(login);
  if (!user) {
    sendJson(res, 404, { error: "Пользователь не найден" });
    return;
  }

  const response: MeResponse = {
    user: {
      login: user.login,
      totalScore: user.totalScore,
      lastLogin: user.lastLogin,
      level: user.level,
      worldTime: user.worldTime,
    },
  };

  sendJson(res, 200, response);
}

/**
 * GET /api/users
 * Возвращает список логинов всех пользователей.
 */
export async function handleUsers(
  _req: IncomingMessage,
  res: ServerResponse
): Promise<void> {
  const users = readUsers();
  const logins = users.map((u) => u.login);
  sendJson(res, 200, { users: logins });
}

/**
 * POST /api/submit-answer
 * Обновляет веса примеров после ответа пользователя. Требует Bearer токен.
 */
export async function handleSubmitAnswer(
  req: IncomingMessage,
  res: ServerResponse
): Promise<void> {
  const token = extractBearerToken(req);
  if (!token) {
    sendJson(res, 401, { error: "Требуется авторизация" });
    return;
  }

  const body = (await parseBody(req)) as {
    expression?: string;
    correct?: boolean;
    correctStreak?: number;
    correctAnswers?: number;
  };
  const { expression, correct, correctStreak, correctAnswers } = body;

  if (typeof expression !== "string" || typeof correct !== "boolean") {
    sendJson(res, 400, { error: "Укажите выражение и результат ответа" });
    return;
  }

  const login = extractLoginByToken(token);
  if (!login) {
    sendJson(res, 401, { error: "Сессия истекла или токен недействителен" });
    return;
  }

  // Читаем текущие веса
  let currentEntries = readUserCurrentWeights(login);

  // Корректируем вес примера
  adjustWeightEntries(currentEntries, expression, correct);

  // Применяем глобальное снижение (correctStreak уже инкрементирован на клиенте)
  const streak = typeof correctStreak === "number" ? correctStreak : 0;
  applyGlobalReductionEntries(currentEntries, streak);

  // Получаем уровень пользователя
  const user = findUserByLogin(login);
  const currentLevel = user?.level ?? 1;
  const storedCorrectAnswers = user?.worldTime?.correctAnswers ?? 0;

  // Собираем ВСЕ примеры с весом 0
  const zeroWeightExpressions = new Set<string>();
  for (const e of currentEntries) {
    if (e.weight === 0) {
      zeroWeightExpressions.add(e.expression);
    }
  }

  // Переносим все примеры с весом 0 в solved и удаляем из current
  if (zeroWeightExpressions.size > 0) {
    for (const expr of zeroWeightExpressions) {
      const e = currentEntries.find((e) => e.expression === expr);
      if (e) {
        addSolvedExample(login, expr, e.level);
      }
    }
    currentEntries = currentEntries.filter((e) => !zeroWeightExpressions.has(e.expression));
  }

  // Проверяем, все ли примеры текущего уровня «использованы»:
  // «Использован» = был в current.csv → сейчас в current.csv или solved.csv
  const allExprsForLevel = new Set(getAllExpressionsForLevel(currentLevel));
  const solvedExamples = readSolvedExamples(login);
  const solvedForLevel = new Set(
    solvedExamples.filter((e) => e.level === currentLevel).map((e) => e.expression)
  );
  const currentForLevel = new Set(
    currentEntries.filter((e) => e.level === currentLevel).map((e) => e.expression)
  );
  const allUsed = [...allExprsForLevel].every(
    (expr) => solvedForLevel.has(expr) || currentForLevel.has(expr)
  );
  // Переходить можно только если есть следующий уровень; на последнем уровне остаёмся.
  const canAdvanceLevel =
    currentLevel < MAX_LEVEL &&
    getAllExpressionsForLevel(currentLevel + 1).length > 0;

  if (allUsed && zeroWeightExpressions.size > 0 && canAdvanceLevel) {
    // Все примеры уровня использованы + есть вес 0 → переход на уровень
    // Добавляем по одному примеру из следующего уровня на каждый удалённый
    for (let i = 0; i < zeroWeightExpressions.size; i++) {
      const newExamples = getUnsolvedExamplesFromLevel(
        login,
        currentLevel + 1,
        new Set(currentEntries.map((e) => e.expression))
      );
      if (newExamples.length > 0) {
        currentEntries.push({ expression: newExamples[0], weight: INITIAL_WEIGHT, level: currentLevel + 1 });
      }
    }
    updateUser(login, { level: currentLevel + 1 });
  } else if (zeroWeightExpressions.size > 0) {
    // Не все примеры уровня использованы, но есть вес 0 → добавляем N новых (по одному на каждый удалённый)
    for (let i = 0; i < zeroWeightExpressions.size; i++) {
      const currentLevelEntries = currentEntries.filter((e) => e.level === currentLevel);
      const newExamples = getUnsolvedExamplesFromLevel(
        login,
        currentLevel,
        new Set(currentLevelEntries.map((e) => e.expression))
      );
      if (newExamples.length > 0) {
        currentEntries.push({ expression: newExamples[0], weight: INITIAL_WEIGHT, level: currentLevel });
      }
    }
  }

  writeUserCurrentWeights(login, currentEntries);

  // Страховка: не допускаем слишком короткий current.csv; добираем примеры текущего / следующего уровня
  currentEntries = replenishCurrentExamples(login);

  // Обновляем worldTime, если передано количество правильных ответов
  let effectiveCorrectAnswers = storedCorrectAnswers;
  if (typeof correctAnswers === "number" && correct && Number.isFinite(correctAnswers)) {
    const newCorrectAnswers = Math.max(storedCorrectAnswers, correctAnswers); // время мира не уменьшается
    const newWorldTime: WorldTime = {
      correctAnswers: newCorrectAnswers,
      totalHours: Math.floor(newCorrectAnswers / 10),
    };
    updateUser(login, { worldTime: newWorldTime });
    effectiveCorrectAnswers = newCorrectAnswers;
  }

  // Обновление коллекции бактерий: после обновления worldTime
  const bacteria = advanceBacteria(login, effectiveCorrectAnswers);
  const noticeFlags = getBacteriaNoticeFlags(login);

  // Обновляем user, чтобы получить актуальный уровень
  const updatedUser = findUserByLogin(login);

  // Формируем ответ — все примеры из current.csv
  const newWeights: WeightEntry[] = currentEntries.map(
    ({ expression, weight }) => ({ expression, weight })
  );

  // `bacteria` — актуальная коллекция; поле необязательное. По §5.3 его точно включаем,
  // когда изменился игровой час или коллекция была инициализирована; включаем всегда.
  const response: SubmitAnswerResponse = {
    newWeights,
    level: updatedUser?.level,
    bacteria,
    ...noticeFlags,
  };
  sendJson(res, 200, response);
}

/**
 * GET /api/weights
 * Возвращает веса примеров текущего пользователя. Требует Bearer токен.
 */
export async function handleGetWeights(
  req: IncomingMessage,
  res: ServerResponse
): Promise<void> {
  const token = extractBearerToken(req);
  if (!token) {
    sendJson(res, 401, { error: "Требуется авторизация" });
    return;
  }

  const login = extractLoginByToken(token);
  if (!login) {
    sendJson(res, 401, { error: "Сессия истекла или токен недействителен" });
    return;
  }

  let currentEntries = readUserCurrentWeights(login);

  // Очищаем веса = 0 — переносим в solved
  const zeroWeightExpressions = new Set<string>();
  for (const entry of currentEntries) {
    if (entry.weight === 0) {
      addSolvedExample(login, entry.expression, entry.level);
      zeroWeightExpressions.add(entry.expression);
    }
  }
  if (zeroWeightExpressions.size > 0) {
    currentEntries = currentEntries.filter((e) => !zeroWeightExpressions.has(e.expression));
    writeUserCurrentWeights(login, currentEntries);
  }

  // Если current.csv слишком короткий по любой причине — восстановить минимум примеров
  currentEntries = replenishCurrentExamples(login);

  const weightEntries: WeightEntry[] = currentEntries.map(
    ({ expression, weight }) => ({ expression, weight })
  );

  sendJson(res, 200, { weights: weightEntries });
}

/**
 * GET /api/bacteria
 * Возвращает коллекцию бактерий пользователя; обрабатывает новые игровые часы. Требует Bearer токен.
 */
export async function handleGetBacteria(
  req: IncomingMessage,
  res: ServerResponse
): Promise<void> {
  const token = extractBearerToken(req);
  if (!token) {
    sendJson(res, 401, { error: "Требуется авторизация" });
    return;
  }

  const login = extractLoginByToken(token);
  if (!login) {
    sendJson(res, 401, { error: "Сессия истекла или токен недействителен" });
    return;
  }

  const user = findUserByLogin(login);
  if (!user) {
    sendJson(res, 404, { error: "Пользователь не найден" });
    return;
  }

  const correctAnswers = user.worldTime?.correctAnswers ?? 0;
  const bacteria = advanceBacteria(login, correctAnswers);
  const noticeFlags = getBacteriaNoticeFlags(login);

  const response: BacteriaResponse = { bacteria, ...noticeFlags };
  sendJson(res, 200, response);
}

/** Сообщение, когда логин друга не найден. */
export const PEEK_USER_NOT_FOUND = "Ой, а такого игрока нет, уточни логин своего друга";

/** Сообщение, когда пытаются подглядеть за собой. */
export const PEEK_SELF_MESSAGE = "Это твой мир 🙂 Введи логин друга";

/** Формирует сообщение для ещё не зародившегося мира. */
export function peekWorldTooYoungMessage(login: string): string {
  return `Мир ${login} еще только зарождается, и за этим волшебным моментом пока нельзя подглядывать`;
}

/**
 * GET /api/peek?login=...
 * Возвращает сводку по миру другого игрока по его логину. Требует Bearer токен.
 * Показывает только те виды бактерий, которые есть у текущего игрока.
 */
export async function handlePeek(
  req: IncomingMessage,
  res: ServerResponse
): Promise<void> {
  const token = extractBearerToken(req);
  if (!token) {
    sendJson(res, 401, { error: "Требуется авторизация" });
    return;
  }

  const currentLogin = extractLoginByToken(token);
  if (!currentLogin) {
    sendJson(res, 401, { error: "Сессия истекла или токен недействителен" });
    return;
  }

  const currentUser = findUserByLogin(currentLogin);
  if (!currentUser) {
    sendJson(res, 404, { error: "Пользователь не найден" });
    return;
  }

  let targetLogin = "";
  try {
    const url = new URL(req.url ?? "", "http://localhost");
    targetLogin = (url.searchParams.get("login") ?? "").trim();
  } catch {
    sendJson(res, 400, { error: "Укажите логин друга" });
    return;
  }

  if (!targetLogin) {
    sendJson(res, 400, { error: "Укажите логин друга" });
    return;
  }

  const target = findUserByLogin(targetLogin);
  if (!target) {
    sendJson(res, 404, { error: PEEK_USER_NOT_FOUND });
    return;
  }

  if (target.login.trim().toLowerCase() === currentUser.login.trim().toLowerCase()) {
    sendJson(res, 400, { error: PEEK_SELF_MESSAGE });
    return;
  }

  const targetWorldTime = target.worldTime ?? { correctAnswers: 0, totalHours: 0 };
  if (targetWorldTime.totalHours < 2) {
    sendJson(res, 400, { error: peekWorldTooYoungMessage(target.login) });
    return;
  }

  const currentBacteria = advanceBacteria(
    currentUser.login,
    currentUser.worldTime?.correctAnswers ?? 0
  );
  const targetBacteria = advanceBacteria(
    target.login,
    targetWorldTime.correctAnswers
  );

  const targetVisible = targetBacteria.filter((item) => item.count > 0);
  const currentSpecies = new Set(
    currentBacteria.filter((item) => item.count > 0).map((item) => item.species)
  );
  const bacteria = targetVisible.filter((item) => currentSpecies.has(item.species));

  const response: PeekResponse = {
    login: target.login,
    level: target.level,
    worldTime: targetWorldTime,
    lastLogin: target.lastLogin,
    speciesCount: targetVisible.length,
    bacteria,
  };
  sendJson(res, 200, response);
}

/**
 * POST /api/bacteria-notice
 * Помечает обучающее сообщение о бактериях как показанное. Требует Bearer токен.
 */
export async function handleMarkBacteriaNotice(
  req: IncomingMessage,
  res: ServerResponse
): Promise<void> {
  const token = extractBearerToken(req);
  if (!token) {
    sendJson(res, 401, { error: "Требуется авторизация" });
    return;
  }

  const login = extractLoginByToken(token);
  if (!login) {
    sendJson(res, 401, { error: "Сессия истекла или токен недействителен" });
    return;
  }

  const body = (await parseBody(req)) as { notice?: string };
  const notice = body.notice;
  if (notice !== "firstBacteria" && notice !== "firstReproduction" && notice !== "peek") {
    sendJson(res, 400, { error: "Неизвестный тип уведомления" });
    return;
  }

  const flags = markBacteriaNoticeShown(login, notice);
  sendJson(res, 200, { ok: true, ...flags });
}

/**
 * GET /api/top-players
 * Возвращает лидеров по уровню, времени мира и количеству видов бактерий.
 * Требует Bearer токен. Данные кэшируются на короткое время; случайная тройка
 * выбирается при каждом запросе.
 */
export async function handleGetTopPlayers(
  req: IncomingMessage,
  res: ServerResponse
): Promise<void> {
  const token = extractBearerToken(req);
  if (!token) {
    sendJson(res, 401, { error: "Требуется авторизация" });
    return;
  }

  const login = extractLoginByToken(token);
  if (!login) {
    sendJson(res, 401, { error: "Сессия истекла или токен недействителен" });
    return;
  }

  const user = findUserByLogin(login);
  if (!user) {
    sendJson(res, 404, { error: "Пользователь не найден" });
    return;
  }

  const response = getTopPlayers();
  sendJson(res, 200, response);
}

/** Корректирует вес примера в массиве записей: верный ответ -1, неверный +2 (максимум 10). */
function adjustWeightEntries(
  entries: import("./csv").CurrentEntry[],
  expression: string,
  correct: boolean,
): void {
  const entry = entries.find((e) => e.expression === expression);
  if (!entry) return;
  const newWeight = correct ? entry.weight - 1 : Math.min(10, entry.weight + 2);
  entry.weight = Math.max(0, newWeight);
}

/** Применяет глобальное снижение весов каждые N верных ответов подряд.
 * correctStreak уже инкрементирован на клиенте и означает количество верных ответов БЕЗ ОШИБОК.
 * Снижение применяется только если streak кратен reductionEvery. */
function applyGlobalReductionEntries(
  entries: import("./csv").CurrentEntry[],
  correctStreak: number,
  reductionEvery: number = 10,
): void {
  if (correctStreak > 0 && correctStreak % reductionEvery === 0) {
    for (const entry of entries) {
      entry.weight = Math.max(0, entry.weight - 1);
    }
  }
}
