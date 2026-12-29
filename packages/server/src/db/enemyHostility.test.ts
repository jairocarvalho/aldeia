import Database from "better-sqlite3";
import {
  ENEMY_HOSTILITY_SINCE_ISO,
  hostilityCutoffIso,
  processHostilityFromDeaths,
  runEnemyHostilityMigrations,
  countHostilityByGuild,
  listHostilityByGuild,
  pruneHostilityBeforeEpoch,
} from "./enemyHostility.js";
import type { DeathRow } from "../enemy/types.js";

function assert(cond: boolean, msg: string): void {
  if (!cond) throw new Error(msg);
}

const db = new Database(":memory:");
runEnemyHostilityMigrations(db);

const cutoffMs = Date.parse(ENEMY_HOSTILITY_SINCE_ISO);
const recentIso = new Date(cutoffMs + 2 * 24 * 60 * 60 * 1000).toISOString();
const beforeEpochIso = new Date(cutoffMs - 2 * 24 * 60 * 60 * 1000).toISOString();

const deaths: DeathRow[] = [
  {
    victimName: "Victim",
    victimLevel: 40,
    killedAt: recentIso,
    killerName: "Killer One",
    killerIsPlayer: true,
    world: "Trimera",
    victimProfileUrl: "https://aldeiaonline.com/characterprofile.php?name=Victim",
    killerProfileUrl: "https://aldeiaonline.com/characterprofile.php?name=Killer+One",
  },
  {
    victimName: "Rat Food",
    victimLevel: 5,
    killedAt: recentIso,
    killerName: "Rat",
    killerIsPlayer: false,
    world: "Trimera",
    victimProfileUrl: "https://aldeiaonline.com/characterprofile.php?name=Rat+Food",
    killerProfileUrl: null,
  },
  {
    victimName: "Other",
    victimLevel: 10,
    killedAt: recentIso,
    killerName: "Not In Roster",
    killerIsPlayer: true,
    world: "Trimera",
    victimProfileUrl: "https://aldeiaonline.com/characterprofile.php?name=Other",
    killerProfileUrl: "https://aldeiaonline.com/characterprofile.php?name=Not+In+Roster",
  },
  {
    victimName: "Too Old",
    victimLevel: 10,
    killedAt: beforeEpochIso,
    killerName: "Killer One",
    killerIsPlayer: true,
    world: "Trimera",
    victimProfileUrl: "https://aldeiaonline.com/characterprofile.php?name=Too+Old",
    killerProfileUrl: "https://aldeiaonline.com/characterprofile.php?name=Killer+One",
  },
];

const inserted = processHostilityFromDeaths(
  db,
  deaths,
  "Test Guild",
  ["Killer One"],
  "Trimera",
);
assert(inserted === 1, "só 1 kill PvP roster/world após marco");

const dup = processHostilityFromDeaths(
  db,
  deaths,
  "Test Guild",
  ["Killer One"],
  "Trimera",
);
assert(dup === 0, "dedup UNIQUE");

const since = hostilityCutoffIso();
assert(countHostilityByGuild(db, "Test Guild", since) === 1, "count");
assert(listHostilityByGuild(db, "Test Guild", since).length === 1, "list");

db.prepare(
  `INSERT INTO enemy_hostility_kills (
    guild_name, killer_name, victim_name, victim_level, world,
    killed_at, killer_profile_url, victim_profile_url, detected_at
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
).run(
  "Test Guild",
  "Old Killer",
  "Old Victim",
  1,
  "Trimera",
  beforeEpochIso,
  "https://x/k",
  "https://x/v",
  new Date().toISOString(),
);

const pruned = pruneHostilityBeforeEpoch(db);
assert(pruned === 1, "prune remove anterior a 1 dez");
assert(countHostilityByGuild(db, "Test Guild", since) === 1, "recente permanece");

console.log("enemyHostility.test.ts OK");