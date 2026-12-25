import Database from "better-sqlite3";
import { parseMagicLevelHighscoresFromHtml, magicLevelHighscoresPageUrl } from "../packages/server/src/enemy/parseHighscores.ts";

const db = new Database("data/aldeia-trader.db");
const withMlCount = db
  .prepare("SELECT COUNT(*) AS c FROM enemy_members WHERE magic_level IS NOT NULL")
  .get().c;
const sample = db
  .prepare(
    "SELECT guild_name, name, level, magic_level FROM enemy_members WHERE vocation LIKE '%Sorcerer%' OR vocation LIKE '%Druid%' LIMIT 8",
  )
  .all();
console.log("withMlCount", withMlCount);
console.log("mage sample", sample);

const url = magicLevelHighscoresPageUrl(1);
const res = await fetch(url, {
  headers: { "User-Agent": "aldeia-trader-debug" },
});
const html = await res.text();
console.log("html len", html.length);
const rows = parseMagicLevelHighscoresFromHtml(html);
console.log("parsed", rows.length);
console.log("first", rows[0]);
console.log("prat", rows.find((r) => r.name === "Prat"));
console.log("harryzin", rows.find((r) => r.name === "Harryzin"));

const trMatch = html.match(/<tr>[\s\S]*?Harryzin[\s\S]*?<\/tr>/i);
if (trMatch) {
  const tds = (trMatch[0].match(/<td/gi) || []).length;
  console.log("harry row td count", tds);
}