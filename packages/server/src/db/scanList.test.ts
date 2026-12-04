import Database from "better-sqlite3";
import { runScanMigrations, listAllAltScores } from "./scan.js";

function assert(cond: boolean, msg: string): void {
  if (!cond) throw new Error(msg);
}

const db = new Database(":memory:");
runScanMigrations(db);

db.prepare(
  `INSERT INTO alt_scores (subject_name, candidate_name, world, incident_count, total_weight, confidence_pct, login_match_count)
   VALUES (?, ?, ?, 1, 1, 50, 0)`,
).run("Hero", "AltOne", "Trimera");

db.prepare(
  `INSERT INTO alt_scores (subject_name, candidate_name, world, incident_count, total_weight, confidence_pct, login_match_count)
   VALUES (?, ?, ?, 1, 1, 60, 0)`,
).run("Hero", "AltTwo", "trimera");

const byWorld = listAllAltScores(db, {
  minConfidence: 0,
  world: "Trimera",
  applyRosterFilter: false,
});
assert(byWorld.length === 2, "world case-insensitive deve retornar 2 linhas");

const rosterOnly = listAllAltScores(db, {
  minConfidence: 0,
  world: "Trimera",
  rosterNames: ["Other"],
  applyRosterFilter: true,
});
assert(rosterOnly.length === 0, "roster filter opcional");

const noRoster = listAllAltScores(db, {
  minConfidence: 0,
  applyRosterFilter: false,
});
assert(noRoster.length === 2, "sem roster filter lista tudo");

console.log("scanList.test ok");