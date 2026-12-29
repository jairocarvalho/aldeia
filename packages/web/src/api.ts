import {
  ApiUnauthorizedError,
  notifyUnauthorized,
} from "./authSession";

export { ApiUnauthorizedError };

export const BAZAAR_TYPES = [
  "all",
  "runes",
  "ammo",
  "bags",
  "weapons",
  "armors",
  "shields",
  "helmets_legs",
  "amulets",
  "rings",
  "boots",
  "gold",
  "others",
] as const;

export type BazaarType = (typeof BAZAAR_TYPES)[number];

export type UnitKind =
  | "per_total"
  | "per_item"
  | "per_1k"
  | "per_100_bolts"
  | "per_unit";

export interface Rule {
  id: number;
  name: string;
  enabled: boolean;
  bazaarType: BazaarType;
  matchPattern: string;
  useRegex: boolean;
  maxTotalPrice: number | null;
  maxUnitPrice: number | null;
  unit: UnitKind;
  createdAt: string;
  updatedAt: string;
}

export interface Match {
  ruleId: number;
  ruleName: string;
  listingId: number;
  name: string;
  seller: string;
  totalPrice: number;
  perUnitText: string | null;
  comparedPrice: number;
  limitPrice: number;
  limitLabel: string;
  endsIn: string;
  url: string;
  imageUrl: string | null;
}

export interface AppSettings {
  soundEnabled: boolean;
  desktopNotifyEnabled: boolean;
  pollIntervalSeconds: number;
  jitterSeconds: number;
  enemyGuildName: string;
  enemyGuildName2: string;
  enemyGuildName3: string;
  onlyEnemyList: boolean;
  scanEnabled: boolean;
  serverScanEnabled: boolean;
  scanMinConfidence: number;
  logHuntingEnabled: boolean;
  scanPollIntervalSeconds: number;
  scanJitterSeconds: number;
}

export interface ScanPollStatus {
  lastScanAt: string | null;
  nextScanAt: string | null;
  lastError: string | null;
  lastDurationMs: number | null;
  currentIntervalMs: number;
}

/** Preenche campos novos quando o servidor ainda não os envia. */
export function normalizeAppSettings(partial: Partial<AppSettings>): AppSettings {
  return {
    soundEnabled: partial.soundEnabled !== false,
    desktopNotifyEnabled: partial.desktopNotifyEnabled !== false,
    pollIntervalSeconds: partial.pollIntervalSeconds ?? 75,
    jitterSeconds: partial.jitterSeconds ?? 15,
    enemyGuildName: partial.enemyGuildName ?? "Exercito Vermelho",
    enemyGuildName2: partial.enemyGuildName2 ?? "El Bravos",
    enemyGuildName3: partial.enemyGuildName3 ?? "Nofear",
    onlyEnemyList: partial.onlyEnemyList !== false,
    scanEnabled: partial.scanEnabled !== false,
    serverScanEnabled: partial.serverScanEnabled !== false,
    scanMinConfidence: partial.scanMinConfidence ?? 0,
    logHuntingEnabled: partial.logHuntingEnabled === true,
    scanPollIntervalSeconds: partial.scanPollIntervalSeconds ?? 37,
    scanJitterSeconds: partial.scanJitterSeconds ?? 8,
  };
}

export interface AltScanCandidate {
  subjectName: string;
  candidateName: string;
  world: string;
  incidentCount: number;
  confidencePct: number;
  bestLoginDeltaMs: number | null;
  loginMatchCount: number;
  lastEventAt: string | null;
  profileUrl: string;
  subjectMonitored?: boolean;
}

export interface ScanFilterStats {
  storedAltScoresCount: number;
  afterConfidenceCount: number;
  afterWorldCount: number;
  afterRosterCount: number;
  visibleCount: number;
}

export interface ScanWatchlistEntry {
  name: string;
  note: string | null;
  createdAt: string;
  updatedAt: string;
}

export const TITLE_BAZAAR = "Aldeia Trade Bazaar";
export const TITLE_ENEMY_ONLY = "Nofear";

export interface ServerOnlinePlayer {
  name: string;
  vocation: string;
  world: string;
  level: number;
  previousLevel: number | null;
  online: boolean;
  hunting: boolean;
  gainedToday: number | null;
  huntingSince: string | null;
  leveledUpAt: string | null;
  diedAt: string | null;
  levelBeforeDeath: number | null;
  profileUrl: string;
  firstSeenAt: string;
  lastSeenAt: string;
  updatedAt: string;
}

export interface ServerHuntingStats {
  online: number;
  hunting: number;
  unique: number;
}

export interface EnemyMember {
  guildName: string;
  name: string;
  rank: string;
  title: string | null;
  vocation: string;
  world: string;
  level: number;
  previousLevel: number | null;
  online: boolean;
  hunting: boolean;
  gainedToday: number | null;
  leveledUpAt: string | null;
  diedAt: string | null;
  levelBeforeDeath: number | null;
  profileUrl: string;
  updatedAt: string;
  inRoster?: boolean;
  offRosterAt?: string | null;
  magicLevel?: number | null;
}

export interface ServerEnemyAlertLog {
  id: number;
  at: string;
  characterName: string;
  action: "entrou" | "upou" | "morreu" | "matou" | "cacando";
  detail: string | null;
  profileUrl: string | null;
  victimName: string | null;
  victimProfileUrl: string | null;
}

export const LEVEL_UP_BADGE_MS = 12 * 60 * 60 * 1000;
export const ENEMY_PZLOCK_MS = 15 * 60 * 1000;

export type ActivityPeriod = "dawn" | "morning" | "afternoon" | "night";

/** ISO weekday: 1 = segunda-feira … 7 = domingo. */
export type ActivityWeekday = 1 | 2 | 3 | 4 | 5 | 6 | 7;

export interface GuildPeriodActivityStats {
  playerSeconds: number;
  avgOnline: number;
  samples: number;
  sharePct: number;
  isLeader: boolean;
}

export interface GuildActivityReport {
  timezone: string;
  windowDays: number;
  weekday: ActivityWeekday | null;
  periodLabels: Record<ActivityPeriod, string>;
  periods: ActivityPeriod[];
  guilds: string[];
  leadersByPeriod: Record<ActivityPeriod, string | null>;
  byGuild: Record<string, Record<ActivityPeriod, GuildPeriodActivityStats>>;
}

export interface EnemyPzlockEntry {
  id: number;
  killerName: string;
  victimName: string;
  victimLevel: number | null;
  world: string;
  killedAt: string;
  pzlockUntil: string;
  killerProfileUrl: string;
  victimProfileUrl: string;
}

export interface HostilityKill {
  id: number;
  guildName: string;
  killerName: string;
  victimName: string;
  victimLevel: number | null;
  world: string;
  killedAt: string;
  killerProfileUrl: string;
  victimProfileUrl: string;
}

export interface EnemyHostilityGuildPayload {
  guildName: string;
  total: number;
  kills: HostilityKill[];
}

export interface EnemyHostilityPayload {
  guilds: EnemyHostilityGuildPayload[];
  sinceAt: string;
}

export interface PollStatus {
  lastPollAt: string | null;
  nextPollAt: string | null;
  lastError: string | null;
  lastDurationMs: number | null;
  currentIntervalMs: number;
  contentHash: string | null;
  lastMatchCount: number;
}

async function parseErrorMessage(res: Response): Promise<string> {
  const body = await res.text();
  if (!body) return res.statusText;
  try {
    const json = JSON.parse(body) as { error?: string };
    if (typeof json.error === "string") return json.error;
  } catch {
    /* texto bruto */
  }
  return body;
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { ...init, credentials: "include" });
  if (res.status === 401) {
    notifyUnauthorized();
    throw new ApiUnauthorizedError();
  }
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res));
  }
  if (res.status === 204) {
    return undefined as T;
  }
  return res.json() as Promise<T>;
}

export const api = {
  getSession: () => request<{ ok: boolean }>("/api/auth/session"),
  login: (password: string) =>
    request<{ ok: boolean }>("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password }),
    }),
  logout: () =>
    request<{ ok: boolean }>("/api/auth/logout", { method: "POST" }),
  getRules: () => request<{ rules: Rule[] }>("/api/rules"),
  createRule: (body: Omit<Rule, "id" | "createdAt" | "updatedAt">) =>
    request<{ rule: Rule }>("/api/rules", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  updateRule: (id: number, body: Omit<Rule, "id" | "createdAt" | "updatedAt">) =>
    request<{ rule: Rule }>(`/api/rules/${id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  deleteRule: (id: number) =>
    fetch(`/api/rules/${id}`, { method: "DELETE", credentials: "include" }).then(
      async (r) => {
        if (r.status === 401) {
          notifyUnauthorized();
          throw new ApiUnauthorizedError();
        }
        if (!r.ok) throw new Error("Falha ao excluir");
      },
    ),
  getSettings: () => request<{ settings: AppSettings }>("/api/settings"),
  patchSettings: (body: Partial<AppSettings>) =>
    request<{ settings: AppSettings }>("/api/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  getMatches: () => request<{ matches: Match[] }>("/api/matches"),
  getEnemies: () => request<{ enemies: EnemyMember[] }>("/api/enemies"),
  getServerHunting: () =>
    request<{ players: ServerOnlinePlayer[]; stats: ServerHuntingStats }>(
      "/api/server-hunting",
    ),
  getEnemyPzlocks: () =>
    request<{ pzlocks: EnemyPzlockEntry[] }>("/api/enemies/pzlock"),
  getEnemyHostility: () =>
    request<EnemyHostilityPayload>("/api/enemy/hostility"),
  getEnemyActivity: (options?: { days?: number; weekday?: ActivityWeekday | null }) => {
    const days = options?.days ?? 7;
    const params = new URLSearchParams({ days: String(days) });
    if (options?.weekday != null) params.set("weekday", String(options.weekday));
    return request<GuildActivityReport>(`/api/enemies/activity?${params}`);
  },
  getEnemyServerLogs: (limit = 200) =>
    request<{ logs: ServerEnemyAlertLog[] }>(
      `/api/enemies/logs?limit=${limit}`,
    ),
  getScanAll: (options?: { includeStored?: boolean }) => {
    const params = new URLSearchParams();
    if (options?.includeStored) params.set("includeStored", "1");
    const q = params.toString() ? `?${params.toString()}` : "";
    return request<{
      monitoredCount: number;
      enemyRosterCount: number;
      watchlistCount: number;
      watchlist: ScanWatchlistEntry[];
      canonicalWorld: string | null;
      scanMinConfidence: number;
      filterStats: ScanFilterStats;
      results: AltScanCandidate[];
      historicalResults?: AltScanCandidate[];
      persistence?: {
        altScoresCount: number;
        swapEventsCount: number;
        watchlistCount: number;
        worldSnapshots: { world: string; observedAt: string }[];
        dbPath?: string;
      };
    }>(`/api/scan${q}`);
  },
  getServerScanAll: (options?: {
    includeStored?: boolean;
    world?: string;
  }) => {
    const params = new URLSearchParams();
    if (options?.includeStored) params.set("includeStored", "1");
    if (options?.world?.trim()) params.set("world", options.world.trim());
    const q = params.toString() ? `?${params.toString()}` : "";
    return request<{
      monitoredCount: number;
      canonicalWorld: string | null;
      scanMinConfidence: number;
      filterStats: ScanFilterStats;
      results: AltScanCandidate[];
      historicalResults?: AltScanCandidate[];
      persistence?: {
        altScoresCount: number;
        swapEventsCount: number;
        subjectsCount: number;
        worldSnapshots: { world: string; observedAt: string }[];
        dbPath?: string;
      };
    }>(`/api/server-scan${q}`);
  },
  createScanWatchlist: (body: { name: string; note?: string | null }) =>
    request<{ entry: ScanWatchlistEntry }>("/api/scan/watchlist", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  updateScanWatchlist: (
    name: string,
    body: { newName?: string; note?: string | null },
  ) =>
    request<{ entry: ScanWatchlistEntry }>(
      `/api/scan/watchlist/${encodeURIComponent(name)}`,
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      },
    ),
  deleteScanWatchlist: (name: string) =>
    request<{ ok: boolean }>(
      `/api/scan/watchlist/${encodeURIComponent(name)}`,
      { method: "DELETE" },
    ),
  getStatus: () =>
    request<{
      status: PollStatus;
      settings: AppSettings;
      scanStatus: ScanPollStatus;
      serverScanStatus: ScanPollStatus;
    }>("/api/status"),
  getImageLibraryStats: () =>
    request<{ count: number; lastUpdated: string | null }>("/api/images/stats"),
  syncImageLibrary: () =>
    request<{
      ok: boolean;
      listings: number;
      upserts: number;
      libraryCount: number;
    }>("/api/images/sync", { method: "POST" }),
};