import type Database from "better-sqlite3";
import { LEVEL_UP_BADGE_MS } from "./schema.js";
import type { EnemyMember, GuildMemberRow, OnlinePlayerRow } from "../enemy/types.js";

const PROFILE_BASE = "https://aldeiaonline.com/characterprofile.php?name=";

export function normalizeCharacterName(name: string): string {
  return name.trim().toLowerCase();
}

function profileUrl(name: string): string {
  return `${PROFILE_BASE}${encodeURIComponent(name)}`;
}

function rowToEnemy(row: Record<string, unknown>): EnemyMember {
  return {
    name: row.name as string,
    rank: row.rank as string,
    title: (row.title as string | null) ?? null,
    vocation: row.vocation as string,
    world: row.world as string,
    level: row.level as number,
    previousLevel: (row.previous_level as number | null) ?? null,
    online: Boolean(row.online),
    leveledUpAt: (row.leveled_up_at as string | null) ?? null,
    profileUrl: row.profile_url as string,
    updatedAt: row.updated_at as string,
  };
}

export function listEnemyMembers(db: Database.Database): EnemyMember[] {
  const rows = db
    .prepare("SELECT * FROM enemy_members")
    .all() as Record<string, unknown>[];
  return rows.map(rowToEnemy).sort((a, b) => compareEnemyMembers(a, b));
}

export function compareEnemyMembers(a: EnemyMember, b: EnemyMember): number {
  if (a.online !== b.online) return a.online ? -1 : 1;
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

export interface EnemyPollAlerts {
  newlyOnline: EnemyMember[];
  leveledUp: EnemyMember[];
}

export function applyEnemyPollSnapshot(
  db: Database.Database,
  roster: GuildMemberRow[],
  onlinePlayers: OnlinePlayerRow[],
  world: string,
): EnemyPollAlerts {
  const onlineByName = new Map<string, OnlinePlayerRow>();
  for (const p of onlinePlayers) {
    if (p.world === world) {
      onlineByName.set(normalizeCharacterName(p.name), p);
    }
  }

  const existingRows = db
    .prepare("SELECT * FROM enemy_members")
    .all() as Record<string, unknown>[];
  const existingByName = new Map(
    existingRows.map((r) => [r.name as string, rowToEnemy(r)]),
  );

  const upsert = db.prepare(
    `INSERT INTO enemy_members (
      name, rank, title, vocation, world, level, previous_level,
      online, leveled_up_at, profile_url, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
    ON CONFLICT(name) DO UPDATE SET
      rank = excluded.rank,
      title = excluded.title,
      vocation = excluded.vocation,
      world = excluded.world,
      level = excluded.level,
      previous_level = excluded.previous_level,
      online = excluded.online,
      leveled_up_at = excluded.leveled_up_at,
      profile_url = excluded.profile_url,
      updated_at = datetime('now')`,
  );

  const rosterNames = new Set<string>();
  const newlyOnline: EnemyMember[] = [];
  const leveledUp: EnemyMember[] = [];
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

      if (leveledUpAt && now - Date.parse(leveledUpAt) >= LEVEL_UP_BADGE_MS) {
        leveledUpAt = null;
        previousLevel = null;
      }

      const hadStoredLevel = prev != null;
      const storedLevel = prev?.level ?? null;
      let justLeveled = false;

      if (hadStoredLevel && storedLevel != null && level > storedLevel) {
        previousLevel = storedLevel;
        leveledUpAt = new Date().toISOString();
        justLeveled = true;
      }

      const wasOnline = prev?.online ?? false;
      const member: EnemyMember = {
        name: m.name,
        rank: m.rank,
        title: m.title,
        vocation: m.vocation,
        world,
        level,
        previousLevel,
        online,
        leveledUpAt,
        profileUrl: profileUrl(m.name),
        updatedAt: new Date().toISOString(),
      };

      upsert.run(
        member.name,
        member.rank,
        member.title,
        member.vocation,
        member.world,
        member.level,
        member.previousLevel,
        member.online ? 1 : 0,
        member.leveledUpAt,
        member.profileUrl,
      );

      if (online && !wasOnline) newlyOnline.push(member);
      if (justLeveled) leveledUp.push(member);
    }

    if (rosterNames.size === 0) {
      db.prepare("DELETE FROM enemy_members").run();
    } else {
      const names = [...rosterNames];
      const placeholders = names.map(() => "?").join(", ");
      db.prepare(
        `DELETE FROM enemy_members WHERE name NOT IN (${placeholders})`,
      ).run(...names);
    }
  });

  tx();
  return { newlyOnline, leveledUp };
}