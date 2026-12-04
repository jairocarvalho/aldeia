import type Database from "better-sqlite3";
import {
  confidenceFromTotalWeight,
  SCAN_LOGIN_MATCH_MS,
  SCAN_LOGIN_WEIGHT_BOOST,
} from "../scan/scoring.js";

export interface ScanPollStatus {
  lastScanAt: string | null;
  nextScanAt: string | null;
  lastError: string | null;
  lastDurationMs: number | null;
  currentIntervalMs: number;
}

export function runScanMigrations(database: Database.Database): void {
  database.exec(`
    CREATE TABLE IF NOT EXISTS scan_world_snapshots (
      world TEXT PRIMARY KEY,
      observed_at TEXT NOT NULL,
      players_json TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS alt_swap_events (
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

    CREATE INDEX IF NOT EXISTS idx_alt_swap_subject
      ON alt_swap_events(subject_name, world);

    CREATE TABLE IF NOT EXISTS alt_scores (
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

    CREATE TABLE IF NOT EXISTS character_profiles (
      name TEXT PRIMARY KEY,
      last_login_at TEXT,
      fetched_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS scan_poll_status (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      last_scan_at TEXT,
      next_scan_at TEXT,
      last_error TEXT,
      last_duration_ms INTEGER,
      current_interval_ms INTEGER DEFAULT 37000
    );

    CREATE TABLE IF NOT EXISTS scan_profile_queue (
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
      "INSERT OR IGNORE INTO scan_poll_status (id, current_interval_ms) VALUES (1, 37000)",
    )
    .run();
}

export function getScanPollStatus(db: Database.Database): ScanPollStatus {
  const row = db
    .prepare("SELECT * FROM scan_poll_status WHERE id = 1")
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

export function updateScanPollStatus(
  db: Database.Database,
  partial: Partial<ScanPollStatus>,
): void {
  const cur = getScanPollStatus(db);
  db.prepare(
    `UPDATE scan_poll_status SET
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

export interface WorldSnapshot {
  world: string;
  observedAt: string | null;
  playerNames: string[];
}

export function loadWorldSnapshot(
  db: Database.Database,
  world: string,
): WorldSnapshot | null {
  const row = db
    .prepare(
      "SELECT world, observed_at, players_json FROM scan_world_snapshots WHERE world = ?",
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

export function saveWorldSnapshot(
  db: Database.Database,
  world: string,
  observedAt: string,
  playerNames: string[],
): void {
  db.prepare(
    `INSERT INTO scan_world_snapshots (world, observed_at, players_json)
     VALUES (?, ?, ?)
     ON CONFLICT(world) DO UPDATE SET
       observed_at = excluded.observed_at,
       players_json = excluded.players_json`,
  ).run(world, observedAt, JSON.stringify(playerNames));
}

export interface SwapEventInput {
  subjectName: string;
  candidateName: string;
  world: string;
  observedAt: string;
  subjectExitAt: string;
  deltaMs: number;
  weight: number;
}

export function insertSwapEvent(
  db: Database.Database,
  event: SwapEventInput,
): number {
  const r = db
    .prepare(
      `INSERT INTO alt_swap_events (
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

export function enqueueProfileForEvent(
  db: Database.Database,
  eventId: number,
  candidateName: string,
  subjectExitAt: string,
): void {
  db.prepare(
    `INSERT OR IGNORE INTO scan_profile_queue (event_id, candidate_name, subject_exit_at)
     VALUES (?, ?, ?)`,
  ).run(eventId, candidateName, subjectExitAt);
}

function upsertScore(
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
       FROM alt_scores WHERE subject_name = ? AND candidate_name = ? AND world = ?`,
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
    `INSERT INTO alt_scores (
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

export function recordSwapEvents(
  db: Database.Database,
  events: SwapEventInput[],
  enqueueProfiles: boolean,
): number[] {
  const ids: number[] = [];
  const tx = db.transaction(() => {
    for (const ev of events) {
      const id = insertSwapEvent(db, ev);
      ids.push(id);
      upsertScore(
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
        enqueueProfileForEvent(db, id, ev.candidateName, ev.subjectExitAt);
      }
    }
  });
  tx();
  return ids;
}

export interface AltScoreRow {
  subjectName: string;
  candidateName: string;
  world: string;
  incidentCount: number;
  totalWeight: number;
  confidencePct: number;
  bestLoginDeltaMs: number | null;
  loginMatchCount: number;
  lastEventAt: string | null;
  profileUrl: string;
}

const PROFILE_BASE = "https://aldeiaonline.com/characterprofile.php?name=";

function mapAltScoreRow(row: Record<string, unknown>): AltScoreRow {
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
  };
}

export function listAllAltScores(
  db: Database.Database,
  minConfidence = 0,
  world?: string,
  rosterNames?: string[],
): AltScoreRow[] {
  const rosterSet =
    rosterNames && rosterNames.length > 0
      ? new Set(rosterNames.map((n) => n.toLowerCase()))
      : null;

  const rows = db
    .prepare(
      `SELECT * FROM alt_scores
       WHERE confidence_pct >= ?
       ${world ? "AND world = ?" : ""}
       ORDER BY confidence_pct DESC, total_weight DESC, subject_name ASC`,
    )
    .all(...(world ? [minConfidence, world] : [minConfidence])) as Record<
    string,
    unknown
  >[];

  return rows
    .map(mapAltScoreRow)
    .filter((r) =>
      rosterSet ? rosterSet.has(r.subjectName.toLowerCase()) : true,
    );
}

export function listAltScoresForSubject(
  db: Database.Database,
  subjectName: string,
  world?: string,
  minConfidence = 0,
): AltScoreRow[] {
  const rows = db
    .prepare(
      `SELECT * FROM alt_scores
       WHERE lower(subject_name) = lower(?)
       ${world ? "AND world = ?" : ""}
       AND confidence_pct >= ?
       ORDER BY confidence_pct DESC, total_weight DESC`,
    )
    .all(
      ...(world
        ? [subjectName, world, minConfidence]
        : [subjectName, minConfidence]),
    ) as Record<string, unknown>[];

  return rows.map(mapAltScoreRow);
}

export function getCachedProfile(
  db: Database.Database,
  name: string,
  maxAgeMs: number,
): { lastLoginAt: string | null; fetchedAt: string } | null {
  const row = db
    .prepare("SELECT last_login_at, fetched_at FROM character_profiles WHERE name = ?")
    .get(name) as
    | { last_login_at: string | null; fetched_at: string }
    | undefined;
  if (!row) return null;
  const age = Date.now() - Date.parse(row.fetched_at);
  if (age > maxAgeMs) return null;
  return { lastLoginAt: row.last_login_at, fetchedAt: row.fetched_at };
}

export function saveProfileCache(
  db: Database.Database,
  name: string,
  lastLoginAt: string | null,
): void {
  db.prepare(
    `INSERT INTO character_profiles (name, last_login_at, fetched_at)
     VALUES (?, ?, datetime('now'))
     ON CONFLICT(name) DO UPDATE SET
       last_login_at = excluded.last_login_at,
       fetched_at = datetime('now')`,
  ).run(name, lastLoginAt);
}

export interface ProfileQueueItem {
  id: number;
  eventId: number;
  candidateName: string;
  subjectExitAt: string;
}

export function claimNextProfileJob(
  db: Database.Database,
): ProfileQueueItem | null {
  const row = db
    .prepare(
      `SELECT id, event_id, candidate_name, subject_exit_at
       FROM scan_profile_queue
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
  db.prepare("DELETE FROM scan_profile_queue WHERE id = ?").run(row.id);
  return {
    id: row.id,
    eventId: row.event_id,
    candidateName: row.candidate_name,
    subjectExitAt: row.subject_exit_at,
  };
}

export function applyProfileEnrichment(
  db: Database.Database,
  eventId: number,
  candidateLastLogin: string | null,
  subjectExitAt: string,
): void {
  const event = db
    .prepare("SELECT * FROM alt_swap_events WHERE id = ?")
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
    `UPDATE alt_swap_events SET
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
    const observedAt = event.observed_at as string;
    const row = db
      .prepare(
        `SELECT incident_count, total_weight, best_login_delta_ms, login_match_count
         FROM alt_scores WHERE subject_name = ? AND candidate_name = ? AND world = ?`,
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
        `UPDATE alt_scores SET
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

export interface ScanPersistenceStats {
  altScoresCount: number;
  swapEventsCount: number;
  watchlistCount: number;
  worldSnapshots: { world: string; observedAt: string }[];
}

export function getScanPersistenceStats(
  db: Database.Database,
): ScanPersistenceStats {
  const altScoresCount = (
    db.prepare("SELECT COUNT(*) as c FROM alt_scores").get() as { c: number }
  ).c;
  const swapEventsCount = (
    db.prepare("SELECT COUNT(*) as c FROM alt_swap_events").get() as {
      c: number;
    }
  ).c;
  const watchlistCount = (
    db.prepare("SELECT COUNT(*) as c FROM scan_watchlist").get() as {
      c: number;
    }
  ).c;
  const worldSnapshots = (
    db
      .prepare("SELECT world, observed_at FROM scan_world_snapshots")
      .all() as { world: string; observed_at: string }[]
  ).map((r) => ({ world: r.world, observedAt: r.observed_at }));

  return {
    altScoresCount,
    swapEventsCount,
    watchlistCount,
    worldSnapshots,
  };
}