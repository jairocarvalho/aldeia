import type { FastifyInstance } from "fastify";
import { RuleInputSchema } from "../rules/types.js";
import {
  listRules,
  getRule,
  createRule,
  updateRule,
  deleteRule,
  getSettings,
  patchSettings,
  listCurrentMatches,
  getPollStatus,
  getImageLibraryStats,
  syncImageLibrary,
  listEnemies,
} from "../db/index.js";
import { bus, type SsePayload } from "../events.js";
import { BAZAAR_TYPES } from "../bazaar/types.js";
import { emitSettings } from "../events.js";

export async function registerApiRoutes(app: FastifyInstance): Promise<void> {
  app.get("/api/health", async () => ({ ok: true }));

  app.get("/api/bazaar-types", async () => ({ types: BAZAAR_TYPES }));

  app.get("/api/rules", async () => ({ rules: listRules() }));

  app.get<{ Params: { id: string } }>("/api/rules/:id", async (req, reply) => {
    const rule = getRule(parseInt(req.params.id, 10));
    if (!rule) return reply.status(404).send({ error: "Regra não encontrada" });
    return { rule };
  });

  app.post<{ Body: unknown }>("/api/rules", async (req, reply) => {
    const parsed = RuleInputSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: parsed.error.flatten() });
    }
    const rule = createRule(parsed.data);
    return reply.status(201).send({ rule });
  });

  app.put<{ Params: { id: string }; Body: unknown }>(
    "/api/rules/:id",
    async (req, reply) => {
      const id = parseInt(req.params.id, 10);
      const parsed = RuleInputSchema.safeParse(req.body);
      if (!parsed.success) {
        return reply.status(400).send({ error: parsed.error.flatten() });
      }
      const rule = updateRule(id, parsed.data);
      if (!rule) return reply.status(404).send({ error: "Regra não encontrada" });
      return { rule };
    },
  );

  app.delete<{ Params: { id: string } }>(
    "/api/rules/:id",
    async (req, reply) => {
      const ok = deleteRule(parseInt(req.params.id, 10));
      if (!ok) return reply.status(404).send({ error: "Regra não encontrada" });
      return { ok: true };
    },
  );

  app.get("/api/settings", async () => ({ settings: getSettings() }));

  app.patch<{ Body: Partial<ReturnType<typeof getSettings>> }>(
    "/api/settings",
    async (req) => {
      const settings = patchSettings(req.body ?? {});
      emitSettings(settings);
      return { settings };
    },
  );

  app.get("/api/matches", async () => ({
    matches: listCurrentMatches(),
  }));

  app.get("/api/enemies", async () => ({
    enemies: listEnemies(),
  }));

  app.get("/api/status", async () => ({
    status: getPollStatus(),
    settings: getSettings(),
    imageLibrary: getImageLibraryStats(),
  }));

  app.get("/api/images/stats", async () => getImageLibraryStats());

  app.post("/api/images/sync", async (_req, reply) => {
    try {
      const result = await syncImageLibrary({ delayMs: 450 });
      return { ok: true, ...result };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return reply.status(500).send({ ok: false, error: message });
    }
  });

  app.get("/api/events", async (req, reply) => {
    reply.hijack();
    const res = reply.raw;
    res.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
    });

    const send = (payload: SsePayload) => {
      res.write(`data: ${JSON.stringify(payload)}\n\n`);
    };

    send({ type: "matches", matches: listCurrentMatches() });
    send({ type: "status", status: getPollStatus() });
    send({ type: "settings", settings: getSettings() });
    send({ type: "enemyStatus", enemies: listEnemies() });

    const onBroadcast = (payload: SsePayload) => send(payload);
    bus.on("broadcast", onBroadcast);

    const heartbeat = setInterval(() => {
      send({ type: "heartbeat", at: new Date().toISOString() });
    }, 25_000);

    req.raw.on("close", () => {
      clearInterval(heartbeat);
      bus.off("broadcast", onBroadcast);
    });
  });
}