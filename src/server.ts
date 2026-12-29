import { createServer as createViteServer, type ViteDevServer } from "vite";
import { createServer } from "node:http";
import { existsSync, readFileSync, watch, type FSWatcher } from "node:fs";
import { join } from "node:path";
import { logEnd, logStart } from "./logger.js";
import {
  handleGetBacteria,
  handleGetTopPlayers,
  handleGetWeights,
  handleLogin,
  handleMarkBacteriaNotice,
  handleMe,
  handlePeek,
  handleRegister,
  handleSaveScore,
  handleUsers,
  handleSubmitAnswer,
} from "./auth/api.js";
import { ensureUserLevelMigration } from "./auth/csv.js";
import { BACTERIA_DIR, BACTERIA_NAMES_PATH, ensureBacteriaCsv, isBacteriaAssetFile } from "./bacteria.js";

/** Маршрутизирует API запросы к соответствующим обработчикам. */
async function handleApiRequest(
  method: string,
  url: string,
  req: import("node:http").IncomingMessage,
  res: import("node:http").ServerResponse
): Promise<void> {
  const [path, query] = url.split("?");
  const fullPath = query ? `${path}?${query}` : path;

  if (method === "POST" && fullPath === "/api/register") {
    await handleRegister(req, res);
  } else if (method === "POST" && fullPath === "/api/login") {
    await handleLogin(req, res);
  } else if (method === "POST" && fullPath === "/api/save-score") {
    await handleSaveScore(req, res);
  } else if (method === "POST" && fullPath === "/api/submit-answer") {
    await handleSubmitAnswer(req, res);
  } else if (method === "POST" && fullPath === "/api/bacteria-notice") {
    await handleMarkBacteriaNotice(req, res);
  } else if (method === "GET" && fullPath === "/api/me") {
    await handleMe(req, res);
  } else if (method === "GET" && fullPath === "/api/weights") {
    await handleGetWeights(req, res);
  } else if (method === "GET" && fullPath === "/api/bacteria") {
    await handleGetBacteria(req, res);
  } else if (method === "GET" && fullPath === "/api/top-players") {
    await handleGetTopPlayers(req, res);
  } else if (method === "GET" && fullPath === "/api/users") {
    await handleUsers(req, res);
  } else if (method === "GET" && path === "/api/peek") {
    await handlePeek(req, res);
  } else {
    res.writeHead(404, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: "Not found" }));
  }
}

/** Создаёт и настраивает HTTP сервер с Vite и API маршрутами. */
export async function createApp(): Promise<{
  server: import("node:http").Server;
  vite: ViteDevServer;
}> {
  const viteServer = await createViteServer({
    server: {
      port: 3000,
      middlewareMode: true,
    },
    appType: "custom",
  });

  const viteMiddleware = viteServer.middlewares;

  const httpServer = createServer(async (req, res) => {
    const url = new URL(req.url!, `http://localhost:${3000}`);

    // Обрабатываем API маршруты
    if (url.pathname.startsWith("/api/")) {
      try {
        await handleApiRequest(req.method!, url.pathname, req, res);
        return;
      } catch (err) {
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "Internal server error" }));
        return;
      }
    }

    // Пропускаем статические файлы через Vite middleware
    viteMiddleware.handle(req, res, async () => {
      // Если Vite не обработал — возвращаем index.html
      try {
        const indexPath = join(viteServer.config.root, "index.html");
        const template = readFileSync(indexPath, "utf-8");
        const transformed = await viteServer.transformIndexHtml(
          url.pathname,
          template
        );
        res.writeHead(200, { "Content-Type": "text/html" });
        res.end(transformed);
      } catch (err) {
        console.error("Ошибка обработки запроса:", err);
        res.writeHead(500, { "Content-Type": "text/html" });
        res.end("Internal Server Error");
      }
    });
  });

  return { server: httpServer, vite: viteServer };
}

// --- Hot reload списка бактерий ---

let bacteriaWatcher: FSWatcher | null = null;
let bacteriaNamesWatcher: FSWatcher | null = null;
let bacteriaRescanTimer: NodeJS.Timeout | null = null;
const BACTERIA_RESCAN_DEBOUNCE_MS = 100;

/** Планирует пересканирование бактерий (debounce от серий событий). */
function scheduleBacteriaRescan(): void {
  if (bacteriaRescanTimer !== null) {
    clearTimeout(bacteriaRescanTimer);
  }
  bacteriaRescanTimer = setTimeout(() => {
    bacteriaRescanTimer = null;
    try {
      // При отсутствии папки gif/bacteria/ игра останавливается внутри ensureBacteriaCsv()
      ensureBacteriaCsv();
    } catch (err) {
      console.error("[bacteria] Ошибка при пересканировании бактерий:", err);
    }
  }, BACTERIA_RESCAN_DEBOUNCE_MS);
}

/**
 * Отслеживает gif/bacteria/: поддерживаемые ассеты (.webp/.webm/.mp4), только добавление/удаление/переименование.
 * При изменениях пересоздаёт data/bacteria.csv.
 */
function startBacteriaWatcher(): void {
  try {
    bacteriaWatcher = watch(BACTERIA_DIR, { persistent: true }, (eventType, filename) => {
      const name = filename === null ? null : filename.toString();

      // Отслеживаемая папка исчезла — пересканировать и остановить игру
      if (!existsSync(BACTERIA_DIR)) {
        scheduleBacteriaRescan();
        return;
      }

      // Реагируем только на добавление/удаление/переименование (eventType 'rename'), не на правку содержимого
      if (eventType !== "rename") {
        return;
      }

      // Реагируем только на ассеты бактерий
      if (name !== null && name.length > 0 && !isBacteriaAssetFile(name)) {
        return;
      }

      scheduleBacteriaRescan();
    });

    bacteriaWatcher.on("error", (err) => {
      console.error("[bacteria] Ошибка наблюдения за папкой бактерий:", err);
      // Проверить существование папки; при отсутствии игра будет остановлена
      scheduleBacteriaRescan();
    });
  } catch (err) {
    console.error("[bacteria] Не удалось запустить наблюдение за папкой бактерий:", err);
    scheduleBacteriaRescan();
  }

  // Изменение названий также обновляет данные для отображения.
  try {
    bacteriaNamesWatcher = watch(BACTERIA_NAMES_PATH, { persistent: true }, () => {
      scheduleBacteriaRescan();
    });
    bacteriaNamesWatcher.on("error", (err) => {
      console.error("[bacteria] Ошибка наблюдения за JSON-файлом названий:", err);
      scheduleBacteriaRescan();
    });
  } catch (err) {
    console.error("[bacteria] Не удалось запустить наблюдение за JSON-файлом названий:", err);
  }
}

/** Останавливает наблюдение за папкой бактерий. */
function stopBacteriaWatcher(): void {
  if (bacteriaRescanTimer !== null) {
    clearTimeout(bacteriaRescanTimer);
    bacteriaRescanTimer = null;
  }
  if (bacteriaWatcher !== null) {
    bacteriaWatcher.close();
    bacteriaWatcher = null;
  }
  if (bacteriaNamesWatcher !== null) {
    bacteriaNamesWatcher.close();
    bacteriaNamesWatcher = null;
  }
}

/** Запускает приложение. */
export async function startServer(): Promise<void> {
  logStart();

  // Миграция существующих пользователей
  ensureUserLevelMigration();

  // Генерация CSV со списком бактерий (останавливает игру, если папки gif/bacteria/ нет)
  ensureBacteriaCsv();

  const { server, vite: viteServer } = await createApp();

  server.listen(3000, () => {
    console.log("Сервер запущен на http://localhost:3000");
  });

  // Hot reload списка бактерий
  startBacteriaWatcher();

  process.on("SIGINT", () => {
    stopBacteriaWatcher();
    viteServer.close().then(() => {
      logEnd();
      process.exit(0);
    });
  });

  process.on("SIGTERM", () => {
    stopBacteriaWatcher();
    viteServer.close().then(() => {
      logEnd();
      process.exit(0);
    });
  });
}
