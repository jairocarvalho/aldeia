import type Database from "better-sqlite3";
import type { EnemyMember } from "../enemy/types.js";

export const ACTIVITY_TIMEZONE = "America/Sao_Paulo";

export type ActivityPeriod = "dawn" | "morning" | "afternoon" | "night";

export const ACTIVITY_PERIODS: ActivityPeriod[] = [
  "dawn",
  "morning",
  "afternoon",
  "night",
];

export const ACTIVITY_PERIOD_LABELS_PT: Record<ActivityPeriod, string> = {
  dawn: "Madrugada",
  morning: "Manhã",
  afternoon: "Tarde",
  night: "Noite",
};

/** ISO weekday: 1 = segunda-feira … 7 = domingo. */
export type ActivityWeekday = 1 | 2 | 3 | 4 | 5 | 6 | 7;

export const ACTIVITY_WEEKDAYS: ActivityWeekday[] = [1, 2, 3, 4, 5, 6, 7];

export const ACTIVITY_WEEKDAY_LABELS_PT: Record<ActivityWeekday, string> = {
  1: "Segunda-feira",
  2: "Terça-feira",
  3: "Quarta-feira",
  4: "Quinta-feira",
  5: "Sexta-feira",
  6: "Sábado",
  7: "Domingo",
};

export function isActivityWeekday(value: unknown): value is ActivityWeekday {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= 1 &&
    value <= 7
  );
}

/** `day` é YYYY-MM-DD no calendário de São Paulo. */
export function weekdayFromSpDay(day: string): ActivityWeekday {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!match) {
    throw new Error(`dia inválido: ${day}`);
  }
  const utcDay = new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])),
  ).getUTCDay();
  return (utcDay === 0 ? 7 : utcDay) as ActivityWeekday;
}

const META_LAST_SAMPLE = "last_sample_at";
const MIN_DELTA_MS = 10_000;
const MAX_DELTA_MS = 5 * 60_000;

export function runGuildActivityMigrations(database: Database.Database): void {
  database.exec(`
    CREATE TABLE IF NOT EXISTS guild_activity_buckets (
      guild_name TEXT NOT NULL,
      day TEXT NOT NULL,
      period TEXT NOT NULL CHECK (period IN ('dawn','morning','afternoon','night')),
      player_seconds INTEGER NOT NULL DEFAULT 0,
      online_sum INTEGER NOT NULL DEFAULT 0,
      sample_count INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (guild_name, day, period)
    );
    CREATE INDEX IF NOT EXISTS idx_guild_activity_day ON guild_activity_buckets (day);
    CREATE TABLE IF NOT EXISTS guild_activity_meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
  `);
}

function spDateFormatter(): Intl.DateTimeFormat {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: ACTIVITY_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
}

function spHourFormatter(): Intl.DateTimeFormat {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: ACTIVITY_TIMEZONE,
    hour: "numeric",
    hour12: false,
  });
}

export function dayPeriodInSaoPaulo(date: Date): {
  day: string;
  period: ActivityPeriod;
} {
  const day = spDateFormatter().format(date);
  const hour = parseInt(spHourFormatter().format(date), 10);
  let period: ActivityPeriod;
  if (hour < 6) period = "dawn";
  else if (hour < 12) period = "morning";
  else if (hour < 18) period = "afternoon";
  else period = "night";
  return { day, period };
}

export function spCalendarDaysAgo(daysBack: number, from = new Date()): string {
  return dayPeriodInSaoPaulo(
    new Date(from.getTime() - daysBack * 86_400_000),
  ).day;
}

function getMeta(db: Database.Database, key: string): string | null {
  const row = db
    .prepare("SELECT value FROM guild_activity_meta WHERE key = ?")
    .get(key) as { value: string } | undefined;
  return row?.value ?? null;
}

function setMeta(db: Database.Database, key: string, value: string): void {
  db.prepare(
    `INSERT INTO guild_activity_meta (key, value) VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
  ).run(key, value);
}

function clampDeltaMs(deltaMs: number): number {
  return Math.min(MAX_DELTA_MS, Math.max(MIN_DELTA_MS, deltaMs));
}

export function guildOnlineCountsForGuilds(
  enemies: EnemyMember[],
  guildNames: string[],
): Map<string, number> {
  const canonByKey = new Map(
    guildNames.map((g) => [g.trim().toLowerCase(), g.trim()]),
  );
  const counts = new Map<string, number>();
  for (const g of guildNames) {
    const t = g.trim();
    if (t) counts.set(t, 0);
  }
  for (const e of enemies) {
    if (e.inRoster === false || !e.online) continue;
    const canon = canonByKey.get((e.guildName ?? "").trim().toLowerCase());
    if (!canon) continue;
    counts.set(canon, (counts.get(canon) ?? 0) + 1);
  }
  return counts;
}

export function recordGuildActivitySamples(
  db: Database.Database,
  guildOnlineCounts: Map<string, number>,
  observedAt: Date,
): void {
  const observedIso = observedAt.toISOString();
  const lastIso = getMeta(db, META_LAST_SAMPLE);
  setMeta(db, META_LAST_SAMPLE, observedIso);

  if (!lastIso) return;

  const lastMs = Date.parse(lastIso);
  if (!Number.isFinite(lastMs)) return;

  const deltaMs = clampDeltaMs(observedAt.getTime() - lastMs);
  const deltaSec = Math.round(deltaMs / 1000);
  if (deltaSec <= 0) return;

  const { day, period } = dayPeriodInSaoPaulo(observedAt);

  const upsert = db.prepare(`
    INSERT INTO guild_activity_buckets (
      guild_name, day, period, player_seconds, online_sum, sample_count
    ) VALUES (?, ?, ?, ?, ?, 1)
    ON CONFLICT(guild_name, day, period) DO UPDATE SET
      player_seconds = player_seconds + excluded.player_seconds,
      online_sum = online_sum + excluded.online_sum,
      sample_count = sample_count + excluded.sample_count
  `);

  const tx = db.transaction(() => {
    for (const [guildName, onlineCount] of guildOnlineCounts) {
      if (!guildName.trim()) continue;
      const count = Math.max(0, onlineCount);
      upsert.run(
        guildName,
        day,
        period,
        count * deltaSec,
        count,
      );
    }
  });
  tx();
}

export function pruneGuildActivityBuckets(
  db: Database.Database,
  keepDays: number,
): void {
  const cutoff = spCalendarDaysAgo(keepDays);
  db.prepare("DELETE FROM guild_activity_buckets WHERE day < ?").run(cutoff);
}

export interface GuildPeriodStats {
  playerSeconds: number;
  avgOnline: number;
  samples: number;
  sharePct: number;
  isLeader: boolean;
}

export interface GuildActivityReport {
  timezone: string;
  windowDays: number;
  weekday: ActivityWeekday | null;
  periodLabels: Record<ActivityPeriod, string>;
  periods: ActivityPeriod[];
  guilds: string[];
  leadersByPeriod: Record<ActivityPeriod, string | null>;
  byGuild: Record<string, Record<ActivityPeriod, GuildPeriodStats>>;
}

interface BucketRow {
  guild_name: string;
  day: string;
  period: ActivityPeriod;
  player_seconds: number;
  online_sum: number;
  sample_count: number;
}

function emptyPeriodStats(): Record<ActivityPeriod, GuildPeriodStats> {
  return {
    dawn: {
      playerSeconds: 0,
      avgOnline: 0,
      samples: 0,
      sharePct: 0,
      isLeader: false,
    },
    morning: {
      playerSeconds: 0,
      avgOnline: 0,
      samples: 0,
      sharePct: 0,
      isLeader: false,
    },
    afternoon: {
      playerSeconds: 0,
      avgOnline: 0,
      samples: 0,
      sharePct: 0,
      isLeader: false,
    },
    night: {
      playerSeconds: 0,
      avgOnline: 0,
      samples: 0,
      sharePct: 0,
      isLeader: false,
    },
  };
}

export function getGuildActivityReport(
  db: Database.Database,
  options: {
    windowDays: number;
    guilds: string[];
    weekday?: ActivityWeekday | null;
  },
): GuildActivityReport {
  const windowDays = Math.min(30, Math.max(1, options.windowDays));
  const weekday = isActivityWeekday(options.weekday) ? options.weekday : null;
  const guilds = options.guilds.filter((g) => g.trim());
  const startDay = spCalendarDaysAgo(windowDays);

  const rows = db
    .prepare(
      `SELECT guild_name, day, period, player_seconds, online_sum, sample_count
       FROM guild_activity_buckets
       WHERE day >= ?`,
    )
    .all(startDay) as BucketRow[];

  const byGuild: Record<string, Record<ActivityPeriod, GuildPeriodStats>> = {};
  for (const g of guilds) {
    byGuild[g] = emptyPeriodStats();
  }

  const periodTotals = new Map<ActivityPeriod, number>();
  for (const p of ACTIVITY_PERIODS) periodTotals.set(p, 0);

  const agg = new Map<
    string,
    {
      playerSeconds: number;
      onlineSum: number;
      samples: number;
    }
  >();

  for (const row of rows) {
    if (!ACTIVITY_PERIODS.includes(row.period)) continue;
    if (weekday != null && weekdayFromSpDay(row.day) !== weekday) continue;
    const guildKey = guilds.find(
      (g) => g.toLowerCase() === row.guild_name.toLowerCase(),
    );
    if (!guildKey) continue;

    const key = `${guildKey}\0${row.period}`;
    const cur = agg.get(key) ?? {
      playerSeconds: 0,
      onlineSum: 0,
      samples: 0,
    };
    cur.playerSeconds += row.player_seconds;
    cur.onlineSum += row.online_sum;
    cur.samples += row.sample_count;
    agg.set(key, cur);

    periodTotals.set(
      row.period,
      (periodTotals.get(row.period) ?? 0) + row.player_seconds,
    );
  }

  for (const g of guilds) {
    for (const period of ACTIVITY_PERIODS) {
      const key = `${g}\0${period}`;
      const cur = agg.get(key);
      if (!cur) continue;
      const total = periodTotals.get(period) ?? 0;
      byGuild[g][period] = {
        playerSeconds: cur.playerSeconds,
        avgOnline:
          cur.samples > 0 ? cur.onlineSum / cur.samples : 0,
        samples: cur.samples,
        sharePct:
          total > 0 ? (cur.playerSeconds / total) * 100 : 0,
        isLeader: false,
      };
    }
  }

  const leadersByPeriod = {
    dawn: null as string | null,
    morning: null as string | null,
    afternoon: null as string | null,
    night: null as string | null,
  };

  for (const period of ACTIVITY_PERIODS) {
    let bestGuild: string | null = null;
    let bestScore = -1;
    for (const g of guilds) {
      const score = byGuild[g][period].playerSeconds;
      if (score > bestScore) {
        bestScore = score;
        bestGuild = g;
      }
    }
    if (bestGuild != null && bestScore > 0) {
      leadersByPeriod[period] = bestGuild;
      byGuild[bestGuild][period].isLeader = true;
    }
  }

  return {
    timezone: ACTIVITY_TIMEZONE,
    windowDays,
    weekday,
    periodLabels: ACTIVITY_PERIOD_LABELS_PT,
    periods: [...ACTIVITY_PERIODS],
    guilds,
    leadersByPeriod,
    byGuild,
  };
}