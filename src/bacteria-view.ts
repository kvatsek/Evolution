/**
 * Отображение коллекции бактерий поверх фона на игровом экране.
 * Один `<video>` на вид; счётчик, название и подпись редкости; позиции не сохраняются;
 * существующие бактерии не перемещаются и не пересоздаются при обновлении счётчиков / названий.
 */
import type { BacteriaSpeciesView } from "./auth/types.js";
import { getUniqueness } from "./bacteria-uniqueness.js";

/** Размер одной бактерии (формат видео 16:9), px. */
const BACTERIUM_WIDTH_PX = 160;
const BACTERIUM_HEIGHT_PX = 90;
/** Мобильный размер бактерии, px. */
const BACTERIUM_WIDTH_MOBILE_PX = 120;
const BACTERIUM_HEIGHT_MOBILE_PX = 68;
/** Отступ вокруг игровой карточки, px. */
const GAME_MARGIN_PX = 16;
/** Сколько попыток найти свободное место. */
const PLACEMENT_ATTEMPTS = 50;
/** Папка с ассетами бактерий. */
const BACTERIA_VIDEO_DIR = "/gif/bacteria";

/** Подписи редкости по уникальности вида. */
const UNIQUENESS_LABELS: Record<number, string> = {
  1: "Обычная",
  2: "Редкая",
  3: "Очень редкая",
  4: "Крайне редкая",
  5: "Уникальный экземпляр",
};

/** Отрисованная бактерия. */
interface RenderedBacterium {
  container: HTMLDivElement;
  badge: HTMLSpanElement;
  name: HTMLSpanElement;
}

/** Отрисованные виды: species → элементы. */
const rendered = new Map<string, RenderedBacterium>();
/** Виды, для которых видеофайл отсутствует/не загрузился. */
const unavailableVideo = new Set<string>();

/** Прямоугольник. */
interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** Возвращает слой `#bacteria-layer`. */
function getBacteriaLayer(): HTMLElement | null {
  return document.getElementById("bacteria-layer");
}

/**
 * Рисует коллекцию бактерий.
 * Виды с `count > 0`; новые виды добавляются случайно размещёнными; отсутствующие в коллекции — удаляются.
 * Виды с `count = 0` не показываются. `.bacterium-count` — количество особей, полностью без сокращений; `.bacterium-uniqueness` — подпись редкости.
 * `.bacterium-name` — название вида сверху при наведении / фокусе; пустое название не мешает показу бактерии.
 * Для существующего вида не пересоздаются `<video>`, бейджи и `.bacterium-name`; `left/top` не меняются.
 */
export function renderBacteria(collection: BacteriaSpeciesView[]): void {
  const layer = getBacteriaLayer();
  if (!layer) return;

  // Коллекция по видам: только count > 0; наличие названия не влияет на показ
  const visible = new Map<string, { count: number; displayName: string }>();
  for (const item of collection ?? []) {
    if (!item || typeof item.species !== "string" || item.species.length === 0) continue;
    if (typeof item.count !== "number" || !Number.isFinite(item.count) || item.count <= 0) continue;
    if (unavailableVideo.has(item.species)) continue; // отсутствующий видеофайл — пропускаем
    visible.set(item.species, {
      count: Math.floor(item.count),
      displayName: typeof item.displayName === "string" ? item.displayName : "",
    });
  }

  // Удаляем виды, которых нет в коллекции
  for (const [species, bacterium] of [...rendered]) {
    if (!visible.has(species)) {
      bacterium.container.remove();
      rendered.delete(species);
    }
  }

  // Добавляем новые / обновляем счётчики и названия существующих
  for (const [species, { count, displayName }] of visible) {
    let bacterium = rendered.get(species);
    if (!bacterium) {
      bacterium = createBacterium(species, displayName);
      rendered.set(species, bacterium);
      layer.appendChild(bacterium.container);
      applyMotion(bacterium.container);
      placeBacterium(bacterium.container);
      tryPlay(getVideo(bacterium.container));
    }
    bacterium.badge.textContent = String(count);
    bacterium.name.textContent = displayName;
    bacterium.container.title = displayName;
    bacterium.container.setAttribute("aria-label", displayName || species);
  }
}

/** Очищает слой. */
export function clearBacteria(): void {
  for (const bacterium of rendered.values()) {
    bacterium.container.remove();
  }
  rendered.clear();
  unavailableVideo.clear();
  const layer = getBacteriaLayer();
  if (layer) layer.replaceChildren();
}

/** Показывает слой бактерий. */
export function showBacteriaLayer(): void {
  const layer = getBacteriaLayer();
  if (layer) layer.hidden = false;
}

/** Скрывает слой бактерий. */
export function hideBacteriaLayer(): void {
  const layer = getBacteriaLayer();
  if (layer) layer.hidden = true;
}

// --- Создание и расстановка ---

/** Возвращает подпись редкости вида без числового значения. */
function formatUniqueness(species: string): string {
  const uniqueness = getUniqueness(species);
  if (!Number.isInteger(uniqueness)) return "Неизвестно";
  return UNIQUENESS_LABELS[uniqueness] ?? "Неизвестно";
}

/** Создаёт контейнер с визуалом бактерии, счётчиком, названием и подписью редкости.
 * Фаза 2: prefer прозрачный WebP (alpha), fallback на MP4 video.
 */
function createBacterium(species: string, displayName: string): RenderedBacterium {
  const container = document.createElement("div");
  container.className = "bacterium";
  container.dataset.species = species;
  container.tabIndex = 0;

  const nameEl = document.createElement("span");
  nameEl.className = "bacterium-name";
  nameEl.textContent = displayName;

  const media = document.createElement("img");
  media.className = "bacterium-media";
  media.src = `${BACTERIA_VIDEO_DIR}/${species}.webp`;
  media.alt = "";
  media.decoding = "async";
  media.loading = "eager";
  media.draggable = false;

  const badge = document.createElement("span");
  badge.className = "bacterium-count";

  const uniquenessBadge = document.createElement("span");
  uniquenessBadge.className = "bacterium-uniqueness";
  uniquenessBadge.textContent = formatUniqueness(species);

  container.appendChild(nameEl);
  container.appendChild(media);
  container.appendChild(badge);
  container.appendChild(uniquenessBadge);

  const markMissing = (): void => {
    console.warn(`[bacteria] Видео вида отсутствует, пропускаем: ${species}`);
    container.remove();
    rendered.delete(species);
    unavailableVideo.add(species);
  };

  // Fallback: если прозрачный WebP отсутствует, пробуем исходный MP4.
  media.addEventListener("error", () => {
    if (container.dataset.mediaFallback === "mp4") return;
    container.dataset.mediaFallback = "mp4";
    media.remove();

    const video = document.createElement("video");
    video.className = "bacterium-media";
    video.autoplay = true;
    video.muted = true;
    video.loop = true;
    video.playsInline = true;
    video.setAttribute("autoplay", "");
    video.setAttribute("muted", "");
    video.setAttribute("loop", "");
    video.setAttribute("playsinline", "");

    const source = document.createElement("source");
    source.src = `${BACTERIA_VIDEO_DIR}/${species}.mp4`;
    source.type = "video/mp4";
    video.appendChild(source);

    const onMissingVideo = (): void => markMissing();
    video.addEventListener("error", onMissingVideo);
    source.addEventListener("error", onMissingVideo);

    container.insertBefore(video, badge);
    tryPlay(video);
  }, { once: true });

  return { container, badge, name: nameEl };
}

/** Возвращает `<video>` контейнера. */
function getVideo(container: HTMLDivElement): HTMLVideoElement | null {
  return container.querySelector("video");
}

/** Запускает воспроизведение, игнорируя запрет autoplay. */
function tryPlay(video: HTMLVideoElement | null): void {
  if (!video) return;
  try {
    const playResult = video.play();
    if (playResult && typeof playResult.catch === "function") {
      void playResult.catch(() => {});
    }
  } catch {
    // игнорируем возможный запрет autoplay
  }
}

/** Возвращает размер бактерии с учётом текущего viewport. */
function getBacteriumSize(): { width: number; height: number } {
  const viewportWidth = window.innerWidth || document.documentElement.clientWidth || 0;
  if (viewportWidth > 0 && viewportWidth <= 768) {
    return { width: BACTERIUM_WIDTH_MOBILE_PX, height: BACTERIUM_HEIGHT_MOBILE_PX };
  }
  return { width: BACTERIUM_WIDTH_PX, height: BACTERIUM_HEIGHT_PX };
}

/** Задаёт случайные параметры покачивания/дрейфа для живого вида. */
function applyMotion(container: HTMLDivElement): void {
  const driftX = (Math.random() * 18 - 9).toFixed(1);
  const driftY = (Math.random() * 14 - 7).toFixed(1);
  const bobY = (2 + Math.random() * 5).toFixed(1);
  const rot = (Math.random() * 4 - 2).toFixed(2);
  const duration = (7 + Math.random() * 7).toFixed(2);
  const delay = (-Math.random() * 8).toFixed(2);
  container.style.setProperty("--drift-x", `${driftX}px`);
  container.style.setProperty("--drift-y", `${driftY}px`);
  container.style.setProperty("--bob-y", `${bobY}px`);
  container.style.setProperty("--drift-rot", `${rot}deg`);
  container.style.setProperty("--drift-duration", `${duration}s`);
  container.style.setProperty("--drift-delay", `${delay}s`);
}

/**
 * Размещает контейнер в случайном свободном месте viewport.
 * Не пересекать `.game`, `#world-time`, по возможности — другие бактерии.
 */
function placeBacterium(container: HTMLDivElement): void {
  const viewportWidth = window.innerWidth || document.documentElement.clientWidth || 0;
  const viewportHeight = window.innerHeight || document.documentElement.clientHeight || 0;

  const { width: sizeWidth, height: sizeHeight } = getBacteriumSize();
  const blocked: Rect[] = [];

  // Не пересекать игровую карточку `.game` с отступом
  const gameEl = document.querySelector(".game");
  if (gameEl) {
    const gameRect = gameEl.getBoundingClientRect();
    if (gameRect.width > 0 && gameRect.height > 0) {
      blocked.push(inflate(toRect(gameRect), GAME_MARGIN_PX));
    }
  }

  // Не пересекать таймер времени мира в левом верхнем углу
  const worldTimeEl = document.getElementById("world-time");
  if (worldTimeEl) {
    const worldTimeRect = worldTimeEl.getBoundingClientRect();
    if (worldTimeRect.width > 0 && worldTimeRect.height > 0) {
      blocked.push(inflate(toRect(worldTimeRect), GAME_MARGIN_PX));
    }
  }

  // По возможности не пересекать другие бактерии
  for (const other of rendered.values()) {
    if (other.container === container) continue;
    const rect = readContainerRect(other.container);
    if (rect) blocked.push(rect);
  }

  const position = findRandomPosition({ width: sizeWidth, height: sizeHeight }, blocked, viewportWidth, viewportHeight);
  container.style.left = `${position.left}px`;
  container.style.top = `${position.top}px`;
}

/** Конвертирует DOMRect-подобное в простой прямоугольник. */
function toRect(rect: { left: number; top: number; width: number; height: number }): Rect {
  return { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
}

/** Читает текущий прямоугольник контейнера (по inline-стилям + размеру). */
function readContainerRect(container: HTMLDivElement): Rect | null {
  const left = parseFloat(container.style.left);
  const top = parseFloat(container.style.top);
  if (!Number.isFinite(left) || !Number.isFinite(top)) return null;
  const { width, height } = getBacteriumSize();
  return { left, top, width, height };
}

/** Расширяет прямоугольник на `margin` со всех сторон. */
function inflate(rect: Rect, margin: number): Rect {
  return {
    left: rect.left - margin,
    top: rect.top - margin,
    width: rect.width + margin * 2,
    height: rect.height + margin * 2,
  };
}

/** Проверка пересечения прямоугольников. */
function rectsOverlap(a: Rect, b: Rect): boolean {
  return !(
    a.left + a.width <= b.left ||
    b.left + b.width <= a.left ||
    a.top + a.height <= b.top ||
    b.top + b.height <= a.top
  );
}

/** Ищет случайное непересекающееся место; если свободного места нет — возвращает любое. */
function findRandomPosition(
  size: { width: number; height: number },
  blocked: Rect[],
  viewportWidth: number,
  viewportHeight: number,
): { left: number; top: number } {
  const maxLeft = Math.max(0, viewportWidth - size.width);
  const maxTop = Math.max(0, viewportHeight - size.height);

  const randomPosition = (): { left: number; top: number } => ({
    left: Math.random() * maxLeft,
    top: Math.random() * maxTop,
  });

  for (let attempt = 0; attempt < PLACEMENT_ATTEMPTS; attempt++) {
    const position = randomPosition();
    const candidate: Rect = { left: position.left, top: position.top, width: size.width, height: size.height };
    const hitsBlocked = blocked.some((rect) => rectsOverlap(candidate, rect));
    if (!hitsBlocked) return position;
  }

  // Свободного места нет — разрешаем пересечение
  return randomPosition();
}
