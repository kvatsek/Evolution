/** Состояние времени мира для пользователя. */
export interface WorldTime {
  correctAnswers: number;
  totalHours: number;
}

/** Информация о пользователе из CSV. */
export interface User {
  login: string;
  passwordHash: string;
  lastLogin: string;
  totalScore: number;
  level: number; // текущий уровень пользователя
  worldTime: WorldTime; // время жизни мира пользователя
}

/** Токен сессии. */
export interface Session {
  token: string;
  login: string;
  expiresAt: number;
}

/** Ответ API на регистрацию. */
export interface RegisterResponse {
  user: {
    login: string;
    totalScore: number;
    lastLogin: string;
    level?: number;
    worldTime?: WorldTime;
  };
}

/** Ответ API на вход. */
export interface LoginResponse {
  token: string;
  user: {
    login: string;
    totalScore: number;
    lastLogin: string;
    level?: number;
    worldTime?: WorldTime;
  };
}

/** Ответ API при сохранении счёта. */
export interface SaveScoreResponse {
  totalScore: number;
}

/** Ответ API на запрос информации о пользователе. */
export interface MeResponse {
  user: {
    login: string;
    totalScore: number;
    lastLogin: string;
    level?: number;
    worldTime?: WorldTime;
  };
}

/** Общий ответ API с ошибкой. */
export interface ErrorResponse {
  error: string;
}

/** Запись веса примера. */
export interface WeightEntry {
  expression: string;
  weight: number;
}

/** Вид бактерии в коллекции пользователя. */
export interface BacteriaSpeciesView {
  species: string;
  count: number;
  /** Человекочитаемое название вида; пустая строка или отсутствие поля — без названия. */
  displayName?: string;
}

/** Ответ `GET /api/bacteria`. */
export interface BacteriaResponse {
  bacteria: BacteriaSpeciesView[];
  /** Флаг: обучение про первую бактерию уже показывали. */
  firstBacteriaNoticeShown?: boolean;
  /** Флаг: обучение про первое размножение уже показывали. */
  firstReproductionNoticeShown?: boolean;
  /** Флаг: баннер про подглядывание за мирами друзей уже показывали. */
  peekNoticeShown?: boolean;
}

/** Ответ API на отправку ответа. */
export interface SubmitAnswerResponse {
  newWeights: WeightEntry[];
  level?: number; // текущий уровень пользователя (может измениться при переходе)
  bacteria?: BacteriaSpeciesView[]; // коллекция бактерий (если обновлена)
  /** Флаг: обучение про первую бактерию уже показывали. */
  firstBacteriaNoticeShown?: boolean;
  /** Флаг: обучение про первое размножение уже показывали. */
  firstReproductionNoticeShown?: boolean;
  /** Флаг: баннер про подглядывание за мирами друзей уже показывали. */
  peekNoticeShown?: boolean;
}

/** Ответ `GET /api/peek`: сводка по миру другого игрока. */
export interface PeekResponse {
  login: string;
  level: number;
  worldTime: WorldTime;
  lastLogin: string;
  /** Реальное количество видов бактерий в мире целевого игрока. */
  speciesCount: number;
  /** Виды целевого игрока, которые есть у текущего игрока. */
  bacteria: BacteriaSpeciesView[];
}

/** Лидер в одной категории рейтинга «Лучшие игроки». */
export interface TopPlayerItem {
  login: string;
  value: number;
}

/** Ответ `GET /api/top-players`: лидеры по трём номинациям. */
export interface TopPlayersResponse {
  highestLevel: TopPlayerItem[];
  longestWorldTime: TopPlayerItem[];
  mostBacteriaSpecies: TopPlayerItem[];
}
