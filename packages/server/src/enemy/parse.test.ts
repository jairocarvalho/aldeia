import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  parseCharacterDisplayName,
  parseGuildMembersFromHtml,
  parseGuildWorld,
  parseWhoIsOnlineFromHtml,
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

console.log("enemy.parse.test ok");