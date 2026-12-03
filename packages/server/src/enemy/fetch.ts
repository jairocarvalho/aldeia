import { fetchAldeiaPage } from "../http/aldeiaFetch.js";
import {
  guildPageUrl,
  parseGuildMembersFromHtml,
  parseGuildWorld,
  parseWhoIsOnlineFromHtml,
  WHO_IS_ONLINE_URL,
} from "./parse.js";
import type { GuildMemberRow, OnlinePlayerRow } from "./types.js";

export interface EnemyFetchResult {
  world: string;
  members: GuildMemberRow[];
  onlinePlayers: OnlinePlayerRow[];
}

export async function fetchEnemySnapshot(
  guildName: string,
): Promise<EnemyFetchResult> {
  const [guildHtml, whoHtml] = await Promise.all([
    fetchAldeiaPage(guildPageUrl(guildName)),
    fetchAldeiaPage(WHO_IS_ONLINE_URL),
  ]);

  const world = parseGuildWorld(guildHtml);
  if (!world) {
    throw new Error("Não foi possível ler o world da página da guild");
  }

  const members = parseGuildMembersFromHtml(guildHtml);
  if (members.length === 0) {
    throw new Error("Nenhum membro encontrado na página da guild");
  }

  const onlinePlayers = parseWhoIsOnlineFromHtml(whoHtml);

  return { world, members, onlinePlayers };
}