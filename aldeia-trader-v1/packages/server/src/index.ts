import path from "node:path";
import { fileURLToPath } from "node:url";
import Fastify from "fastify";
import cors from "@fastify/cors";
import fastifyStatic from "@fastify/static";
import { openDatabase } from "./db/index.js";
import { registerApiRoutes } from "./api/routes.js";
import { startPoller } from "./worker/poller.js";

const PORT = parseInt(process.env.PORT ?? "3847", 10);
const HOST = process.env.HOST ?? "127.0.0.1";

async function main(): Promise<void> {
  openDatabase();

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
  console.log(`API em http://${HOST}:${PORT}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});