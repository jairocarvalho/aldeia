import type Database from "better-sqlite3";
import type { OnlinePlayerRow } from "../enemy/types.js";
import {
  confidenceFromTotalWeight,
  SCAN_LOGIN_MATCH_MS,
  SCAN_LOGIN_WEIGHT_BOOST,
} from "../scan/scoring.js";
import type { AltScoreRow, ScanFilterStats } from "./scan.js";

export type ServerScanPollStatus = {
  lastScanAt: string | null;
  nextScanAt: string | null;
  lastError: string | null;
  lastDurationMs: number | null;
  currentIntervalMs: number;
};

export interface ServerSwapEventInput {
  subjectName: string;
  candidateName: string;
  world: string;
  observedAt: string;
  subjectExitAt: string;
  deltaMs: number;
  weight: number;
}

export interface ListServerAltScoresOptions {
  minConfidence?: number;
  world?: string;
  limit?: number;
}

export interface ServerScanPersistenceStats {
  altScoresCount: number;
  swapEventsCount: number;
  subjectsCount: number;
  worldSnapshots: { world: string; observedAt: string }[];
}

const PROFILE_BASE = "https://aldeiaonline.com/characterprofile.php?name=";

export function runServerScanMigrations(database: Database.Database): void {
  database.exec(`
    CREATE TABLE IF NOT EXISTS server_scan_subjects (
      name TEXT PRIMARY KEY,
      first_seen_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS server_scan_world_snapshots (
      world TEXT PRIMARY KEY,
      observed_at TEXT NOT NULL,
      players_json TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS server_alt_swap_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      subject_name TEXT NOT NULL,
      candidate_name TEXT NOT NULL,
      world TEXT NOT NULL,
      observed_at TEXT NOT NULL,
      subject_exit_at TEXT NOT NULL,
      delta_ms INTEGER NOT NULL,
      weight REAL NOT NULL,
      candidate_last_login TEXT,
      login_delta_ms INTEGER,
      login_match INTEGER
    );

    CREATE INDEX IF NOT EXISTS idx_server_alt_swap_subject
      ON server_alt_swap_events(subject_name, world);

    CREATE TABLE IF NOT EXISTS server_alt_scores (
      subject_name TEXT NOT NULL,
      candidate_name TEXT NOT NULL,
      world TEXT NOT NULL,
      incident_count INTEGER NOT NULL DEFAULT 0,
      total_weight REAL NOT NULL DEFAULT 0,
      confidence_pct INTEGER NOT NULL DEFAULT 0,
      best_login_delta_ms INTEGER,
      login_match_count INTEGER NOT NULL DEFAULT 0,
      last_event_at TEXT,
      PRIMARY KEY (subject_name, candidate_name, world)
    );

    CREATE TABLE IF NOT EXISTS server_scan_poll_status (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      last_scan_at TEXT,
      next_scan_at TEXT,
      last_error TEXT,
      last_duration_ms INTEGER,
      current_interval_ms INTEGER DEFAULT 37000
    );

    CREATE TABLE IF NOT EXISTS server_scan_profile_queue (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      event_id INTEGER NOT NULL,
      candidate_name TEXT NOT NULL,
      subject_exit_at TEXT NOT NULL,
      enqueued_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(event_id)
    );
  `);

  database
    .prepare(
      "INSERT OR IGNORE INTO server_scan_poll_status (id, current_interval_ms) VALUES (1, 37000)",
    )
    .run();
}

export function getServerScanPollStatus(
  db: Database.Database,
): ServerScanPollStatus {
  const row = db
    .prepare("SELECT * FROM server_scan_poll_status WHERE id = 1")
    .get() as Record<string, unknown> | undefined;
  if (!row) {
    return {
      lastScanAt: null,
      nextScanAt: null,
      lastError: null,
      lastDurationMs: null,
      currentIntervalMs: 37_000,
    };
  }
  return {
    lastScanAt: (row.last_scan_at as string | null) ?? null,
    nextScanAt: (row.next_scan_at as string | null) ?? null,
    lastError: (row.last_error as string | null) ?? null,
    lastDurationMs: (row.last_duration_ms as number | null) ?? null,
    currentIntervalMs: (row.current_interval_ms as number) ?? 37_000,
  };
}

export function updateServerScanPollStatus(
  db: Database.Database,
  partial: Partial<ServerScanPollStatus>,
): void {
  const cur = getServerScanPollStatus(db);
  db.prepare(
    `UPDATE server_scan_poll_status SET
      last_scan_at = ?,
      next_scan_at = ?,
      last_error = ?,
      last_duration_ms = ?,
      current_interval_ms = ?
    WHERE id = 1`,
  ).run(
    partial.lastScanAt !== undefined ? partial.lastScanAt : cur.lastScanAt,
    partial.nextScanAt !== undefined ? partial.nextScanAt : cur.nextScanAt,
    partial.lastError !== undefined ? partial.lastError : cur.lastError,
    partial.lastDurationMs !== undefined
      ? partial.lastDurationMs
      : cur.lastDurationMs,
    partial.currentIntervalMs !== undefined
      ? partial.currentIntervalMs
      : cur.currentIntervalMs,
  );
}

export function upsertServerScanSubjects(
  db: Database.Database,
  onlinePlayers: OnlinePlayerRow[],
  observedAt: string,
): void {
  const stmt = db.prepare(
    `INSERT OR IGNORE INTO server_scan_subjects (name, first_seen_at) VALUES (?, ?)`,
  );
  const tx = db.transaction(() => {
    for (const p of onlinePlayers) {
      const name = p.name.trim();
      if (!name) continue;
      stmt.run(name, observedAt);
    }
  });
  tx();
}

export function listServerScanSubjectNames(db: Database.Database): string[] {
  const rows = db
    .prepare("SELECT name FROM server_scan_subjects ORDER BY name")
    .all() as { name: string }[];
  return rows.map((r) => r.name);
}

export function listServerScanSnapshotWorlds(db: Database.Database): string[] {
  const rows = db
    .prepare("SELECT world FROM server_scan_world_snapshots")
    .all() as { world: string }[];
  return rows.map((r) => r.world);
}

export interface ServerWorldSnapshot {
  world: string;
  observedAt: string | null;
  playerNames: string[];
}

export function loadServerWorldSnapshot(
  db: Database.Database,
  world: string,
): ServerWorldSnapshot | null {
  const row = db
    .prepare(
      "SELECT world, observed_at, players_json FROM server_scan_world_snapshots WHERE world = ?",
    )
    .get(world) as
    | { world: string; observed_at: string; players_json: string }
    | undefined;
  if (!row) return null;
  let playerNames: string[] = [];
  try {
    playerNames = JSON.parse(row.players_json) as string[];
  } catch {
    playerNames = [];
  }
  return {
    world: row.world,
    observedAt: row.observed_at,
    playerNames,
  };
}

export function saveServerWorldSnapshot(
  db: Database.Database,
  world: string,
  observedAt: string,
  playerNames: string[],
): void {
  db.prepare(
    `INSERT INTO server_scan_world_snapshots (world, observed_at, players_json)
     VALUES (?, ?, ?)
     ON CONFLICT(world) DO UPDATE SET
       observed_at = excluded.observed_at,
       players_json = excluded.players_json`,
  ).run(world, observedAt, JSON.stringify(playerNames));
}

function insertServerSwapEvent(
  db: Database.Database,
  event: ServerSwapEventInput,
): number {
  const r = db
    .prepare(
      `INSERT INTO server_alt_swap_events (
        subject_name, candidate_name, world, observed_at, subject_exit_at,
        delta_ms, weight
      ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      event.subjectName,
      event.candidateName,
      event.world,
      event.observedAt,
      event.subjectExitAt,
      event.deltaMs,
      event.weight,
    );
  return Number(r.lastInsertRowid);
}

function upsertServerScore(
  db: Database.Database,
  subjectName: string,
  candidateName: string,
  world: string,
  weightDelta: number,
  observedAt: string,
  loginMatch: boolean,
  loginDeltaMs: number | null,
): void {
  const row = db
    .prepare(
      `SELECT incident_count, total_weight, best_login_delta_ms, login_match_count
       FROM server_alt_scores WHERE subject_name = ? AND candidate_name = ? AND world = ?`,
    )
    .get(subjectName, candidateName, world) as
    | {
        incident_count: number;
        total_weight: number;
        best_login_delta_ms: number | null;
        login_match_count: number;
      }
    | undefined;

  const incidentCount = (row?.incident_count ?? 0) + 1;
  const totalWeight = (row?.total_weight ?? 0) + weightDelta;
  const confidence = confidenceFromTotalWeight(totalWeight);
  let bestLogin = row?.best_login_delta_ms ?? null;
  let loginMatchCount = row?.login_match_count ?? 0;
  if (loginMatch) {
    loginMatchCount += 1;
    if (
      loginDeltaMs != null &&
      (bestLogin == null || loginDeltaMs < bestLogin)
    ) {
      bestLogin = loginDeltaMs;
    }
  }

  db.prepare(
    `INSERT INTO server_alt_scores (
      subject_name, candidate_name, world, incident_count, total_weight,
      confidence_pct, best_login_delta_ms, login_match_count, last_event_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(subject_name, candidate_name, world) DO UPDATE SET
      incident_count = excluded.incident_count,
      total_weight = excluded.total_weight,
      confidence_pct = excluded.confidence_pct,
      best_login_delta_ms = excluded.best_login_delta_ms,
      login_match_count = excluded.login_match_count,
      last_event_at = excluded.last_event_at`,
  ).run(
    subjectName,
    candidateName,
    world,
    incidentCount,
    totalWeight,
    confidence,
    bestLogin,
    loginMatchCount,
    observedAt,
  );
}

function enqueueServerProfileForEvent(
  db: Database.Database,
  eventId: number,
  candidateName: string,
  subjectExitAt: string,
): void {
  db.prepare(
    `INSERT OR IGNORE INTO server_scan_profile_queue (event_id, candidate_name, subject_exit_at)
     VALUES (?, ?, ?)`,
  ).run(eventId, candidateName, subjectExitAt);
}

export function recordServerSwapEvents(
  db: Database.Database,
  events: ServerSwapEventInput[],
  enqueueProfiles: boolean,
): number[] {
  const ids: number[] = [];
  const tx = db.transaction(() => {
    for (const ev of events) {
      const id = insertServerSwapEvent(db, ev);
      ids.push(id);
      upsertServerScore(
        db,
        ev.subjectName,
        ev.candidateName,
        ev.world,
        ev.weight,
        ev.observedAt,
        false,
        null,
      );
      if (enqueueProfiles) {
        enqueueServerProfileForEvent(db, id, ev.candidateName, ev.subjectExitAt);
      }
    }
  });
  tx();
  return ids;
}

function mapServerAltScoreRow(row: Record<string, unknown>): AltScoreRow {
  return {
    subjectName: row.subject_name as string,
    candidateName: row.candidate_name as string,
    world: row.world as string,
    incidentCount: row.incident_count as number,
    totalWeight: row.total_weight as number,
    confidencePct: row.confidence_pct as number,
    bestLoginDeltaMs: (row.best_login_delta_ms as number | null) ?? null,
    loginMatchCount: row.login_match_count as number,
    lastEventAt: (row.last_event_at as string | null) ?? null,
    profileUrl: `${PROFILE_BASE}${encodeURIComponent(row.candidate_name as string)}`,
    subjectMonitored: true,
  };
}

export function resolveServerScanWorld(
  db: Database.Database,
  queryWorld: string | undefined,
): string | undefined {
  const q = queryWorld?.trim();
  if (q) return q;

  const snap = db
    .prepare(
      "SELECT world FROM server_scan_world_snapshots ORDER BY observed_at DESC LIMIT 1",
    )
    .get() as { world: string } | undefined;
  return snap?.world;
}

export function computeServerScanFilterStats(
  db: Database.Database,
  minConfidence: number,
  world: string | undefined,
): Omit<ScanFilterStats, "visibleCount"> {
  const storedAltScoresCount = (
    db.prepare("SELECT COUNT(*) as c FROM server_alt_scores").get() as {
      c: number;
    }
  ).c;

  const afterConfidenceCount = (
    db
      .prepare(
        "SELECT COUNT(*) as c FROM server_alt_scores WHERE confidence_pct >= ?",
      )
      .get(minConfidence) as { c: number }
  ).c;

  let afterWorldCount = afterConfidenceCount;
  if (world?.trim()) {
    afterWorldCount = (
      db
        .prepare(
          `SELECT COUNT(*) as c FROM server_alt_scores
           WHERE confidence_pct >= ? AND lower(world) = lower(?)`,
        )
        .get(minConfidence, world.trim()) as { c: number }
    ).c;
  }

  const monitored = listServerScanSubjectNames(db);
  const monitoredSet = new Set(monitored.map((n) => n.toLowerCase()));
  const subjects = db
    .prepare(
      `SELECT DISTINCT lower(subject_name) as s FROM server_alt_scores
       WHERE confidence_pct >= ?
       ${world?.trim() ? "AND lower(world) = lower(?)" : ""}`,
    )
    .all(
      ...(world?.trim() ? [minConfidence, world.trim()] : [minConfidence]),
    ) as { s: string }[];
  const afterRosterCount = subjects.filter((r) => monitoredSet.has(r.s)).length;

  return {
    storedAltScoresCount,
    afterConfidenceCount,
    afterWorldCount,
    afterRosterCount,
  };
}

export function listAllServerAltScores(
  db: Database.Database,
  options: ListServerAltScoresOptions = {},
): AltScoreRow[] {
  const minConfidence = options.minConfidence ?? 0;
  const world = options.world?.trim();
  const limit =
    options.limit != null && options.limit > 0
      ? Math.floor(options.limit)
      : null;

  const rows = db
    .prepare(
      `SELECT * FROM server_alt_scores
       WHERE confidence_pct >= ?
       ${world ? "AND lower(world) = lower(?)" : ""}
       ORDER BY confidence_pct DESC, total_weight DESC, subject_name ASC
       ${limit != null ? `LIMIT ${limit}` : ""}`,
    )
    .all(...(world ? [minConfidence, world] : [minConfidence])) as Record<
    string,
    unknown
  >[];

  return rows.map(mapServerAltScoreRow);
}

export function getServerScanApiPayload(
  db: Database.Database,
  options: {
    queryWorld?: string;
    includeStored?: boolean;
    minConfidence: number;
  },
): {
  canonicalWorld: string | null;
  scanMinConfidence: number;
  filterStats: ScanFilterStats;
  results: AltScoreRow[];
  historicalResults?: AltScoreRow[];
} {
  const canonicalWorld = resolveServerScanWorld(db, options.queryWorld);

  const baseStats = computeServerScanFilterStats(
    db,
    options.minConfidence,
    canonicalWorld,
  );

  const listOpts = {
    minConfidence: options.minConfidence,
    world: canonicalWorld,
  };

  let results = listAllServerAltScores(db, listOpts);
  if (
    results.length === 0 &&
    baseStats.afterConfidenceCount > 0 &&
    canonicalWorld
  ) {
    results = listAllServerAltScores(db, {
      minConfidence: options.minConfidence,
    });
  }

  const filterStats: ScanFilterStats = {
    ...baseStats,
    visibleCount: results.length,
  };

  let historicalResults: AltScoreRow[] | undefined;
  const wantHistorical =
    options.includeStored === true ||
    (baseStats.storedAltScoresCount > 0 && results.length === 0);
  if (wantHistorical) {
    historicalResults = listAllServerAltScores(db, {
      minConfidence: options.minConfidence,
      world: canonicalWorld,
      limit: 200,
    });
    if (historicalResults.length === 0) {
      historicalResults = listAllServerAltScores(db, {
        minConfidence: options.minConfidence,
        limit: 200,
      });
    }
  }

  return {
    canonicalWorld: canonicalWorld ?? null,
    scanMinConfidence: options.minConfidence,
    filterStats,
    results,
    historicalResults,
  };
}

export function getServerScanPersistenceStats(
  db: Database.Database,
): ServerScanPersistenceStats {
  const altScoresCount = (
    db.prepare("SELECT COUNT(*) as c FROM server_alt_scores").get() as {
      c: number;
    }
  ).c;
  const swapEventsCount = (
    db.prepare("SELECT COUNT(*) as c FROM server_alt_swap_events").get() as {
      c: number;
    }
  ).c;
  const subjectsCount = (
    db.prepare("SELECT COUNT(*) as c FROM server_scan_subjects").get() as {
      c: number;
    }
  ).c;
  const worldSnapshots = (
    db
      .prepare(
        "SELECT world, observed_at FROM server_scan_world_snapshots",
      )
      .all() as { world: string; observed_at: string }[]
  ).map((r) => ({ world: r.world, observedAt: r.observed_at }));

  return {
    altScoresCount,
    swapEventsCount,
    subjectsCount,
    worldSnapshots,
  };
}

export interface ServerProfileQueueItem {
  id: number;
  eventId: number;
  candidateName: string;
  subjectExitAt: string;
}

export function claimNextServerProfileJob(
  db: Database.Database,
): ServerProfileQueueItem | null {
  const row = db
    .prepare(
      `SELECT id, event_id, candidate_name, subject_exit_at
       FROM server_scan_profile_queue
       ORDER BY id ASC
       LIMIT 1`,
    )
    .get() as
    | {
        id: number;
        event_id: number;
        candidate_name: string;
        subject_exit_at: string;
      }
    | undefined;
  if (!row) return null;
  db.prepare("DELETE FROM server_scan_profile_queue WHERE id = ?").run(row.id);
  return {
    id: row.id,
    eventId: row.event_id,
    candidateName: row.candidate_name,
    subjectExitAt: row.subject_exit_at,
  };
}

export function applyServerProfileEnrichment(
  db: Database.Database,
  eventId: number,
  candidateLastLogin: string | null,
  subjectExitAt: string,
): void {
  const event = db
    .prepare("SELECT * FROM server_alt_swap_events WHERE id = ?")
    .get(eventId) as Record<string, unknown> | undefined;
  if (!event) return;

  let loginDeltaMs: number | null = null;
  let loginMatch: number | null = null;
  let extraWeight = 0;

  if (candidateLastLogin) {
    const exitMs = Date.parse(subjectExitAt);
    const loginMs = Date.parse(candidateLastLogin);
    if (Number.isFinite(exitMs) && Number.isFinite(loginMs)) {
      loginDeltaMs = Math.abs(loginMs - exitMs);
      if (loginDeltaMs <= SCAN_LOGIN_MATCH_MS) {
        loginMatch = 1;
        extraWeight = (event.weight as number) * (SCAN_LOGIN_WEIGHT_BOOST - 1);
      }
    }
  }

  db.prepare(
    `UPDATE server_alt_swap_events SET
      candidate_last_login = ?,
      login_delta_ms = ?,
      login_match = ?,
      weight = weight + ?
     WHERE id = ?`,
  ).run(candidateLastLogin, loginDeltaMs, loginMatch, extraWeight, eventId);

  if (loginMatch === 1 && extraWeight > 0) {
    const subject = event.subject_name as string;
    const candidate = event.candidate_name as string;
    const world = event.world as string;
    const row = db
      .prepare(
        `SELECT incident_count, total_weight, best_login_delta_ms, login_match_count
         FROM server_alt_scores WHERE subject_name = ? AND candidate_name = ? AND world = ?`,
      )
      .get(subject, candidate, world) as
      | {
          incident_count: number;
          total_weight: number;
          best_login_delta_ms: number | null;
          login_match_count: number;
        }
      | undefined;
    if (row) {
      const totalWeight = row.total_weight + extraWeight;
      const confidence = confidenceFromTotalWeight(totalWeight);
      let bestLogin = row.best_login_delta_ms;
      if (
        loginDeltaMs != null &&
        (bestLogin == null || loginDeltaMs < bestLogin)
      ) {
        bestLogin = loginDeltaMs;
      }
      db.prepare(
        `UPDATE server_alt_scores SET
          total_weight = ?,
          confidence_pct = ?,
          best_login_delta_ms = ?,
          login_match_count = login_match_count + 1
         WHERE subject_name = ? AND candidate_name = ? AND world = ?`,
      ).run(
        totalWeight,
        confidence,
        bestLogin,
        subject,
        candidate,
        world,
      );
    }
  }
}