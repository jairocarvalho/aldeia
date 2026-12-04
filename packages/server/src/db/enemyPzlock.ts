import type Database from "better-sqlite3";
import type { DeathRow } from "../enemy/types.js";

export const ENEMY_PZLOCK_MS = 15 * 60 * 1000;

export interface EnemyPzlockEntry {
  id: number;
  killerName: string;
  victimName: string;
  victimLevel: number | null;
  world: string;
  killedAt: string;
  pzlockUntil: string;
  killerProfileUrl: string;
  victimProfileUrl: string;
}

export interface EnemyPzlockPollResult {
  newKills: EnemyPzlockEntry[];
}

export function runEnemyPzlockMigrations(db: Database.Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS enemy_pzlock_kills (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      killer_name TEXT NOT NULL,
      victim_name TEXT NOT NULL,
      victim_level INTEGER,
      world TEXT NOT NULL,
      killed_at TEXT NOT NULL,
      pzlock_until TEXT NOT NULL,
      killer_profile_url TEXT NOT NULL,
      victim_profile_url TEXT NOT NULL,
      detected_at TEXT NOT NULL,
      UNIQUE (killer_name, victim_name, killed_at)
    );
    CREATE INDEX IF NOT EXISTS idx_enemy_pzlock_until ON enemy_pzlock_kills (pzlock_until);
  `);
}

function rowToEntry(row: Record<string, unknown>): EnemyPzlockEntry {
  return {
    id: row.id as number,
    killerName: row.killer_name as string,
    victimName: row.victim_name as string,
    victimLevel: (row.victim_level as number | null) ?? null,
    world: row.world as string,
    killedAt: row.killed_at as string,
    pzlockUntil: row.pzlock_until as string,
    killerProfileUrl: row.killer_profile_url as string,
    victimProfileUrl: row.victim_profile_url as string,
  };
}

export function listActiveEnemyPzlocks(db: Database.Database): EnemyPzlockEntry[] {
  const nowIso = new Date().toISOString();
  const rows = db
    .prepare(
      `SELECT * FROM enemy_pzlock_kills
       WHERE pzlock_until > ?
       ORDER BY pzlock_until DESC, killed_at DESC`,
    )
    .all(nowIso) as Record<string, unknown>[];
  return rows.map(rowToEntry);
}

export function pruneExpiredEnemyPzlocks(db: Database.Database): void {
  const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  db.prepare(
    "DELETE FROM enemy_pzlock_kills WHERE pzlock_until < ?",
  ).run(cutoff);
}

export function processEnemyPzlockFromDeaths(
  db: Database.Database,
  deaths: DeathRow[],
  rosterNames: string[],
  guildWorld: string,
  pollIntervalMs: number,
): EnemyPzlockPollResult {
  const roster = new Set(rosterNames.map((n) => n.toLowerCase()));
  const now = Date.now();
  const freshMs = pollIntervalMs + 90_000;

  const insert = db.prepare(`
    INSERT OR IGNORE INTO enemy_pzlock_kills (
      killer_name, victim_name, victim_level, world,
      killed_at, pzlock_until, killer_profile_url, victim_profile_url, detected_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const newKills: EnemyPzlockEntry[] = [];

  for (const d of deaths) {
    if (!d.killerIsPlayer) continue;
    if (!roster.has(d.killerName.toLowerCase())) continue;
    if (guildWorld && d.world !== guildWorld) continue;

    const killedMs = Date.parse(d.killedAt);
    if (!Number.isFinite(killedMs)) continue;

    const pzlockUntil = new Date(killedMs + ENEMY_PZLOCK_MS).toISOString();
    if (Date.parse(pzlockUntil) <= now) continue;

    const killerProfileUrl =
      d.killerProfileUrl ??
      `https://aldeiaonline.com/characterprofile.php?name=${encodeURIComponent(d.killerName)}`;

    const result = insert.run(
      d.killerName,
      d.victimName,
      d.victimLevel,
      d.world,
      d.killedAt,
      pzlockUntil,
      killerProfileUrl,
      d.victimProfileUrl,
      new Date().toISOString(),
    );

    if (result.changes === 0) continue;
    if (now - killedMs > freshMs) continue;

    const row = db
      .prepare(
        "SELECT * FROM enemy_pzlock_kills WHERE killer_name = ? AND victim_name = ? AND killed_at = ?",
      )
      .get(d.killerName, d.victimName, d.killedAt) as Record<string, unknown>;
    if (row) newKills.push(rowToEntry(row));
  }

  pruneExpiredEnemyPzlocks(db);
  return { newKills };
}

export function isEnemyPzlockActive(
  entry: EnemyPzlockEntry,
  now = Date.now(),
): boolean {
  return Date.parse(entry.pzlockUntil) > now;
}