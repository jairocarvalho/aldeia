import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  parseCharacterDisplayName,
  parseGuildMembersFromHtml,
  parseGuildWorld,
  parseWhoIsOnlineFromHtml,
  parsePowergamersFromHtml,
  parseDeathsFromHtml,
  collectPowergamersUntilMinGain,
} from "./parse.js";

const fixtureRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../../../fixtures",
);

function assert(cond: boolean, msg: string): void {
  if (!cond) throw new Error(msg);
}

const { name, title } = parseCharacterDisplayName("Dog Magoado (LuizLulaInacio )");
assert(name === "Dog Magoado", "name before paren");
assert(title === "LuizLulaInacio", "title in paren");

const guildHtml = fs.readFileSync(
  path.join(fixtureRoot, "enemy-guild-sample.html"),
  "utf8",
);
assert(parseGuildWorld(guildHtml) === "Trimera", "guild world");
const members = parseGuildMembersFromHtml(guildHtml);
assert(members.length === 2, "guild members count");
assert(members[0].name === "Dog Magoado", "leader name");
assert(members[0].level === 31, "leader level");

const whoHtml = fs.readFileSync(
  path.join(fixtureRoot, "enemy-whoisonline-sample.html"),
  "utf8",
);
const online = parseWhoIsOnlineFromHtml(whoHtml);
assert(online.length === 2, "online count");
assert(online.some((p) => p.name === "Emed"), "emed online");

const pgHtml = fs.readFileSync(
  path.join(fixtureRoot, "enemy-powergamers-sample.html"),
  "utf8",
);
const powergamers = parsePowergamersFromHtml(pgHtml);
assert(powergamers.length === 2, "powergamers count");
const pgThHeader = parsePowergamersFromHtml(`<table>
<tr><th>Rank</th><th></th><th>Name</th><th>World</th><th>Vocation</th><th>Level</th><th>Gained Today</th></tr>
<tr><td>1</td><td></td><td><a href="x">Live Row</a></td><td>Trimera</td><td>Knight</td><td>10</td><td>5,000</td></tr>
</table>`);
assert(pgThHeader.length === 1 && pgThHeader[0].name === "Live Row", "th header row");
const harry = powergamers.find((p) => p.name === "Harryzin");
assert(harry?.gainedToday === 131_781, "harry gained today");
assert(harry?.world === "Trimera", "harry world");

const merged = collectPowergamersUntilMinGain([
  [
    {
      name: "A",
      world: "Trimera",
      level: 50,
      vocation: "Knight",
      gainedToday: 5000,
    },
    {
      name: "B",
      world: "Trimera",
      level: 40,
      vocation: "Knight",
      gainedToday: 1500,
    },
  ],
  [
    {
      name: "C",
      world: "Trimera",
      level: 30,
      vocation: "Knight",
      gainedToday: 9000,
    },
  ],
]);
assert(merged.length === 1 && merged[0].name === "A", "stop at min gain");

const deathsHtml = fs.readFileSync(
  path.join(fixtureRoot, "deaths-sample.html"),
  "utf8",
);
const deaths = parseDeathsFromHtml(deathsHtml);
assert(deaths.length === 2, "deaths row count");
const pvp = deaths.find((d) => d.killerName === "Enemy Killer");
assert(pvp?.killerIsPlayer === true, "pvp kill flagged");
assert(pvp?.victimLevel === 42, "victim level");
const pve = deaths.find((d) => d.killerName === "Rat");
assert(pve?.killerIsPlayer === false, "pve not player");

console.log("enemy.parse.test ok");