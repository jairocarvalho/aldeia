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
  getServerHunting,
  listEnemyPzlocks,
  getEnemyHostility,
  getEnemyActivityReport,
  listEnemyServerLogs,
  getAltScores,
  getScanApiPayload,
  getMonitoredScanSubjects,
  getScanStats,
  getScanStatus,
  getServerScanStatus,
  buildServerScanHttpPayload,
  listScanWatchlist,
  createScanWatchlistEntry,
  updateScanWatchlistEntry,
  deleteScanWatchlistEntry,
  getDb,
} from "../db/index.js";
import { bus, type SsePayload } from "../events.js";
import { BAZAAR_TYPES } from "../bazaar/types.js";
import { emitSettings } from "../events.js";
import {
  buildSessionClearCookieHeader,
  buildSessionSetCookieHeader,
  createSessionToken,
  isDashboardPasswordConfigured,
  isPublicApiRoute,
  verifyPassword,
  verifyRequestSession,
} from "../auth/dashboardAuth.js";

export async function registerApiRoutes(app: FastifyInstance): Promise<void> {
  app.addHook("onRequest", async (req, reply) => {
    const pathname = req.url.split("?")[0] ?? req.url;
    if (!pathname.startsWith("/api")) return;
    if (isPublicApiRoute(req.method, pathname)) return;
    if (!verifyRequestSession(req)) {
      return reply.status(401).send({ error: "Não autorizado" });
    }
  });

  app.post<{ Body: { password?: string } }>("/api/auth/login", async (req, reply) => {
    if (!isDashboardPasswordConfigured()) {
      return reply
        .status(503)
        .send({ error: "Senha da dashboard não configurada no servidor" });
    }
    const password = req.body?.password ?? "";
    if (!verifyPassword(password)) {
      return reply.status(401).send({ error: "Senha incorreta" });
    }
    const token = createSessionToken();
    if (!token) {
      return reply.status(503).send({ error: "Não foi possível criar sessão" });
    }
    reply.header("Set-Cookie", buildSessionSetCookieHeader(token));
    return { ok: true };
  });

  app.post("/api/auth/logout", async (_req, reply) => {
    reply.header("Set-Cookie", buildSessionClearCookieHeader());
    return { ok: true };
  });

  app.get("/api/auth/session", async (req, reply) => {
    if (!verifyRequestSession(req)) {
      return reply.status(401).send({ error: "Não autorizado" });
    }
    return { ok: true };
  });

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

  app.get("/api/server-hunting", async () => getServerHunting());

  app.get("/api/enemies/pzlock", async () => ({
    pzlocks: listEnemyPzlocks(),
  }));

  app.get("/api/enemy/hostility", async () => getEnemyHostility());

  app.get<{ Querystring: { days?: string; weekday?: string } }>(
    "/api/enemies/activity",
    async (req) => {
      const days = Math.min(
        30,
        Math.max(1, parseInt(req.query.days ?? "7", 10) || 7),
      );
      const weekdayRaw = req.query.weekday;
      const weekdayNum = weekdayRaw ? parseInt(weekdayRaw, 10) : NaN;
      const weekday =
        Number.isInteger(weekdayNum) && weekdayNum >= 1 && weekdayNum <= 7
          ? (weekdayNum as 1 | 2 | 3 | 4 | 5 | 6 | 7)
          : null;
      return getEnemyActivityReport(days, weekday);
    },
  );

  app.get<{ Querystring: { limit?: string } }>(
    "/api/enemies/logs",
    async (req) => {
      const limit = Math.min(
        500,
        Math.max(1, parseInt(req.query.limit ?? "200", 10) || 200),
      );
      return { logs: listEnemyServerLogs(limit) };
    },
  );

  app.get("/api/scan/watchlist", async () => ({
    watchlist: listScanWatchlist(getDb()),
    enemyRosterCount: listEnemies().length,
  }));

  app.post<{ Body: { name?: string; note?: string | null } }>(
    "/api/scan/watchlist",
    async (req, reply) => {
      try {
        const entry = createScanWatchlistEntry(
          getDb(),
          req.body?.name ?? "",
          req.body?.note ?? null,
        );
        return reply.status(201).send({ entry });
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        return reply.status(400).send({ error: message });
      }
    },
  );

  app.put<{
    Params: { name: string };
    Body: { newName?: string; note?: string | null };
  }>("/api/scan/watchlist/:name", async (req, reply) => {
    try {
      const entry = updateScanWatchlistEntry(getDb(), req.params.name, {
        newName: req.body?.newName,
        note: req.body?.note,
      });
      return { entry };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return reply.status(400).send({ error: message });
    }
  });

  app.delete<{ Params: { name: string } }>(
    "/api/scan/watchlist/:name",
    async (req, reply) => {
      const ok = deleteScanWatchlistEntry(getDb(), req.params.name);
      if (!ok) {
        return reply.status(404).send({ error: "Não encontrado" });
      }
      return { ok: true };
    },
  );

  app.get<{
    Querystring: { world?: string; includeStored?: string };
  }>("/api/scan", async (req) => {
    const enemies = listEnemies();
    const watchlist = listScanWatchlist(getDb());
    const persistence = getScanStats();
    const scan = getScanApiPayload({
      queryWorld: req.query.world?.trim() || undefined,
      includeStored:
        req.query.includeStored === "1" ||
        req.query.includeStored === "true",
    });
    return {
      monitoredCount: getMonitoredScanSubjects().length,
      enemyRosterCount: enemies.length,
      watchlistCount: watchlist.length,
      watchlist,
      canonicalWorld: scan.canonicalWorld,
      scanMinConfidence: scan.scanMinConfidence,
      filterStats: scan.filterStats,
      results: scan.results,
      historicalResults: scan.historicalResults,
      persistence: {
        altScoresCount: persistence.altScoresCount,
        swapEventsCount: persistence.swapEventsCount,
        watchlistCount: persistence.watchlistCount,
        worldSnapshots: persistence.worldSnapshots,
        dbPath: persistence.dbPath,
      },
    };
  });

  app.get<{
    Querystring: { world?: string; includeStored?: string };
  }>("/api/server-scan", async (req) =>
    buildServerScanHttpPayload({
      queryWorld: req.query.world?.trim() || undefined,
      includeStored:
        req.query.includeStored === "1" ||
        req.query.includeStored === "true",
    }),
  );

  app.get<{ Params: { name: string }; Querystring: { world?: string } }>(
    "/api/scan/:name",
    async (req) => {
      const world = req.query.world?.trim() || undefined;
      return {
        subject: req.params.name,
        candidates: getAltScores(req.params.name, world),
      };
    },
  );

  app.get("/api/status", async () => {
    const scan = getScanStats();
    return {
      status: getPollStatus(),
      settings: getSettings(),
      imageLibrary: getImageLibraryStats(),
      scanPersistence: {
        altScoresCount: scan.altScoresCount,
        swapEventsCount: scan.swapEventsCount,
        dbPath: scan.dbPath,
      },
      scanStatus: getScanStatus(),
      serverScanStatus: getServerScanStatus(),
    };
  });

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
    send({ type: "enemyPzlock", pzlocks: listEnemyPzlocks() });
    send({ type: "enemyHostility", hostility: getEnemyHostility() });
    send({ type: "serverHunting", serverHunting: getServerHunting() });
    send({ type: "scanStatus", scanStatus: getScanStatus() });
    send({ type: "serverScanStatus", serverScanStatus: getServerScanStatus() });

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