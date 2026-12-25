import * as cheerio from "cheerio";

const BASE = "https://aldeiaonline.com";
const MAGIC_LEVEL_HIGHSCORE_TYPE = 8;
const WORLD_NAMES = /^(Trimera|Inferna|[A-Za-z][A-Za-z0-9]+)$/;

export interface MagicLevelHighscoreRow {
  rank: number;
  name: string;
  world: string;
  vocation: string;
  magicLevel: number;
}

function cellText($: cheerio.CheerioAPI, el: unknown): string {
  return $(el as never).text().replace(/\s+/g, " ").trim();
}

function parseRank(text: string): number | null {
  const n = parseInt(text.replace(/\D/g, ""), 10);
  return Number.isFinite(n) ? n : null;
}

function parseMagicLevel(text: string): number | null {
  const n = parseInt(text.replace(/\D/g, ""), 10);
  return Number.isFinite(n) ? n : null;
}

export function magicLevelHighscoresPageUrl(
  page: number,
  vocation = "all",
): string {
  const url = new URL(`${BASE}/highscores.php`);
  url.searchParams.set("world", "all");
  url.searchParams.set("type", String(MAGIC_LEVEL_HIGHSCORE_TYPE));
  url.searchParams.set("vocation", vocation.trim() || "all");
  url.searchParams.set("perpage", "100");
  if (page > 1) url.searchParams.set("page", String(page));
  return url.toString();
}

/** Na página type=8, a coluna “Level” é o Magic Level. */
export function parseMagicLevelHighscoresFromHtml(
  html: string,
): MagicLevelHighscoreRow[] {
  const $ = cheerio.load(html);
  const rows: MagicLevelHighscoreRow[] = [];
  const seen = new Set<string>();
  let inTable = false;

  $("table tr").each((_, row) => {
    const headers = $(row).find("th");
    if (headers.length > 0) {
      const joined = headers
        .map((_, el) => cellText($, el))
        .get()
        .join("|");
      if (/name/i.test(joined) && /vocation/i.test(joined)) {
        inTable = true;
      }
      return;
    }
    if (!inTable) return;

    const cells = $(row).find("td");
    if (cells.length < 6) return;

    const rank = parseRank(cellText($, cells.get(0)!));
    const nameCell = cells.get(2)!;
    const name =
      $(nameCell).find("a").first().text().trim() || cellText($, nameCell);
    const world = cellText($, cells.get(3)!);
    const vocation = cellText($, cells.get(4)!);
    const magicLevel = parseMagicLevel(cellText($, cells.get(5)!));

    if (rank === null || !name || !WORLD_NAMES.test(world) || !vocation) {
      return;
    }
    if (magicLevel === null) return;
    if (/^(rank|name)$/i.test(name)) return;

    const key = name.trim().toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);

    rows.push({
      rank,
      name: name.trim(),
      world,
      vocation,
      magicLevel,
    });
  });

  return rows;
}