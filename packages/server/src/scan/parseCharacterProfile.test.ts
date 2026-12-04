import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseLastLoginFromProfileHtml } from "./parseCharacterProfile.js";

function assert(cond: boolean, msg: string): void {
  if (!cond) throw new Error(msg);
}

const fixtureRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../../../fixtures",
);
const html = fs.readFileSync(
  path.join(fixtureRoot, "character-profile-sample.html"),
  "utf8",
);
const iso = parseLastLoginFromProfileHtml(html);
assert(!!iso, "last login parsed");

console.log("parseCharacterProfile.test ok");