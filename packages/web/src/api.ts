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
  onlyEnemyList: boolean;
}

export const TITLE_BAZAAR = "Aldeia Trade Bazaar";
export const TITLE_ENEMY_ONLY = "A Firma Enemy list";

export interface EnemyMember {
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
  profileUrl: string;
  updatedAt: string;
}

export const LEVEL_UP_BADGE_MS = 12 * 60 * 60 * 1000;

export interface PollStatus {
  lastPollAt: string | null;
  nextPollAt: string | null;
  lastError: string | null;
  lastDurationMs: number | null;
  currentIntervalMs: number;
  contentHash: string | null;
  lastMatchCount: number;
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  if (!res.ok) {
    const body = await res.text();
    throw new Error(body || res.statusText);
  }
  return res.json() as Promise<T>;
}

export const api = {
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
    fetch(`/api/rules/${id}`, { method: "DELETE" }).then((r) => {
      if (!r.ok) throw new Error("Falha ao excluir");
    }),
  getSettings: () => request<{ settings: AppSettings }>("/api/settings"),
  patchSettings: (body: Partial<AppSettings>) =>
    request<{ settings: AppSettings }>("/api/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  getMatches: () => request<{ matches: Match[] }>("/api/matches"),
  getEnemies: () => request<{ enemies: EnemyMember[] }>("/api/enemies"),
  getStatus: () =>
    request<{ status: PollStatus; settings: AppSettings }>("/api/status"),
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