import * as cheerio from "cheerio";
import type {
  DeathRow,
  GuildMemberRow,
  OnlinePlayerRow,
  PowerGamerRow,
} from "./types.js";

const BASE = "https://aldeiaonline.com";

export function parseCharacterDisplayName(raw: string): {
  name: string;
  title: string | null;
} {
  const trimmed = raw.replace(/\s+/g, " ").trim();
  const paren = trimmed.indexOf("(");
  if (paren === -1) {
    return { name: trimmed, title: null };
  }
  const name = trimmed.slice(0, paren).trim();
  const title = trimmed
    .slice(paren + 1)
    .replace(/\)\s*$/, "")
    .trim();
  return {
    name: name || trimmed,
    title: title || null,
  };
}

export function parseGuildWorld(html: string): string | null {
  const $ = cheerio.load(html);
  const text = $("body").text();
  const m = text.match(/World:\s*([A-Za-z0-9]+)/);
  return m ? m[1].trim() : null;
}

function cellText($: cheerio.CheerioAPI, el: unknown): string {
  return $(el as never).text().replace(/\s+/g, " ").trim();
}

function parseLevel(text: string): number | null {
  const n = parseInt(text.replace(/\D/g, ""), 10);
  return Number.isFinite(n) ? n : null;
}

function parseGainedXp(text: string): number | null {
  const digits = text.replace(/[^\d]/g, "");
  if (!digits) return null;
  const n = parseInt(digits, 10);
  return Number.isFinite(n) ? n : null;
}

export function parseGuildMembersFromHtml(html: string): GuildMemberRow[] {
  const $ = cheerio.load(html);
  const members: GuildMemberRow[] = [];
  let inInvited = false;

  $("table tr").each((_, row) => {
    const cells = $(row).find("td");
    if (cells.length < 4) return;

    const rank = cellText($, cells.get(0)!);
    const nameCell = cells.get(1)!;
    const rawName = cellText($, nameCell);
    const levelText = cellText($, cells.get(2)!);
    const vocation = cellText($, cells.get(3)!);

    if (/invited characters/i.test(rank)) {
      inInvited = true;
      return;
    }
    if (inInvited) return;

    if (/name and title/i.test(rawName) || /rank/i.test(rank)) return;

    const level = parseLevel(levelText);
    if (level === null || !rank || !vocation) return;

    const { name, title } = parseCharacterDisplayName(rawName);
    if (!name) return;

    members.push({ rank, name, title, level, vocation });
  });

  return members;
}

const WORLD_NAMES = /^(Trimera|Inferna|[A-Za-z][A-Za-z0-9]+)$/;

export function parseWhoIsOnlineFromHtml(html: string): OnlinePlayerRow[] {
  const $ = cheerio.load(html);
  const players: OnlinePlayerRow[] = [];
  const seen = new Set<string>();

  $("table tr").each((_, row) => {
    const cells = $(row).find("td");
    if (cells.length < 4) return;

    const world = cellText($, cells.get(1)!);
    if (!WORLD_NAMES.test(world)) return;

    const name =
      $(cells.get(0)!).find("a").first().text().trim() ||
      cellText($, cells.get(0)!);
    const level = parseLevel(cellText($, cells.get(2)!));
    const vocation = cellText($, cells.get(3)!);

    if (!name || level === null) return;
    if (/^(name|world|server status)$/i.test(name)) return;
    if (/powergamers|streamers/i.test(name)) return;

    const { name: cleanName } = parseCharacterDisplayName(name);
    const key = cleanName.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);

    players.push({ name: cleanName, world, level, vocation });
  });

  return players;
}

export function guildPageUrl(guildName: string): string {
  const url = new URL(`${BASE}/guilds.php`);
  url.searchParams.set("name", guildName);
  url.searchParams.set("world", "all");
  return url.toString();
}

export const WHO_IS_ONLINE_URL = `${BASE}/sub.php?page=whoisonline`;
export const POWERGAMERS_URL = `${BASE}/powergamers.php`;
export const DEATHS_URL = `${BASE}/deaths.php`;
export const POWERGAMERS_MIN_GAIN = 2000;

function profileUrl(name: string): string {
  return `${BASE}/characterprofile.php?name=${encodeURIComponent(name)}`;
}

function parseDeathListTime(raw: string): string | null {
  const withComma = raw.trim().replace(/^(\d{1,2}\s+\w+\s+\d{4}),\s*/i, "$1 ");
  const ms = Date.parse(withComma);
  if (!Number.isFinite(ms)) return null;
  return new Date(ms).toISOString();
}

export function parseDeathsFromHtml(html: string): DeathRow[] {
  const $ = cheerio.load(html);
  const deaths: DeathRow[] = [];
  let inDeathsTable = false;

  $("table tr").each((_, row) => {
    const headers = $(row).find("th");
    if (headers.length > 0) {
      const joined = headers
        .map((_, el) => cellText($, el))
        .get()
        .join("|");
      if (/victim/i.test(joined) && /killer/i.test(joined)) {
        inDeathsTable = true;
      }
      return;
    }
    if (!inDeathsTable) return;

    const cells = $(row).find("td");
    if (cells.length < 4) return;

    const victimCell = cells.get(0)!;
    const timeText = cellText($, cells.get(1)!);
    const killerCell = cells.get(2)!;
    const world = cellText($, cells.get(3)!);
    if (!WORLD_NAMES.test(world)) return;

    const victimLink = $(victimCell)
      .find('a[href*="characterprofile"]')
      .first();
    const victimRaw = cellText($, victimCell);
    const victimName =
      victimLink.text().trim() ||
      parseCharacterDisplayName(victimRaw).name;
    const levelM = victimRaw.match(/level\s*(\d+)/i);
    const victimLevel = levelM ? parseInt(levelM[1], 10) : null;

    const killerLink = $(killerCell)
      .find('a[href*="characterprofile"]')
      .first();
    const killerIsPlayer = killerLink.length > 0;
    let killerName = "";
    if (killerIsPlayer) {
      killerName = killerLink.text().trim();
    } else {
      const kt = cellText($, killerCell);
      const m = kt.match(/^by\s+(.+)$/i);
      killerName = m ? m[1].trim() : kt;
    }

    const killedAt = parseDeathListTime(timeText);
    if (!victimName || !killerName || !killedAt) return;

    deaths.push({
      victimName,
      victimLevel,
      killedAt,
      killerName,
      killerIsPlayer,
      world,
      victimProfileUrl: profileUrl(victimName),
      killerProfileUrl: killerIsPlayer ? profileUrl(killerName) : null,
    });
  });

  return deaths;
}

export function deathsPageUrl(page: number): string {
  const url = new URL(DEATHS_URL);
  if (page > 1) url.searchParams.set("page", String(page));
  return url.toString();
}

export function powergamersPageUrl(page: number): string {
  const url = new URL(POWERGAMERS_URL);
  if (page > 1) url.searchParams.set("page", String(page));
  return url.toString();
}

/** Acumula páginas na ordem até encontrar gainedToday abaixo de minGain. */
export function collectPowergamersUntilMinGain(
  pages: PowerGamerRow[][],
  minGain = POWERGAMERS_MIN_GAIN,
): PowerGamerRow[] {
  const all: PowerGamerRow[] = [];
  const seen = new Set<string>();

  for (const rows of pages) {
    for (const row of rows) {
      if (row.gainedToday < minGain) return all;
      const key = row.name.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      all.push(row);
    }
  }
  return all;
}

export function parsePowergamersFromHtml(html: string): PowerGamerRow[] {
  const $ = cheerio.load(html);
  const rows: PowerGamerRow[] = [];
  const seen = new Set<string>();
  let inTable = false;

  $("table tr").each((_, row) => {
    const headerCells = $(row).find("th");
    if (headerCells.length > 0) {
      const joined = headerCells
        .map((_, el) => cellText($, el))
        .get()
        .join("|");
      if (/gained today/i.test(joined)) inTable = true;
      return;
    }

    const cells = $(row).find("td");
    if (cells.length === 0) return;

    const joined = cells
      .map((_, el) => cellText($, el))
      .get()
      .join("|");
    if (/gained today/i.test(joined)) {
      inTable = true;
      return;
    }
    if (!inTable || cells.length < 6) return;

    let nameIdx = 2;
    let worldIdx = 3;
    let vocationIdx = 4;
    let levelIdx = 5;
    let gainedIdx = 6;
    if (cells.length === 6) {
      nameIdx = 1;
      worldIdx = 2;
      vocationIdx = 3;
      levelIdx = 4;
      gainedIdx = 5;
    }

    const name =
      $(cells.get(nameIdx)!).find("a").first().text().trim() ||
      cellText($, cells.get(nameIdx)!);
    const world = cellText($, cells.get(worldIdx)!);
    const vocation = cellText($, cells.get(vocationIdx)!);
    const level = parseLevel(cellText($, cells.get(levelIdx)!));
    const gainedToday = parseGainedXp(cellText($, cells.get(gainedIdx)!));

    if (!name || !WORLD_NAMES.test(world) || level === null || gainedToday === null) {
      return;
    }
    if (/^(rank|name)$/i.test(name)) return;

    const { name: cleanName } = parseCharacterDisplayName(name);
    const key = cleanName.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);

    rows.push({
      name: cleanName,
      world,
      level,
      vocation,
      gainedToday,
    });
  });

  return rows;
}