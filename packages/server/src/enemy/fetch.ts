import { fetchAldeiaPage } from "../http/aldeiaFetch.js";
import { parseTotalPages } from "../bazaar/parse.js";
import {
  guildPageUrl,
  parseGuildMembersFromHtml,
  parseGuildWorld,
  parseWhoIsOnlineFromHtml,
  parsePowergamersFromHtml,
  parseDeathsFromHtml,
  deathsPageUrl,
  powergamersPageUrl,
  WHO_IS_ONLINE_URL,
  DEATHS_URL,
  POWERGAMERS_MIN_GAIN,
} from "./parse.js";
import {
  magicLevelHighscoresPageUrl,
  parseMagicLevelHighscoresFromHtml,
  type MagicLevelHighscoreRow,
} from "./parseHighscores.js";
import type {
  DeathRow,
  GuildMemberRow,
  OnlinePlayerRow,
  PowerGamerRow,
} from "./types.js";

export interface EnemyFetchResult {
  world: string;
  members: GuildMemberRow[];
  onlinePlayers: OnlinePlayerRow[];
  powergamers: PowerGamerRow[];
  deaths: DeathRow[];
}

export interface EnemySharedPollData {
  onlinePlayers: OnlinePlayerRow[];
  powergamers: PowerGamerRow[];
  deaths: DeathRow[];
}

export async function fetchAllPowergamers(): Promise<PowerGamerRow[]> {
  const all: PowerGamerRow[] = [];
  const seen = new Set<string>();
  let page = 1;
  let maxPages = 1;

  while (page <= maxPages) {
    const html = await fetchAldeiaPage(powergamersPageUrl(page));
    maxPages = Math.max(maxPages, parseTotalPages(html));
    const rows = parsePowergamersFromHtml(html);
    if (rows.length === 0) break;

    let stop = false;
    for (const row of rows) {
      if (row.gainedToday < POWERGAMERS_MIN_GAIN) {
        stop = true;
        break;
      }
      const key = row.name.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      all.push(row);
    }
    if (stop) break;
    page++;
  }

  return all;
}

export async function fetchWhoIsOnlinePlayers(): Promise<OnlinePlayerRow[]> {
  const whoHtml = await fetchAldeiaPage(WHO_IS_ONLINE_URL);
  return parseWhoIsOnlineFromHtml(whoHtml);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function fetchDeathsPage(page: number): Promise<DeathRow[]> {
  const html = await fetchAldeiaPage(deathsPageUrl(page));
  return parseDeathsFromHtml(html);
}

/** Pagina deaths.php até linhas anteriores a cutoffIso (ou acabar paginação). */
export async function fetchDeathsSince(
  cutoffIso: string,
  options?: { delayMs?: number },
): Promise<DeathRow[]> {
  const delayMs = options?.delayMs ?? 400;
  const cutoffMs = Date.parse(cutoffIso);
  if (!Number.isFinite(cutoffMs)) {
    throw new Error("cutoffIso inválido");
  }

  const all: DeathRow[] = [];
  const seen = new Set<string>();
  let page = 1;
  let maxPages = 1;

  while (page <= maxPages) {
    const html = await fetchAldeiaPage(deathsPageUrl(page));
    maxPages = Math.max(maxPages, parseTotalPages(html));
    const rows = parseDeathsFromHtml(html);
    if (rows.length === 0) break;

    let oldestOnPage = Number.POSITIVE_INFINITY;
    for (const row of rows) {
      const t = Date.parse(row.killedAt);
      if (Number.isFinite(t) && t < oldestOnPage) oldestOnPage = t;

      if (!Number.isFinite(t) || t < cutoffMs) continue;
      const key = `${row.killerName}\0${row.victimName}\0${row.killedAt}`;
      if (seen.has(key)) continue;
      seen.add(key);
      all.push(row);
    }

    if (oldestOnPage < cutoffMs) break;

    if (page < maxPages && delayMs > 0) {
      await sleep(delayMs);
    }
    page++;
  }

  return all;
}

export async function fetchEnemySharedPollData(): Promise<EnemySharedPollData> {
  const [whoHtml, deathsHtml, powergamers] = await Promise.all([
    fetchAldeiaPage(WHO_IS_ONLINE_URL),
    fetchAldeiaPage(DEATHS_URL),
    fetchAllPowergamers(),
  ]);

  return {
    onlinePlayers: parseWhoIsOnlineFromHtml(whoHtml),
    deaths: parseDeathsFromHtml(deathsHtml),
    powergamers,
  };
}

export async function fetchGuildRoster(
  guildName: string,
): Promise<{ world: string; members: GuildMemberRow[] }> {
  const guildHtml = await fetchAldeiaPage(guildPageUrl(guildName));

  const world = parseGuildWorld(guildHtml);
  if (!world) {
    throw new Error(
      `Não foi possível ler o world da página da guild (${guildName})`,
    );
  }

  const members = parseGuildMembersFromHtml(guildHtml);
  if (members.length === 0) {
    throw new Error(
      `Nenhum membro encontrado na página da guild (${guildName})`,
    );
  }

  return { world, members };
}

const MAGIC_HIGHSCORE_MAX_PAGES = 50;

export async function fetchMagicLevelHighscores(): Promise<
  MagicLevelHighscoreRow[]
> {
  const all: MagicLevelHighscoreRow[] = [];
  const seen = new Set<string>();
  let page = 1;

  while (page <= MAGIC_HIGHSCORE_MAX_PAGES) {
    const html = await fetchAldeiaPage(magicLevelHighscoresPageUrl(page));
    const rows = parseMagicLevelHighscoresFromHtml(html);
    if (rows.length === 0) break;

    for (const row of rows) {
      const key = row.name.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      all.push(row);
    }
    page++;
  }

  return all;
}

/** Pagina o highscore de ML até achar todos os nomes ou acabar páginas/linhas. */
export async function fetchMagicLevelHighscoresForNames(
  targetNames: Iterable<string>,
  options?: { vocation?: string },
): Promise<MagicLevelHighscoreRow[]> {
  const targets = new Set<string>();
  for (const raw of targetNames) {
    const n = raw.trim();
    if (n) targets.add(n.toLowerCase());
  }
  if (targets.size === 0) return [];

  const vocation = options?.vocation?.trim() || "all";
  const found = new Map<string, MagicLevelHighscoreRow>();
  let page = 1;

  while (page <= MAGIC_HIGHSCORE_MAX_PAGES && found.size < targets.size) {
    const html = await fetchAldeiaPage(
      magicLevelHighscoresPageUrl(page, vocation),
    );
    const rows = parseMagicLevelHighscoresFromHtml(html);
    if (rows.length === 0) break;

    for (const row of rows) {
      const key = row.name.trim().toLowerCase();
      if (!targets.has(key) || found.has(key)) continue;
      found.set(key, row);
    }
    page++;
  }

  return [...found.values()];
}

/** @deprecated Prefer fetchEnemySharedPollData + fetchGuildRoster */
export async function fetchEnemySnapshot(
  guildName: string,
): Promise<EnemyFetchResult> {
  const [shared, guild] = await Promise.all([
    fetchEnemySharedPollData(),
    fetchGuildRoster(guildName),
  ]);

  return {
    world: guild.world,
    members: guild.members,
    onlinePlayers: shared.onlinePlayers,
    powergamers: shared.powergamers,
    deaths: shared.deaths,
  };
}