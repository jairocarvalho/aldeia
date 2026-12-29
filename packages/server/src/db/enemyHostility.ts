import type Database from "better-sqlite3";
import type { DeathRow } from "../enemy/types.js";

/** Início fixo da contagem (meia-noite America/Sao_Paulo). */
export const ENEMY_HOSTILITY_SINCE_ISO = "2025-12-01T03:00:00.000Z";

const HOSTILITY_BACKFILL_KEY = "hostilityBackfillAt";
const HOSTILITY_BACKFILL_EPOCH_KEY = "hostilityBackfillEpoch";
const HOSTILITY_EPOCH_LABEL = "2025-12-01";

export interface HostilityKill {
  id: number;
  guildName: string;
  killerName: string;
  victimName: string;
  victimLevel: number | null;
  world: string;
  killedAt: string;
  killerProfileUrl: string;
  victimProfileUrl: string;
}

export interface EnemyHostilityGuildPayload {
  guildName: string;
  total: number;
  kills: HostilityKill[];
}

export interface EnemyHostilityPayload {
  guilds: EnemyHostilityGuildPayload[];
  /** ISO do marco inicial (>= este instante entra na hostilidade). */
  sinceAt: string;
}

export function hostilityCutoffIso(): string {
  return ENEMY_HOSTILITY_SINCE_ISO;
}

export function runEnemyHostilityMigrations(db: Database.Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS enemy_hostility_kills (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      guild_name TEXT NOT NULL,
      killer_name TEXT NOT NULL,
      victim_name TEXT NOT NULL,
      victim_level INTEGER,
      world TEXT NOT NULL,
      killed_at TEXT NOT NULL,
      killer_profile_url TEXT NOT NULL,
      victim_profile_url TEXT NOT NULL,
      detected_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (killer_name, victim_name, killed_at)
    );
    CREATE INDEX IF NOT EXISTS idx_enemy_hostility_guild_at
      ON enemy_hostility_kills (guild_name, killed_at DESC);
  `);
}

function rowToKill(row: Record<string, unknown>): HostilityKill {
  return {
    id: row.id as number,
    guildName: row.guild_name as string,
    killerName: row.killer_name as string,
    victimName: row.victim_name as string,
    victimLevel: (row.victim_level as number | null) ?? null,
    world: row.world as string,
    killedAt: row.killed_at as string,
    killerProfileUrl: row.killer_profile_url as string,
    victimProfileUrl: row.victim_profile_url as string,
  };
}

export function processHostilityFromDeaths(
  db: Database.Database,
  deaths: DeathRow[],
  guildName: string,
  rosterNames: string[],
  guildWorld: string,
): number {
  const roster = new Set(rosterNames.map((n) => n.toLowerCase()));

  const insert = db.prepare(`
    INSERT OR IGNORE INTO enemy_hostility_kills (
      guild_name, killer_name, victim_name, victim_level, world,
      killed_at, killer_profile_url, victim_profile_url, detected_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  let inserted = 0;
  const detectedAt = new Date().toISOString();

  const sinceMs = Date.parse(hostilityCutoffIso());

  for (const d of deaths) {
    if (!d.killerIsPlayer) continue;
    if (!roster.has(d.killerName.toLowerCase())) continue;
    if (guildWorld && d.world !== guildWorld) continue;

    const killedMs = Date.parse(d.killedAt);
    if (!Number.isFinite(killedMs) || killedMs < sinceMs) continue;

    const killerProfileUrl =
      d.killerProfileUrl ??
      `https://aldeiaonline.com/characterprofile.php?name=${encodeURIComponent(d.killerName)}`;

    const result = insert.run(
      guildName,
      d.killerName,
      d.victimName,
      d.victimLevel,
      d.world,
      d.killedAt,
      killerProfileUrl,
      d.victimProfileUrl,
      detectedAt,
    );
    if (result.changes > 0) inserted++;
  }

  return inserted;
}

export function countHostilityByGuild(
  db: Database.Database,
  guildName: string,
  sinceIso: string,
): number {
  const row = db
    .prepare(
      `SELECT COUNT(*) AS c FROM enemy_hostility_kills
       WHERE guild_name = ? AND killed_at >= ?`,
    )
    .get(guildName, sinceIso) as { c: number };
  return row.c;
}

export function listHostilityByGuild(
  db: Database.Database,
  guildName: string,
  sinceIso: string,
): HostilityKill[] {
  const rows = db
    .prepare(
      `SELECT * FROM enemy_hostility_kills
       WHERE guild_name = ? AND killed_at >= ?
       ORDER BY killed_at DESC, id DESC`,
    )
    .all(guildName, sinceIso) as Record<string, unknown>[];
  return rows.map(rowToKill);
}

/** Remove só kills anteriores ao marco (não há janela rolante). */
export function pruneHostilityBeforeEpoch(db: Database.Database): number {
  const cutoff = hostilityCutoffIso();
  const r = db
    .prepare("DELETE FROM enemy_hostility_kills WHERE killed_at < ?")
    .run(cutoff);
  return r.changes;
}

export function buildEnemyHostilityPayload(
  db: Database.Database,
  guildNames: string[],
): EnemyHostilityPayload {
  const since = hostilityCutoffIso();
  return {
    sinceAt: since,
    guilds: guildNames.map((guildName) => ({
      guildName,
      total: countHostilityByGuild(db, guildName, since),
      kills: listHostilityByGuild(db, guildName, since),
    })),
  };
}

export function isHostilityBackfillDone(db: Database.Database): boolean {
  const at = db
    .prepare("SELECT value FROM settings WHERE key = ?")
    .get(HOSTILITY_BACKFILL_KEY) as { value: string } | undefined;
  const epoch = db
    .prepare("SELECT value FROM settings WHERE key = ?")
    .get(HOSTILITY_BACKFILL_EPOCH_KEY) as { value: string } | undefined;
  return (
    Boolean(at?.value?.trim()) &&
    epoch?.value?.trim() === HOSTILITY_EPOCH_LABEL
  );
}

export function markHostilityBackfillDone(db: Database.Database): void {
  const upsert = db.prepare(
    `INSERT INTO settings (key, value) VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
  );
  upsert.run(HOSTILITY_BACKFILL_KEY, new Date().toISOString());
  upsert.run(HOSTILITY_BACKFILL_EPOCH_KEY, HOSTILITY_EPOCH_LABEL);
}

export interface HostilityGuildContext {
  guildName: string;
  world: string;
  rosterNames: string[];
}

let hostilityBackfillRunning = false;

export function runHostilityBackfillInBackground(
  db: Database.Database,
  contexts: HostilityGuildContext[],
  fetchDeaths: (cutoffIso: string) => Promise<DeathRow[]>,
): void {
  if (contexts.length === 0) return;
  if (isHostilityBackfillDone(db)) return;
  if (hostilityBackfillRunning) return;
  hostilityBackfillRunning = true;

  void (async () => {
    try {
      const cutoff = hostilityCutoffIso();
      console.log(
        `[hostility] backfill iniciado (desde ${HOSTILITY_EPOCH_LABEL})…`,
      );
      const deaths = await fetchDeaths(cutoff);
      let inserted = 0;
      for (const ctx of contexts) {
        inserted += processHostilityFromDeaths(
          db,
          deaths,
          ctx.guildName,
          ctx.rosterNames,
          ctx.world,
        );
      }
      pruneHostilityBeforeEpoch(db);
      markHostilityBackfillDone(db);
      console.log(
        `[hostility] backfill concluído: ${deaths.length} mortes lidas, ${inserted} kills novas`,
      );
    } catch (err) {
      console.error(
        "[hostility] backfill falhou:",
        err instanceof Error ? err.message : err,
      );
    } finally {
      hostilityBackfillRunning = false;
    }
  })();
}