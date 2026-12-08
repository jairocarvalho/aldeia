import type Database from "better-sqlite3";
import { LEVEL_UP_BADGE_MS } from "./schema.js";
import type {
  OnlinePlayerRow,
  PowerGamerRow,
  ServerHuntingStats,
  ServerOnlinePlayer,
} from "../enemy/types.js";
import {
  isDeathBadgeActive,
  isLevelUpBadgeActive,
  normalizeCharacterName,
  resolveHuntingState,
} from "./enemyMembers.js";

export interface ServerHuntingPayload {
  players: ServerOnlinePlayer[];
  stats: ServerHuntingStats;
}

const PROFILE_BASE = "https://aldeiaonline.com/characterprofile.php?name=";

function profileUrl(name: string): string {
  return `${PROFILE_BASE}${encodeURIComponent(name)}`;
}

export function runServerHuntingMigrations(database: Database.Database): void {
  database.exec(`
    CREATE TABLE IF NOT EXISTS server_online_players (
      name TEXT PRIMARY KEY,
      vocation TEXT NOT NULL,
      world TEXT NOT NULL,
      level INTEGER NOT NULL,
      previous_level INTEGER,
      online INTEGER NOT NULL DEFAULT 0,
      hunting INTEGER NOT NULL DEFAULT 0,
      gained_today INTEGER,
      hunting_since TEXT,
      leveled_up_at TEXT,
      died_at TEXT,
      level_before_death INTEGER,
      profile_url TEXT NOT NULL,
      first_seen_at TEXT NOT NULL,
      last_seen_at TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);
}

function rowToPlayer(row: Record<string, unknown>): ServerOnlinePlayer {
  return {
    name: row.name as string,
    vocation: row.vocation as string,
    world: row.world as string,
    level: row.level as number,
    previousLevel: (row.previous_level as number | null) ?? null,
    online: Boolean(row.online),
    hunting: Boolean(row.hunting),
    gainedToday: (row.gained_today as number | null) ?? null,
    huntingSince: (row.hunting_since as string | null) ?? null,
    leveledUpAt: (row.leveled_up_at as string | null) ?? null,
    diedAt: (row.died_at as string | null) ?? null,
    levelBeforeDeath: (row.level_before_death as number | null) ?? null,
    profileUrl: row.profile_url as string,
    firstSeenAt: row.first_seen_at as string,
    lastSeenAt: row.last_seen_at as string,
    updatedAt: row.updated_at as string,
  };
}

export function compareServerOnlinePlayers(
  a: ServerOnlinePlayer,
  b: ServerOnlinePlayer,
): number {
  if (a.online !== b.online) return a.online ? -1 : 1;
  if (a.hunting !== b.hunting) return a.hunting ? -1 : 1;
  if (b.level !== a.level) return b.level - a.level;
  return a.name.localeCompare(b.name, "pt-BR");
}

export function computeServerHuntingStats(
  players: ServerOnlinePlayer[],
): ServerHuntingStats {
  let online = 0;
  let hunting = 0;
  for (const p of players) {
    if (p.online) online += 1;
    if (p.online && p.hunting) hunting += 1;
  }
  return {
    online,
    hunting,
    unique: players.length,
  };
}

export function listServerOnlinePlayers(
  db: Database.Database,
): ServerOnlinePlayer[] {
  const rows = db
    .prepare("SELECT * FROM server_online_players")
    .all() as Record<string, unknown>[];
  return rows.map(rowToPlayer).sort(compareServerOnlinePlayers);
}

export function getServerHuntingPayload(db: Database.Database): ServerHuntingPayload {
  const players = listServerOnlinePlayers(db);
  return {
    players,
    stats: computeServerHuntingStats(players),
  };
}

export function applyServerHuntingPoll(
  db: Database.Database,
  onlinePlayers: OnlinePlayerRow[],
  powergamers: PowerGamerRow[],
): void {
  const onlineByName = new Map<string, OnlinePlayerRow>();
  for (const p of onlinePlayers) {
    onlineByName.set(normalizeCharacterName(p.name), p);
  }

  const powerByName = new Map<string, PowerGamerRow>();
  for (const p of powergamers) {
    if (p.gainedToday > 0) {
      powerByName.set(normalizeCharacterName(p.name), p);
    }
  }

  const existingRows = db
    .prepare("SELECT * FROM server_online_players")
    .all() as Record<string, unknown>[];
  const existingByName = new Map(
    existingRows.map((r) => [r.name as string, rowToPlayer(r)]),
  );

  const insert = db.prepare(
    `INSERT INTO server_online_players (
      name, vocation, world, level, previous_level,
      online, hunting, gained_today, hunting_since,
      leveled_up_at, died_at, level_before_death,
      profile_url, first_seen_at, last_seen_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))`,
  );

  const update = db.prepare(
    `UPDATE server_online_players SET
      vocation = ?, world = ?, level = ?, previous_level = ?,
      online = ?, hunting = ?, gained_today = ?, hunting_since = ?,
      leveled_up_at = ?, died_at = ?, level_before_death = ?,
      profile_url = ?, last_seen_at = ?, updated_at = datetime('now')
     WHERE name = ?`,
  );

  const markOffline = db.prepare(
    `UPDATE server_online_players SET
      online = 0, hunting = 0, hunting_since = NULL, updated_at = datetime('now')
     WHERE name = ? AND online != 0`,
  );

  const now = Date.now();
  const nowIso = new Date(now).toISOString();
  const seenOnlineNames = new Set<string>();

  const tx = db.transaction(() => {
    for (const row of onlinePlayers) {
      const key = normalizeCharacterName(row.name);
      const displayName = row.name;
      seenOnlineNames.add(displayName);
      const prev = existingByName.get(displayName);
      const level = row.level > 0 ? row.level : (prev?.level ?? row.level);

      let leveledUpAt = prev?.leveledUpAt ?? null;
      let previousLevel = prev?.previousLevel ?? null;
      let diedAt = prev?.diedAt ?? null;
      let levelBeforeDeath = prev?.levelBeforeDeath ?? null;

      if (leveledUpAt && now - Date.parse(leveledUpAt) >= LEVEL_UP_BADGE_MS) {
        leveledUpAt = null;
        previousLevel = null;
      }
      if (diedAt && now - Date.parse(diedAt) >= LEVEL_UP_BADGE_MS) {
        diedAt = null;
        levelBeforeDeath = null;
      }

      const hadStoredLevel = prev != null;
      const storedLevel = prev?.level ?? null;

      if (hadStoredLevel && storedLevel != null && level < storedLevel) {
        levelBeforeDeath = storedLevel;
        diedAt = nowIso;
        leveledUpAt = null;
        previousLevel = null;
      } else if (hadStoredLevel && storedLevel != null && level > storedLevel) {
        previousLevel = storedLevel;
        leveledUpAt = nowIso;
        diedAt = null;
        levelBeforeDeath = null;
      }

      const powerHit = powerByName.get(key);
      const currentGained = powerHit?.gainedToday ?? null;
      const { hunting, gainedToday, huntingSince } = resolveHuntingState({
        online: true,
        previousGainedToday: prev?.gainedToday,
        currentGainedToday: currentGained,
        huntingSince: prev?.huntingSince,
        now,
      });

      if (!prev) {
        insert.run(
          displayName,
          row.vocation,
          row.world,
          level,
          previousLevel,
          1,
          hunting ? 1 : 0,
          gainedToday,
          huntingSince,
          leveledUpAt,
          diedAt,
          levelBeforeDeath,
          profileUrl(displayName),
          nowIso,
          nowIso,
        );
        continue;
      }

      update.run(
        row.vocation,
        row.world,
        level,
        previousLevel,
        1,
        hunting ? 1 : 0,
        gainedToday,
        huntingSince,
        leveledUpAt,
        diedAt,
        levelBeforeDeath,
        profileUrl(displayName),
        nowIso,
        displayName,
      );
    }

    for (const row of existingRows) {
      const name = row.name as string;
      if (seenOnlineNames.has(name)) continue;
      markOffline.run(name);
    }
  });

  tx();
}

export {
  isLevelUpBadgeActive,
  isDeathBadgeActive,
};