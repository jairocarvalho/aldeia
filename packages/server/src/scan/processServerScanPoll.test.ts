import Database from "better-sqlite3";
import { runServerScanMigrations } from "../db/serverScan.js";
import { processServerScanPoll } from "./processServerScanPoll.js";

function assert(cond: boolean, msg: string): void {
  if (!cond) throw new Error(msg);
}

const db = new Database(":memory:");
runServerScanMigrations(db);

const t = "2026-06-01T12:00:00.000Z";

processServerScanPoll(db, {
  onlinePlayers: [
    { name: "SubOne", world: "Trimera", level: 100, vocation: "Knight" },
    { name: "Other", world: "Trimera", level: 50, vocation: "Paladin" },
  ],
  observedAt: t,
  pollIntervalMs: 37_000,
  enqueueProfiles: false,
});

let subjects = db
  .prepare("SELECT name FROM server_scan_subjects")
  .all() as { name: string }[];
assert(subjects.length === 2, "novos online viram subjects");

processServerScanPoll(db, {
  onlinePlayers: [
    { name: "AltCand", world: "Trimera", level: 80, vocation: "Sorcerer" },
    { name: "Other", world: "Trimera", level: 50, vocation: "Paladin" },
  ],
  observedAt: "2026-06-01T12:00:40.000Z",
  pollIntervalMs: 37_000,
  enqueueProfiles: false,
});

const scores = db
  .prepare("SELECT * FROM server_alt_scores WHERE subject_name = 'SubOne'")
  .all();
assert(scores.length === 1, "swap gera correlação SubOne -> AltCand");
assert(
  (scores[0] as { candidate_name: string }).candidate_name === "AltCand",
  "candidato correto",
);

processServerScanPoll(db, {
  onlinePlayers: [
    { name: "ZunaOnly", world: "Zuna", level: 60, vocation: "Druid" },
  ],
  observedAt: "2026-06-01T12:01:00.000Z",
  pollIntervalMs: 37_000,
  enqueueProfiles: false,
});

const zunaSnap = db
  .prepare(
    "SELECT players_json FROM server_scan_world_snapshots WHERE world = 'Zuna'",
  )
  .get() as { players_json: string };
const zunaNames = JSON.parse(zunaSnap.players_json) as string[];
assert(zunaNames.includes("ZunaOnly"), "world Zuna isolado");

const trimeraScores = db
  .prepare(
    "SELECT COUNT(*) as c FROM server_alt_scores WHERE world = 'Trimera'",
  )
  .get() as { c: number };
const zunaScores = db
  .prepare("SELECT COUNT(*) as c FROM server_alt_scores WHERE world = 'Zuna'")
  .get() as { c: number };
assert(trimeraScores.c >= 1 && zunaScores.c === 0, "scores por world");

console.log("processServerScanPoll.test ok");