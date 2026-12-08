import Database from "better-sqlite3";
import {
  applyServerHuntingPoll,
  getServerHuntingPayload,
  runServerHuntingMigrations,
} from "./serverHunting.js";

function assert(cond: boolean, msg: string): void {
  if (!cond) throw new Error(msg);
}

const db = new Database(":memory:");
runServerHuntingMigrations(db);

const poll1Online = [
  {
    name: "Alice",
    world: "Trimera",
    level: 100,
    vocation: "Elite Knight",
  },
  {
    name: "Bob",
    world: "Zuna",
    level: 80,
    vocation: "Master Sorcerer",
  },
];

applyServerHuntingPoll(db, poll1Online, []);

let payload = getServerHuntingPayload(db);
assert(payload.stats.unique === 2, "primeiro poll: 2 únicos");
assert(payload.stats.online === 2, "primeiro poll: 2 online");
const alice1 = payload.players.find((p) => p.name === "Alice");
assert(alice1?.online === true, "Alice online");

const poll2Online = [
  {
    name: "Alice",
    world: "Trimera",
    level: 100,
    vocation: "Elite Knight",
  },
  {
    name: "Carol",
    world: "Trimera",
    level: 50,
    vocation: "Royal Paladin",
  },
];

applyServerHuntingPoll(
  db,
  poll2Online,
  [
    {
      name: "Alice",
      world: "Trimera",
      level: 100,
      vocation: "Elite Knight",
      gainedToday: 5000,
    },
  ],
);

payload = getServerHuntingPayload(db);
assert(payload.stats.unique === 3, "segundo poll: 3 únicos");
assert(payload.stats.online === 2, "segundo poll: 2 online");
const bob = payload.players.find((p) => p.name === "Bob");
assert(bob?.online === false, "Bob marcado offline");

applyServerHuntingPoll(
  db,
  poll2Online,
  [
    {
      name: "Alice",
      world: "Trimera",
      level: 100,
      vocation: "Elite Knight",
      gainedToday: 8000,
    },
  ],
);

payload = getServerHuntingPayload(db);
const alice2 = payload.players.find((p) => p.name === "Alice");
assert(alice2?.hunting === true, "Alice caçando após XP subir");
assert(payload.stats.hunting === 1, "1 caçando");

console.log("serverHunting.test ok");