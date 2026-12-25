import Database from "better-sqlite3";
import {
  dayPeriodInSaoPaulo,
  getGuildActivityReport,
  recordGuildActivitySamples,
  runGuildActivityMigrations,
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

console.log("guildActivity.test.ts: ok");