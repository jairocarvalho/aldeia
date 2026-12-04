import { fetchAldeiaPage } from "../http/aldeiaFetch.js";
import { parseTotalPages } from "../bazaar/parse.js";
import {
  guildPageUrl,
  parseGuildMembersFromHtml,
  parseGuildWorld,
  parseWhoIsOnlineFromHtml,
  parsePowergamersFromHtml,
  parseDeathsFromHtml,
  powergamersPageUrl,
  WHO_IS_ONLINE_URL,
  DEATHS_URL,
  POWERGAMERS_MIN_GAIN,
} from "./parse.js";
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

export async function fetchEnemySnapshot(
  guildName: string,
): Promise<EnemyFetchResult> {
  const guildHtml = await fetchAldeiaPage(guildPageUrl(guildName));
  const whoHtml = await fetchAldeiaPage(WHO_IS_ONLINE_URL);
  const deathsHtml = await fetchAldeiaPage(DEATHS_URL);
  const powergamers = await fetchAllPowergamers();

  const world = parseGuildWorld(guildHtml);
  if (!world) {
    throw new Error("Não foi possível ler o world da página da guild");
  }

  const members = parseGuildMembersFromHtml(guildHtml);
  if (members.length === 0) {
    throw new Error("Nenhum membro encontrado na página da guild");
  }

  const onlinePlayers = parseWhoIsOnlineFromHtml(whoHtml);
  const deaths = parseDeathsFromHtml(deathsHtml);

  return { world, members, onlinePlayers, powergamers, deaths };
}