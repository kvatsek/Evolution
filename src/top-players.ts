/**
 * Рейтинг «Лучшие игроки»: лидеры по трём номинациям.
 *
 * Пулы лидеров кэшируются на короткое время, чтобы не читать users.csv и
 * bacteria.json при массовых одновременных запросах. Случайная выборка тройки
 * выполняется при каждом запросе из уже посчитанного кэша (без чтения диска).
 */
import { countBacteriaSpecies } from "./bacteria-collection.js";
import { readUsers } from "./auth/csv.js";
import type { TopPlayerItem, TopPlayersResponse } from "./auth/types.js";

/** Максимум лидеров, которые возвращаются в одной номинации. */
export const TOP_PLAYERS_LIMIT = 3;

/** Время жизни кэша пулов лидеров. */
export const TOP_PLAYERS_CACHE_TTL_MS = 15_000;

/** Пулы всех игроков с максимальным значением по каждой номинации. */
interface TopPlayersPools {
  highestLevel: TopPlayerItem[];
  longestWorldTime: TopPlayerItem[];
  mostBacteriaSpecies: TopPlayerItem[];
}

let poolsCache: { pool: TopPlayersPools; expiresAt: number } | null = null;

/** Собирает всех лидеров по числовому значению. */
function collectLeaders(
  users: Array<{ login: string }>,
  getValue: (login: string) => number,
): TopPlayerItem[] {
  if (users.length === 0) return [];

  const items: TopPlayerItem[] = [];
  const seen = new Set<string>();
  for (const user of users) {
    const login = user.login;
    if (!login || seen.has(login)) continue;
    seen.add(login);
    const raw = getValue(login);
    const value = typeof raw === "number" && Number.isFinite(raw) ? raw : 0;
    items.push({ login, value });
  }

  if (items.length === 0) return [];
  const max = items.reduce((m, item) => (item.value > m ? item.value : m), items[0].value);
  return items.filter((item) => item.value === max);
}

/**
 * Возвращает до `limit` лидеров. Если лидеров больше лимита — случайно выбирает
 * `limit` элементов равновероятно, не мутируя исходный массив.
 */
export function pickRandomLeaders(
  items: TopPlayerItem[],
  limit: number = TOP_PLAYERS_LIMIT,
  random: () => number = Math.random,
): TopPlayerItem[] {
  if (items.length <= limit) {
    return items.slice();
  }

  const pool = items.slice();
  const count = Math.max(0, Math.min(limit, pool.length));
  for (let i = 0; i < count; i++) {
    const j = i + Math.floor(random() * (pool.length - i));
    const safeJ = Math.min(pool.length - 1, Math.max(i, j));
    [pool[i], pool[safeJ]] = [pool[safeJ], pool[i]];
  }
  return pool.slice(0, count);
}

/** Сбрасывает кэш пулов (для тестов). */
export function resetTopPlayersCache(): void {
  poolsCache = null;
}

/** Возвращает пулы лидеров, используя кэш на время TTL. */
function getTopPlayersPools(): TopPlayersPools {
  const now = Date.now();
  if (poolsCache && now < poolsCache.expiresAt) {
    return poolsCache.pool;
  }

  // Читаем users.csv один раз и считаем все категории по одному снимку.
  const snapshot = readUsers();
  const byLogin = new Map(snapshot.map((user) => [user.login, user]));
  const snapshotUsers = snapshot.map((user) => ({ login: user.login }));

  const pool: TopPlayersPools = {
    highestLevel: collectLeaders(snapshotUsers, (login) => byLogin.get(login)?.level ?? 0),
    longestWorldTime: collectLeaders(
      snapshotUsers,
      (login) => byLogin.get(login)?.worldTime?.totalHours ?? 0,
    ),
    mostBacteriaSpecies: collectLeaders(snapshotUsers, (login) =>
      countBacteriaSpecies(login),
    ),
  };

  poolsCache = { pool, expiresAt: now + TOP_PLAYERS_CACHE_TTL_MS };
  return pool;
}

/** Возвращает топ игроков: свежая случайная выборка из закэшированных пулов. */
export function getTopPlayers(random: () => number = Math.random): TopPlayersResponse {
  const pool = getTopPlayersPools();
  return {
    highestLevel: pickRandomLeaders(pool.highestLevel, TOP_PLAYERS_LIMIT, random),
    longestWorldTime: pickRandomLeaders(pool.longestWorldTime, TOP_PLAYERS_LIMIT, random),
    mostBacteriaSpecies: pickRandomLeaders(
      pool.mostBacteriaSpecies,
      TOP_PLAYERS_LIMIT,
      random,
    ),
  };
}
