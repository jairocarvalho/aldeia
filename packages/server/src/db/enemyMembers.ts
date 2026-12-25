import type Database from "better-sqlite3";
import { HUNTING_BADGE_MS, LEVEL_UP_BADGE_MS } from "./schema.js";
import type {
  EnemyMember,
  GuildMemberRow,
  OnlinePlayerRow,
  PowerGamerRow,
} from "../enemy/types.js";

export function runEnemyMemberMigrations(database: Database.Database): void {
  const cols = database
    .prepare("PRAGMA table_info(enemy_members)")
    .all() as { name: string }[];
  if (!cols.some((c) => c.name === "hunting")) {
    database.exec(
      "ALTER TABLE enemy_members ADD COLUMN hunting INTEGER NOT NULL DEFAULT 0",
    );
  }
  if (!cols.some((c) => c.name === "gained_today")) {
    database.exec("ALTER TABLE enemy_members ADD COLUMN gained_today INTEGER");
  }
  if (!cols.some((c) => c.name === "hunting_since")) {
    database.exec("ALTER TABLE enemy_members ADD COLUMN hunting_since TEXT");
  }
  if (!cols.some((c) => c.name === "died_at")) {
    database.exec("ALTER TABLE enemy_members ADD COLUMN died_at TEXT");
  }
  if (!cols.some((c) => c.name === "level_before_death")) {
    database.exec(
      "ALTER TABLE enemy_members ADD COLUMN level_before_death INTEGER",
    );
  }
  if (!cols.some((c) => c.name === "in_roster")) {
    database.exec(
      "ALTER TABLE enemy_members ADD COLUMN in_roster INTEGER NOT NULL DEFAULT 1",
    );
  }
  if (!cols.some((c) => c.name === "off_roster_at")) {
    database.exec("ALTER TABLE enemy_members ADD COLUMN off_roster_at TEXT");
  }

  migrateEnemyMembersGuildCompositePk(database);

  const colsAfterPk = database
    .prepare("PRAGMA table_info(enemy_members)")
    .all() as { name: string }[];
  if (!colsAfterPk.some((c) => c.name === "magic_level")) {
    database.exec("ALTER TABLE enemy_members ADD COLUMN magic_level INTEGER");
  }
}

function migrateEnemyMembersGuildCompositePk(
  database: Database.Database,
): void {
  const cols = database
    .prepare("PRAGMA table_info(enemy_members)")
    .all() as { name: string }[];
  if (cols.some((c) => c.name === "guild_name")) {
    return;
  }

  const settingsRow = database
    .prepare("SELECT value FROM settings WHERE key = 'enemyGuildName'")
    .get() as { value: string } | undefined;
  const legacyGuild =
    settingsRow?.value?.trim() || "Exercito Vermelho";

  database.exec(`
    CREATE TABLE enemy_members_v2 (
      guild_name TEXT NOT NULL,
      name TEXT NOT NULL,
      rank TEXT NOT NULL,
      title TEXT,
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
      in_roster INTEGER NOT NULL DEFAULT 1,
      off_roster_at TEXT,
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (guild_name, name)
    );
  `);

  database
    .prepare(
      `INSERT INTO enemy_members_v2 (
        guild_name, name, rank, title, vocation, world, level, previous_level,
        online, hunting, gained_today, hunting_since, leveled_up_at,
        died_at, level_before_death, profile_url, in_roster, off_roster_at, updated_at
      )
      SELECT
        ?, name, rank, title, vocation, world, level, previous_level,
        online, hunting, gained_today, hunting_since, leveled_up_at,
        died_at, level_before_death, profile_url, in_roster, off_roster_at, updated_at
      FROM enemy_members`,
    )
    .run(legacyGuild);

  database.exec(`
    DROP TABLE enemy_members;
    ALTER TABLE enemy_members_v2 RENAME TO enemy_members;
  `);
}

const PROFILE_BASE = "https://aldeiaonline.com/characterprofile.php?name=";

export function normalizeCharacterName(name: string): string {
  return name.trim().toLowerCase();
}

function profileUrl(name: string): string {
  return `${PROFILE_BASE}${encodeURIComponent(name)}`;
}

function rowToEnemy(row: Record<string, unknown>): EnemyMember {
  return {
    guildName: row.guild_name as string,
    name: row.name as string,
    rank: row.rank as string,
    title: (row.title as string | null) ?? null,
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
    updatedAt: row.updated_at as string,
    inRoster: row.in_roster === undefined ? true : Boolean(row.in_roster),
    offRosterAt: (row.off_roster_at as string | null) ?? null,
    magicLevel: (row.magic_level as number | null) ?? null,
  };
}

export function syncMagicLevelsFromHighscores(
  db: Database.Database,
  rows: { name: string; magicLevel: number }[],
): void {
  const update = db.prepare(
    `UPDATE enemy_members SET magic_level = ? WHERE lower(trim(name)) = lower(trim(?))`,
  );
  const tx = db.transaction(() => {
    for (const row of rows) {
      update.run(row.magicLevel, row.name);
    }
  });
  tx();
}

export function listEnemyMembers(db: Database.Database): EnemyMember[] {
  const rows = db
    .prepare("SELECT * FROM enemy_members")
    .all() as Record<string, unknown>[];
  return rows.map(rowToEnemy).sort((a, b) => compareEnemyMembers(a, b));
}

export function compareEnemyMembers(a: EnemyMember, b: EnemyMember): number {
  const byGuild = a.guildName.localeCompare(b.guildName, "pt-BR");
  if (byGuild !== 0) return byGuild;
  if (a.online !== b.online) return a.online ? -1 : 1;
  if (a.hunting !== b.hunting) return a.hunting ? -1 : 1;
  const aUp = isLevelUpBadgeActive(a);
  const bUp = isLevelUpBadgeActive(b);
  if (aUp !== bUp) return aUp ? -1 : 1;
  if (b.level !== a.level) return b.level - a.level;
  return a.name.localeCompare(b.name, "pt-BR");
}

export function isLevelUpBadgeActive(m: EnemyMember, now = Date.now()): boolean {
  if (!m.leveledUpAt) return false;
  return now - Date.parse(m.leveledUpAt) < LEVEL_UP_BADGE_MS;
}

export function isDeathBadgeActive(m: EnemyMember, now = Date.now()): boolean {
  if (!m.diedAt) return false;
  return now - Date.parse(m.diedAt) < LEVEL_UP_BADGE_MS;
}

export function formatDeathBadgeText(m: EnemyMember): string {
  const before = m.levelBeforeDeath ?? m.level;
  if (before === m.level) return `Morreu: ${m.level}`;
  return `Morreu: ${before} → ${m.level}`;
}

export interface HuntingStateInput {
  online: boolean;
  previousGainedToday: number | null | undefined;
  currentGainedToday: number | null | undefined;
  huntingSince: string | null | undefined;
  now?: number;
}

/**
 * Caçando: online, no ranking, gained subiu vs baseline — badge por HUNTING_BADGE_MS.
 * Se o gained ficar igual nos polls seguintes, mantém até expirar a janela.
 * Offline congela baseline; não segue powergamers.
 */
export function resolveHuntingState(input: HuntingStateInput): {
  hunting: boolean;
  gainedToday: number | null;
  huntingSince: string | null;
} {
  const now = input.now ?? Date.now();
  const {
    online,
    previousGainedToday: prevGained,
    currentGainedToday: currentGained,
  } = input;
  let huntingSince = input.huntingSince ?? null;

  if (!online) {
    return {
      hunting: false,
      gainedToday: prevGained ?? null,
      huntingSince: null,
    };
  }

  if (currentGained == null) {
    return {
      hunting: false,
      gainedToday: prevGained ?? null,
      huntingSince: null,
    };
  }

  const gainedToday = currentGained;
  const gainedIncreased =
    prevGained != null && currentGained > prevGained;
  const gainedDropped =
    prevGained != null && currentGained < prevGained;

  if (gainedDropped) {
    huntingSince = null;
  } else if (gainedIncreased) {
    huntingSince = new Date(now).toISOString();
  }

  if (
    huntingSince != null &&
    now - Date.parse(huntingSince) >= HUNTING_BADGE_MS
  ) {
    huntingSince = null;
  }

  const hunting =
    huntingSince != null &&
    now - Date.parse(huntingSince) < HUNTING_BADGE_MS;

  return { hunting, gainedToday, huntingSince };
}

export function isHuntingBadgeActive(
  huntingSince: string | null | undefined,
  now = Date.now(),
): boolean {
  if (!huntingSince) return false;
  return now - Date.parse(huntingSince) < HUNTING_BADGE_MS;
}

export interface EnemyPollAlerts {
  newlyOnline: EnemyMember[];
  leveledUp: EnemyMember[];
  newlyHunting: EnemyMember[];
  newlyDied: EnemyMember[];
}

export function applyEnemyPollSnapshot(
  db: Database.Database,
  guildName: string,
  roster: GuildMemberRow[],
  onlinePlayers: OnlinePlayerRow[],
  powergamers: PowerGamerRow[],
  world: string,
): EnemyPollAlerts {
  const onlineByName = new Map<string, OnlinePlayerRow>();
  for (const p of onlinePlayers) {
    if (p.world === world) {
      onlineByName.set(normalizeCharacterName(p.name), p);
    }
  }

  const powerByName = new Map<string, PowerGamerRow>();
  for (const p of powergamers) {
    if (p.world === world && p.gainedToday > 0) {
      powerByName.set(normalizeCharacterName(p.name), p);
    }
  }

  const existingRows = db
    .prepare("SELECT * FROM enemy_members WHERE guild_name = ?")
    .all(guildName) as Record<string, unknown>[];
  const existingByName = new Map(
    existingRows.map((r) => [r.name as string, rowToEnemy(r)]),
  );

  const upsert = db.prepare(
    `INSERT INTO enemy_members (
      guild_name, name, rank, title, vocation, world, level, previous_level,
      online, hunting, gained_today, hunting_since, leveled_up_at,
      died_at, level_before_death, profile_url, in_roster, off_roster_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, NULL, datetime('now'))
    ON CONFLICT(guild_name, name) DO UPDATE SET
      rank = excluded.rank,
      title = excluded.title,
      vocation = excluded.vocation,
      world = excluded.world,
      level = excluded.level,
      previous_level = excluded.previous_level,
      online = excluded.online,
      hunting = excluded.hunting,
      gained_today = excluded.gained_today,
      hunting_since = excluded.hunting_since,
      leveled_up_at = excluded.leveled_up_at,
      died_at = excluded.died_at,
      level_before_death = excluded.level_before_death,
      profile_url = excluded.profile_url,
      in_roster = 1,
      off_roster_at = NULL,
      updated_at = datetime('now')`,
  );

  const rosterNames = new Set<string>();
  const newlyOnline: EnemyMember[] = [];
  const leveledUp: EnemyMember[] = [];
  const newlyHunting: EnemyMember[] = [];
  const newlyDied: EnemyMember[] = [];
  const now = Date.now();

  const tx = db.transaction(() => {
    for (const m of roster) {
      rosterNames.add(m.name);
      const prev = existingByName.get(m.name);
      const onlineHit = onlineByName.get(normalizeCharacterName(m.name));
      const online = onlineHit != null;
      let level = m.level;
      if (online && onlineHit.level > 0) {
        level = onlineHit.level;
      }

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
      let justLeveled = false;
      let justDied = false;

      if (hadStoredLevel && storedLevel != null && level < storedLevel) {
        levelBeforeDeath = storedLevel;
        diedAt = new Date().toISOString();
        leveledUpAt = null;
        previousLevel = null;
        justDied = true;
      } else if (hadStoredLevel && storedLevel != null && level > storedLevel) {
        previousLevel = storedLevel;
        leveledUpAt = new Date().toISOString();
        diedAt = null;
        levelBeforeDeath = null;
        justLeveled = true;
      }

      const wasOnline = prev?.online ?? false;
      const wasHunting = prev?.hunting ?? false;
      const powerHit = powerByName.get(normalizeCharacterName(m.name));
      const currentGained = powerHit?.gainedToday ?? null;
      const { hunting, gainedToday, huntingSince } = resolveHuntingState({
        online,
        previousGainedToday: prev?.gainedToday,
        currentGainedToday: currentGained,
        huntingSince: prev?.huntingSince,
        now,
      });
      const member: EnemyMember = {
        guildName,
        name: m.name,
        rank: m.rank,
        title: m.title,
        vocation: m.vocation,
        world,
        level,
        previousLevel,
        online,
        hunting,
        gainedToday,
        huntingSince,
        leveledUpAt,
        diedAt,
        levelBeforeDeath,
        profileUrl: profileUrl(m.name),
        updatedAt: new Date().toISOString(),
        inRoster: true,
        offRosterAt: null,
        magicLevel: prev?.magicLevel ?? null,
      };

      upsert.run(
        guildName,
        member.name,
        member.rank,
        member.title,
        member.vocation,
        member.world,
        member.level,
        member.previousLevel,
        member.online ? 1 : 0,
        member.hunting ? 1 : 0,
        member.gainedToday,
        member.huntingSince,
        member.leveledUpAt,
        member.diedAt,
        member.levelBeforeDeath,
        member.profileUrl,
      );

      if (online && !wasOnline) newlyOnline.push(member);
      if (justLeveled) leveledUp.push(member);
      if (justDied) newlyDied.push(member);
      if (hunting && !wasHunting && online) newlyHunting.push(member);
    }

    const markOffRoster = db.prepare(
      `UPDATE enemy_members SET in_roster = 0, off_roster_at = datetime('now')
       WHERE guild_name = ? AND name = ? AND in_roster != 0`,
    );
    const deleteMember = db.prepare(
      "DELETE FROM enemy_members WHERE guild_name = ? AND name = ?",
    );

    if (rosterNames.size === 0) {
      db.prepare("DELETE FROM enemy_members WHERE guild_name = ?").run(guildName);
    } else {
      for (const row of existingRows) {
        const name = row.name as string;
        if (rosterNames.has(name)) continue;
        const wasOff = row.in_roster === 0;
        if (wasOff) {
          deleteMember.run(guildName, name);
        } else {
          markOffRoster.run(guildName, name);
        }
      }
    }
  });

  tx();
  return { newlyOnline, leveledUp, newlyHunting, newlyDied };
}