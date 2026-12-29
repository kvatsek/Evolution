import type { BacteriaSpeciesView, PeekResponse, TopPlayersResponse } from "./auth/types.js";

/** Базовый URL API. */
const API_BASE = "";

/** Получает токен из localStorage. */
function getToken(): string | null {
  return localStorage.getItem("authToken");
}

/** Сохраняет токен в localStorage. */
function setToken(token: string): void {
  localStorage.setItem("authToken", token);
}

/** Удаляет токен из localStorage. */
function clearToken(): void {
  localStorage.removeItem("authToken");
}

/** Выполняет POST-запрос к API. */
async function apiPost<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(API_BASE + path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error((data as { error?: string }).error ?? "Ошибка сервера");
  }
  return data as T;
}

/** Выполняет GET-запрос к API с Bearer-токеном. */
async function apiGet<T>(path: string): Promise<T> {
  const token = getToken();
  const res = await fetch(API_BASE + path, {
    method: "GET",
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error((data as { error?: string }).error ?? "Ошибка сервера");
  }
  return data as T;
}

/** Сохраняет счёт игрока на сервере.
 * При ошибке вызывает onError (если передан) и выводит в консоль. */
export async function saveScore(
  score: number,
  onError?: (error: string) => void,
  correctAnswers?: number
): Promise<void> {
  try {
    const token = getToken();
    if (!token) {
      const msg = "Не авторизован — счёт не сохранён";
      console.warn(msg);
      if (onError) onError(msg);
      return;
    }
    const res = await fetch("/api/save-score", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ score, correctAnswers }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error((data as { error?: string }).error ?? "Ошибка сервера");
    }
  } catch (err) {
    const message = (err as Error).message ?? "Ошибка сохранения счёта";
    console.error("Не удалось сохранить счёт:", message);
    if (onError) {
      onError("Не удалось сохранить счёт. Убедитесь, что запущен dev-сервер (npm run dev)");
    }
  }
}

/**
 * Регистрирует нового пользователя и выполняет вход.
 * Возвращает { login, totalScore }.
 */
export async function register(login: string, password: string): Promise<{
  login: string;
  totalScore: number;
  lastLogin: string;
  level: number;
  worldTime?: { correctAnswers: number; totalHours: number };
}> {
  const data = await apiPost("/api/register", { login, password });
  const { user } = data as {
    user: { login: string; totalScore: number; lastLogin: string; level?: number; worldTime?: { correctAnswers: number; totalHours: number } };
  };
  return { ...user, level: user.level ?? 1 };
}

/**
 * Выполняет вход пользователя.
 * Возвращает { login, totalScore } и сохраняет токен.
 */
export async function login(
  login: string,
  password: string
): Promise<{ login: string; totalScore: number; lastLogin: string; level: number; worldTime?: { correctAnswers: number; totalHours: number } }> {
  const data = await apiPost("/api/login", { login, password });
  const { token, user } = data as {
    token: string;
    user: { login: string; totalScore: number; lastLogin: string; level?: number; worldTime?: { correctAnswers: number; totalHours: number } };
  };
  setToken(token);
  return { ...user, level: user.level ?? 1 };
}

/**
 * Загружает информацию о текущем пользователе.
 * Возвращает null, если не авторизован.
 */
export async function me(): Promise<
  | { login: string; totalScore: number; lastLogin: string; level: number; worldTime?: { correctAnswers: number; totalHours: number } }
  | null
> {
  const token = getToken();
  if (!token) return null;
  try {
    const data = await apiGet<{
      user: { login: string; totalScore: number; lastLogin: string; level?: number; worldTime?: { correctAnswers: number; totalHours: number } };
    }>("/api/me");
    return { ...data.user, level: data.user.level ?? 1 };
  } catch {
    clearToken();
    return null;
  }
}

/** Загружает список пользователей для заполнения <select>. */
export async function loadUsers(): Promise<string[]> {
  try {
    const { users } = (await apiGet<{ users: string[] }>("/api/users")) ?? {
      users: [],
    };
    return users;
  } catch {
    return [];
  }
}

/** Загружает веса примеров для текущего пользователя. */
export async function loadWeights(): Promise<
  { expression: string; weight: number }[]
> {
  const token = getToken();
  if (!token) return [];
  try {
    const res = await fetch(API_BASE + "/api/weights", {
      method: "GET",
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error((data as { error?: string }).error ?? "Ошибка сервера");
    }
    return data.weights ?? [];
  } catch {
    return [];
  }
}

/** Отправляет результат ответа на сервер для обновления весов.
 * Возвращает массив весов, текущий уровень пользователя и (если сервер прислал) коллекцию бактерий. */
export async function submitAnswer(
  expression: string,
  correct: boolean,
  correctStreak: number,
  correctAnswers?: number
): Promise<{
  weights: { expression: string; weight: number }[];
  level?: number;
  bacteria?: BacteriaSpeciesView[];
  firstBacteriaNoticeShown?: boolean;
  firstReproductionNoticeShown?: boolean;
  peekNoticeShown?: boolean;
}> {
  const token = getToken();
  if (!token) {
    console.warn("Не авторизован — ответ не отправлен");
    return { weights: [] };
  }
  try {
    const res = await fetch(API_BASE + "/api/submit-answer", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ expression, correct, correctStreak, correctAnswers }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error((data as { error?: string }).error ?? "Ошибка сервера");
    }
    return {
      weights: data.newWeights ?? [],
      level: data.level,
      bacteria: Array.isArray(data.bacteria) ? (data.bacteria as BacteriaSpeciesView[]) : undefined,
      firstBacteriaNoticeShown: data.firstBacteriaNoticeShown === true,
      firstReproductionNoticeShown: data.firstReproductionNoticeShown === true,
      peekNoticeShown: data.peekNoticeShown === true,
    };
  } catch (err) {
    console.error("Не удалось отправить ответ:", (err as Error).message);
    return { weights: [] };
  }
}

/** Загружает сводку по миру другого игрока по логину. */
export async function peekUser(login: string): Promise<PeekResponse> {
  return apiGet<PeekResponse>(`/api/peek?login=${encodeURIComponent(login)}`);
}

/** Загружает рейтинг лучших игроков. */
export async function loadTopPlayers(): Promise<TopPlayersResponse> {
  return apiGet<TopPlayersResponse>("/api/top-players");
}

/** Данные коллекции бактерий и флагов уведомлений. */
export interface BacteriaLoadResult {
  bacteria: BacteriaSpeciesView[];
  firstBacteriaNoticeShown: boolean;
  firstReproductionNoticeShown: boolean;
  peekNoticeShown: boolean;
}

/** Загружает личную коллекцию; `null` означает ошибку загрузки. */
export async function loadBacteriaOrNull(): Promise<BacteriaLoadResult | null> {
  const token = getToken();
  if (!token) return null;
  try {
    const data = await apiGet<{
      bacteria?: BacteriaSpeciesView[];
      firstBacteriaNoticeShown?: boolean;
      firstReproductionNoticeShown?: boolean;
      peekNoticeShown?: boolean;
    }>("/api/bacteria");
    return {
      bacteria: Array.isArray(data.bacteria) ? data.bacteria : [],
      firstBacteriaNoticeShown: data.firstBacteriaNoticeShown === true,
      firstReproductionNoticeShown: data.firstReproductionNoticeShown === true,
      peekNoticeShown: data.peekNoticeShown === true,
    };
  } catch {
    return null;
  }
}

/** Загружает коллекцию бактерий текущего пользователя.
 * Если токена нет или запрос не удался — пустой массив. */
export async function loadBacteria(): Promise<BacteriaLoadResult> {
  return (
    (await loadBacteriaOrNull()) ?? {
      bacteria: [],
      firstBacteriaNoticeShown: false,
      firstReproductionNoticeShown: false,
      peekNoticeShown: false,
    }
  );
}

/** Получает DOM-элементы экрана входа. */
export function getLoginElements(): {
  loginScreen: HTMLElement;
  loginInput: HTMLInputElement;
  loginSelect: HTMLSelectElement;
  loginPassword: HTMLInputElement;
  loginSubmit: HTMLButtonElement;
  loginRegister: HTMLButtonElement;
  loginError: HTMLElement;
  registerScreen: HTMLElement;
  registerLogin: HTMLInputElement;
  registerPassword: HTMLInputElement;
  registerSubmit: HTMLButtonElement;
  registerBack: HTMLButtonElement;
  registerError: HTMLElement;
} {
  return {
    loginScreen: document.getElementById("login-screen") as HTMLElement,
    loginInput: document.getElementById("login-input") as HTMLInputElement,
    loginSelect: document.getElementById("login-select") as HTMLSelectElement,
    loginPassword: document.getElementById(
      "login-password"
    ) as HTMLInputElement,
    loginSubmit: document.getElementById("login-submit") as HTMLButtonElement,
    loginRegister: document.getElementById(
      "login-register"
    ) as HTMLButtonElement,
    loginError: document.getElementById("login-error") as HTMLElement,
    registerScreen: document.getElementById("register-screen") as HTMLElement,
    registerLogin: document.getElementById("register-login") as HTMLInputElement,
    registerPassword: document.getElementById(
      "register-password"
    ) as HTMLInputElement,
    registerSubmit: document.getElementById("register-submit") as HTMLButtonElement,
    registerBack: document.getElementById("register-back") as HTMLButtonElement,
    registerError: document.getElementById("register-error") as HTMLElement,
  };
}

/** Показывает ошибку на экране входа. */
export function showLoginError(errorEl: HTMLElement, message: string): void {
  errorEl.textContent = message;
  errorEl.hidden = false;
}

/** Скрывает ошибку на экране входа. */
export function hideLoginError(errorEl: HTMLElement): void {
  errorEl.hidden = true;
  errorEl.textContent = "";
}

/** Показывает ошибку на экране регистрации. */
export function showRegisterError(errorEl: HTMLElement, message: string): void {
  errorEl.textContent = message;
  errorEl.hidden = false;
}

/** Скрывает ошибку на экране регистрации. */
export function hideRegisterError(errorEl: HTMLElement): void {
  errorEl.hidden = true;
  errorEl.textContent = "";
}

/** Загружает список пользователей: показывает <select> если есть пользователи. */
export async function populateUserSelect(
  loginInput: HTMLInputElement,
  loginSelect: HTMLSelectElement
): Promise<void> {
  const users = await loadUsers();
  if (users.length > 0) {
    loginSelect.hidden = false;
    for (const user of users) {
      const option = document.createElement("option");
      option.value = user;
      option.textContent = user;
      loginSelect.appendChild(option);
    }
    // При выборе из списка — значение идёт в input
    loginSelect.addEventListener("change", () => {
      loginInput.value = loginSelect.value;
    });
  }
  // При вводе в input — скрываем select
  loginInput.addEventListener("input", () => {
    if (loginInput.value) {
      loginSelect.hidden = true;
    } else {
      loginSelect.hidden = users.length === 0;
    }
  });
}
