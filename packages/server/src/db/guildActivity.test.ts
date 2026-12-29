import Database from "better-sqlite3";
import {
  dayPeriodInSaoPaulo,
  getGuildActivityReport,
  recordGuildActivitySamples,
  runGuildActivityMigrations,
  weekdayFromSpDay,
} from "./guildActivity.js";

function assert(cond: boolean, msg: string): void {
  if (!cond) throw new Error(msg);
}

const db = new Database(":memory:");
runGuildActivityMigrations(db);

assert(
  dayPeriodInSaoPaulo(new Date("2026-06-15T08:30:00-03:00")).period ===
    "morning",
  "08:30 SP manhã",
);
assert(
  dayPeriodInSaoPaulo(new Date("2026-06-15T14:00:00-03:00")).period ===
    "afternoon",
  "14:00 SP tarde",
);
assert(
  dayPeriodInSaoPaulo(new Date("2026-06-15T22:00:00-03:00")).period === "night",
  "22:00 SP noite",
);
assert(
  dayPeriodInSaoPaulo(new Date("2026-06-15T03:00:00-03:00")).period === "dawn",
  "03:00 SP madrugada",
);
assert(weekdayFromSpDay("2026-06-15") === 1, "2026-06-15 é segunda-feira");
assert(weekdayFromSpDay("2026-06-16") === 2, "2026-06-16 é terça-feira");
assert(weekdayFromSpDay("2026-06-21") === 7, "2026-06-21 é domingo");

const countsA = new Map<string, number>([
  ["Guild A", 10],
  ["Guild B", 5],
]);
const sample0 = new Date();
const sample1 = new Date(sample0.getTime() + 80_000);
recordGuildActivitySamples(db, countsA, sample0);

const countsB = new Map<string, number>([
  ["Guild A", 8],
  ["Guild B", 12],
]);
recordGuildActivitySamples(db, countsB, sample1);

const { period: samplePeriod } = dayPeriodInSaoPaulo(sample1);

const report = getGuildActivityReport(db, {
  windowDays: 7,
  guilds: ["Guild A", "Guild B"],
});

assert(
  report.byGuild["Guild A"][samplePeriod].samples >= 1,
  "Guild A tem amostras no período atual",
);
assert(
  report.byGuild["Guild B"][samplePeriod].playerSeconds > 0,
  "Guild B acumulou player_seconds",
);
assert(
  report.leadersByPeriod[samplePeriod] != null,
  "há líder no período com dados",
);

const leader = report.leadersByPeriod[samplePeriod]!;
assert(
  report.byGuild[leader][samplePeriod].isLeader,
  "flag isLeader no líder",
);

function recentSpDayForWeekday(target: 1 | 2 | 3 | 4 | 5 | 6 | 7): string {
  for (let daysBack = 0; daysBack <= 7; daysBack++) {
    const day = dayPeriodInSaoPaulo(
      new Date(Date.now() - daysBack * 86_400_000),
    ).day;
    if (weekdayFromSpDay(day) === target) return day;
  }
  throw new Error(`nenhum dia recente para weekday ${target}`);
}

const monday = recentSpDayForWeekday(1);
const tuesday = recentSpDayForWeekday(2);

const weekdayDb = new Database(":memory:");
runGuildActivityMigrations(weekdayDb);
const insertBucket = weekdayDb.prepare(`
  INSERT INTO guild_activity_buckets (
    guild_name, day, period, player_seconds, online_sum, sample_count
  ) VALUES (?, ?, ?, ?, ?, ?)
`);
insertBucket.run("Guild A", monday, "morning", 1000, 10, 2);
insertBucket.run("Guild B", monday, "morning", 400, 4, 2);
insertBucket.run("Guild A", tuesday, "morning", 200, 2, 2);
insertBucket.run("Guild B", tuesday, "morning", 800, 8, 2);

const mondayReport = getGuildActivityReport(weekdayDb, {
  windowDays: 30,
  weekday: 1,
  guilds: ["Guild A", "Guild B"],
});
assert(mondayReport.weekday === 1, "relatório marca weekday segunda");
assert(
  mondayReport.byGuild["Guild A"].morning.playerSeconds === 1000,
  "segunda filtra só o dia de segunda",
);
assert(
  mondayReport.leadersByPeriod.morning === "Guild A",
  "líder da segunda é Guild A",
);

const tuesdayReport = getGuildActivityReport(weekdayDb, {
  windowDays: 30,
  weekday: 2,
  guilds: ["Guild A", "Guild B"],
});
assert(
  tuesdayReport.byGuild["Guild B"].morning.playerSeconds === 800,
  "terça filtra só o dia de terça",
);
assert(
  tuesdayReport.leadersByPeriod.morning === "Guild B",
  "líder da terça é Guild B",
);

const allDaysReport = getGuildActivityReport(weekdayDb, {
  windowDays: 30,
  guilds: ["Guild A", "Guild B"],
});
assert(allDaysReport.weekday == null, "sem filtro weekday fica nulo");
assert(
  allDaysReport.byGuild["Guild A"].morning.playerSeconds === 1200,
  "sem filtro soma segunda e terça",
);

console.log("guildActivity.test.ts: ok");