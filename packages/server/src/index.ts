import "./loadEnv.js";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Fastify from "fastify";
import cors from "@fastify/cors";
import fastifyStatic from "@fastify/static";
import {
  openDatabase,
  closeDatabase,
  getImageLibraryStats,
  syncImageLibrary,
} from "./db/index.js";
import { registerApiRoutes } from "./api/routes.js";
import { startPoller } from "./worker/poller.js";
import { startScanPoller } from "./worker/scanPoller.js";
import { startScanProfileQueue } from "./scan/profileQueue.js";
import { assertDashboardPasswordConfigured } from "./auth/dashboardAuth.js";

const PORT = parseInt(process.env.PORT ?? "3847", 10);
const HOST = process.env.HOST ?? "127.0.0.1";

function registerShutdownHooks(): void {
  let shuttingDown = false;
  const shutdown = (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`${signal} recebido — fechando SQLite…`);
    closeDatabase();
    process.exit(0);
  };
  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
}

async function main(): Promise<void> {
  assertDashboardPasswordConfigured();
  openDatabase();
  registerShutdownHooks();

  const app = Fastify({ logger: true });

  await app.register(cors, {
    origin: true,
  });

  await registerApiRoutes(app);

  const webDist = path.resolve(
    fileURLToPath(import.meta.url),
    "../../../web/dist",
  );
  if (process.env.SERVE_WEB === "1") {
    await app.register(fastifyStatic, {
      root: webDist,
      prefix: "/",
      wildcard: false,
    });
    app.setNotFoundHandler((req, reply) => {
      if (req.url.startsWith("/api")) {
        return reply.status(404).send({ error: "Not found" });
      }
      return reply.sendFile("index.html");
    });
  }

  await app.listen({ port: PORT, host: HOST });
  startPoller();
  startScanPoller();
  startScanProfileQueue();
  console.log(`API em http://${HOST}:${PORT}`);

  const lib = getImageLibraryStats();
  if (lib.count < 80) {
    setTimeout(() => {
      void syncImageLibrary({ delayMs: 500 })
        .then((r) =>
          console.log(
            `Biblioteca de imagens: ${r.libraryCount} entradas (${r.listings} listagens varridas)`,
          ),
        )
        .catch((err) =>
          console.warn("Sync inicial da biblioteca de imagens falhou:", err),
        );
    }, 4_000);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});