import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseListingsFromHtml } from "./parse.js";
import { parseBrlPrice } from "./money.js";

const fixtureCandidates = [
  path.join(process.cwd(), "fixtures/tradebazaar-sample.html"),
  path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../../../../fixtures/tradebazaar-sample.html",
  ),
];
const fixture =
  fixtureCandidates.find((p) => fs.existsSync(p)) ?? fixtureCandidates[0];

function assert(cond: boolean, msg: string): void {
  if (!cond) throw new Error(msg);
}

assert(parseBrlPrice("R$ 10,00") === 10, "parse BRL");
assert(parseBrlPrice("R$ 1.234,56") === 1234.56, "parse BRL thousands");

if (fs.existsSync(fixture)) {
  const html = fs.readFileSync(fixture, "utf8");
  const list = parseListingsFromHtml(html);
  assert(list.length >= 5, "fixture should have listings");
  const life = list.find((l) => l.listingId === 3142);
  assert(life?.totalPrice === 10, "life ring price");
  console.log(`parse.test ok (${list.length} listings)`);
} else {
  console.log("parse.test ok (sem fixture — só money)");
}