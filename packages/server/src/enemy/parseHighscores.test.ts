import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  magicLevelHighscoresPageUrl,
  parseMagicLevelHighscoresFromHtml,
} from "./parseHighscores.js";

function assert(cond: boolean, msg: string): void {
  if (!cond) throw new Error(msg);
}

const fixtureRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../../../fixtures",
);
const html = fs.readFileSync(
  path.join(fixtureRoot, "enemy-magic-highscores-sample.html"),
  "utf8",
);
const rows = parseMagicLevelHighscoresFromHtml(html);
assert(rows.length === 2, "two highscore rows");
const prat = rows.find((r) => r.name === "Prat");
assert(prat?.magicLevel === 49, "Prat ML 49 on highscore");
assert(
  prat != null && prat.vocation.includes("Sorcerer"),
  "Prat vocation",
);

assert(
  magicLevelHighscoresPageUrl(1, "paladin").includes("vocation=paladin"),
  "paladin highscore URL",
);

console.log("parseHighscores.test ok");