import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  migrations,
  DEFAULT_SETTINGS,
  MIN_SCAN_POLL_INTERVAL_SECONDS,
} from "./schema.js";
import type { RuleInput, RuleRow } from "../rules/types.js";
import type { MatchResult } from "../rules/types.js";
import type { BazaarType } from "../bazaar/types.js";
import {
  runItemImageMigrations,
  upsertItemImagesFromListings,
  lookupImageUrl,
  itemImageLibraryStats,
} from "./itemImages.js";
import { syncImageLibraryFromTrade } from "../bazaar/syncImageLibrary.js";
import {
  applyEnemyPollSnapshot,
  listEnemyMembers,
  runEnemyMemberMigrations,
  syncMagicLevelsFromHighscores,
  type EnemyPollAlerts,
} from "./enemyMembers.js";
import {
  applyServerHuntingPoll,
  getServerHuntingPayload,
  listServerOnlinePlayers,
  runServerHuntingMigrations,
  type ServerHuntingPayload,
} from "./serverHunting.js";
import {
  getServerScanApiPayload,
  getServerScanPersistenceStats,
  getServerScanPollStatus,
  listServerScanSubjectNames,
  runServerScanMigrations,
  updateServerScanPollStatus,
  type ServerScanPollStatus,
  type ServerScanPersistenceStats,
} from "./serverScan.js";
import {
  listActiveEnemyPzlocks,
  processEnemyPzlockFromDeaths,
  runEnemyPzlockMigrations,
  type EnemyPzlockEntry,
} from "./enemyPzlock.js";
import {
  buildEnemyHostilityPayload,
  runEnemyHostilityMigrations,
  type EnemyHostilityPayload,
  type HostilityKill,
} from "./enemyHostility.js";
import {
  listEnemyAlertLogs,
  runEnemyAlertLogMigrations,
  type EnemyAlertLogRow,
} from "./enemyAlertLogs.js";
import {
  getScanPersistenceStats,
  listAllAltScores,
  listAltScoresForSubject,
  runScanMigrations,
  type ScanPersistenceStats,
  getScanPollStatus,
  type ScanPollStatus,
  resolveCanonicalScanWorld,
  computeScanFilterStats,
  type AltScoreRow,
  type ScanFilterStats,
} from "./scan.js";
import {
  createScanWatchlistEntry,
  deleteScanWatchlistEntry,
  listScanWatchlist,
  listScanWatchlistNames,
  mergeMonitoredSubjectNames,
  runScanWatchlistMigrations,
  updateScanWatchlistEntry,
  type ScanWatchlistEntry,
} from "./scanWatchlist.js";
import {
  getGuildActivityReport,
  pruneGuildActivityBuckets,
  recordGuildActivitySamples,
  runGuildActivityMigrations,
  guildOnlineCountsForGuilds,
  type ActivityWeekday,
  type GuildActivityReport,
} from "./guildActivity.js";
import type {
  EnemyMember,
  GuildMemberRow,
  OnlinePlayerRow,
  PowerGamerRow,
} from "../enemy/types.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dataDir = process.env.ALDEIA_DATA_DIR?.trim()
  ? path.resolve(process.env.ALDEIA_DATA_DIR.trim())
  : path.resolve(__dirname, "../../../../data");
const dbPath = path.join(dataDir, "aldeia-trader.db");

let db: Database.Database;
let databaseOpen = false;

export function getDbPath(): string {
  return dbPath;
}

export function getDb(): Database.Database {
  return db;
}

export function saveListingsToImageLibrary(
  listings: import("../bazaar/types.js").Listing[],
): number {
  return upsertItemImagesFromListings(db, listings);
}

export function enrichMatchImages(
  matches: MatchResult[],
  rules: RuleRow[],
): MatchResult[] {
  return matches.map((m) => {
    if (m.imageUrl) return m;
    const rule = rules.find((r) => r.id === m.ruleId);
    const imageUrl = lookupImageUrl(db, m.name, rule?.matchPattern);
    return { ...m, imageUrl };
  });
}

export async function syncImageLibrary(
  options?: Parameters<typeof syncImageLibraryFromTrade>[1],
) {
  return syncImageLibraryFromTrade(db, options);
}

export function getImageLibraryStats() {
  return itemImageLibraryStats(db);
}

export function openDatabase(): Database.Database {
  fs.mkdirSync(dataDir, { recursive: true });
  db = new Database(dbPath);
  db.pragma("journal_mode = WAL");
  db.exec(migrations);
  runItemImageMigrations(db);
  runEnemyMemberMigrations(db);
  runServerHuntingMigrations(db);
  runServerScanMigrations(db);
  runEnemyPzlockMigrations(db);
  runEnemyHostilityMigrations(db);
  runEnemyAlertLogMigrations(db);
  runScanMigrations(db);
  runScanWatchlistMigrations(db);
  runGuildActivityMigrations(db);

  const insertSetting = db.prepare(
    "INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)",
  );
  for (const [k, v] of Object.entries(DEFAULT_SETTINGS)) {
    insertSetting.run(k, v);
  }
  db.prepare(
    "INSERT OR IGNORE INTO poll_status (id, current_interval_ms) VALUES (1, 75000)",
  ).run();

  const ruleCount = db.prepare("SELECT COUNT(*) as c FROM rules").get() as {
    c: number;
  };
  if (ruleCount.c === 0) {
    seedExampleRules();
  }

  databaseOpen = true;
  console.log(`SQLite: ${dbPath}`);
  return db;
}

export function closeDatabase(): void {
  if (!databaseOpen) return;
  try {
    db.pragma("wal_checkpoint(TRUNCATE)");
    db.close();
  } catch (err) {
    console.error("Erro ao fechar SQLite:", err);
  } finally {
    databaseOpen = false;
  }
}

function seedExampleRules(): void {
  const examples: RuleInput[] = [
    {
      name: "Platinum (1k)",
      enabled: true,
      bazaarType: "gold",
      matchPattern: "platinum coin",
      useRegex: false,
      maxTotalPrice: null,
      maxUnitPrice: 2.0,
      unit: "per_1k",
    },
    {
      name: "Sudden death rune",
      enabled: true,
      bazaarType: "runes",
      matchPattern: "sudden death",
      useRegex: false,
      maxTotalPrice: null,
      maxUnitPrice: 0.35,
      unit: "per_item",
    },
  ];
  for (const r of examples) {
    createRule(r);
  }
}

function rowToRule(row: Record<string, unknown>): RuleRow {
  return {
    id: row.id as number,
    name: row.name as string,
    enabled: Boolean(row.enabled),
    bazaarType: row.bazaar_type as BazaarType,
    matchPattern: row.match_pattern as string,
    useRegex: Boolean(row.use_regex),
    maxTotalPrice: row.max_total_price as number | null,
    maxUnitPrice: row.max_unit_price as number | null,
    unit: row.unit as RuleRow["unit"],
    createdAt: row.created_at as string,
    updatedAt: row.updated_at as string,
  };
}

export function listRules(): RuleRow[] {
  const rows = db
    .prepare("SELECT * FROM rules ORDER BY id ASC")
    .all() as Record<string, unknown>[];
  return rows.map(rowToRule);
}

export function getRule(id: number): RuleRow | null {
  const row = db.prepare("SELECT * FROM rules WHERE id = ?").get(id) as
    | Record<string, unknown>
    | undefined;
  return row ? rowToRule(row) : null;
}

export function createRule(input: RuleInput): RuleRow {
  const result = db
    .prepare(
      `INSERT INTO rules (
        name, enabled, bazaar_type, match_pattern, use_regex,
        max_total_price, max_unit_price, unit
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      input.name,
      input.enabled ? 1 : 0,
      input.bazaarType,
      input.matchPattern,
      input.useRegex ? 1 : 0,
      input.maxTotalPrice ?? null,
      input.maxUnitPrice ?? null,
      input.unit,
    );
  return getRule(Number(result.lastInsertRowid))!;
}

export function updateRule(id: number, input: RuleInput): RuleRow | null {
  const exists = getRule(id);
  if (!exists) return null;
  db.prepare(
    `UPDATE rules SET
      name = ?, enabled = ?, bazaar_type = ?, match_pattern = ?, use_regex = ?,
      max_total_price = ?, max_unit_price = ?, unit = ?, updated_at = datetime('now')
    WHERE id = ?`,
  ).run(
    input.name,
    input.enabled ? 1 : 0,
    input.bazaarType,
    input.matchPattern,
    input.useRegex ? 1 : 0,
    input.maxTotalPrice ?? null,
    input.maxUnitPrice ?? null,
    input.unit,
    id,
  );
  return getRule(id);
}

export function deleteRule(id: number): boolean {
  const r = db.prepare("DELETE FROM rules WHERE id = ?").run(id);
  return r.changes > 0;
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

export { listAltScoresForSubject };
export type { AltScoreRow } from "./scan.js";

export {
  listEnemyMembers,
  applyEnemyPollSnapshot,
  syncMagicLevelsFromHighscores,
};
export type { EnemyMember, EnemyPollAlerts };

export function getSettings(): AppSettings {
  const rows = db
    .prepare("SELECT key, value FROM settings")
    .all() as { key: string; value: string }[];
  const map = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  return {
    soundEnabled: map.soundEnabled === "true",
    desktopNotifyEnabled: map.desktopNotifyEnabled !== "false",
    pollIntervalSeconds: parseInt(map.pollIntervalSeconds ?? "75", 10),
    jitterSeconds: parseInt(map.jitterSeconds ?? "15", 10),
    enemyGuildName: map.enemyGuildName ?? "Exercito Vermelho",
    enemyGuildName2: map.enemyGuildName2 ?? "El Bravos",
    enemyGuildName3: map.enemyGuildName3 ?? "Nofear",
    onlyEnemyList: map.onlyEnemyList !== "false",
    scanEnabled: map.scanEnabled !== "false",
    serverScanEnabled: map.serverScanEnabled !== "false",
    scanMinConfidence: parseInt(map.scanMinConfidence ?? "0", 10),
    logHuntingEnabled: map.logHuntingEnabled === "true",
    scanPollIntervalSeconds: parseInt(map.scanPollIntervalSeconds ?? "37", 10),
    scanJitterSeconds: parseInt(map.scanJitterSeconds ?? "8", 10),
  };
}

export function patchSettings(
  partial: Partial<AppSettings>,
): AppSettings {
  const upsert = db.prepare(
    "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
  );
  if (partial.soundEnabled !== undefined) {
    upsert.run("soundEnabled", partial.soundEnabled ? "true" : "false");
  }
  if (partial.desktopNotifyEnabled !== undefined) {
    upsert.run(
      "desktopNotifyEnabled",
      partial.desktopNotifyEnabled ? "true" : "false",
    );
  }
  if (partial.pollIntervalSeconds !== undefined) {
    upsert.run("pollIntervalSeconds", String(partial.pollIntervalSeconds));
  }
  if (partial.jitterSeconds !== undefined) {
    upsert.run("jitterSeconds", String(partial.jitterSeconds));
  }
  if (partial.enemyGuildName !== undefined) {
    upsert.run("enemyGuildName", partial.enemyGuildName.trim());
  }
  if (partial.enemyGuildName2 !== undefined) {
    upsert.run("enemyGuildName2", partial.enemyGuildName2.trim());
  }
  if (partial.enemyGuildName3 !== undefined) {
    upsert.run("enemyGuildName3", partial.enemyGuildName3.trim());
  }
  if (partial.onlyEnemyList !== undefined) {
    upsert.run("onlyEnemyList", partial.onlyEnemyList ? "true" : "false");
  }
  if (partial.scanEnabled !== undefined) {
    upsert.run("scanEnabled", partial.scanEnabled ? "true" : "false");
  }
  if (partial.serverScanEnabled !== undefined) {
    upsert.run(
      "serverScanEnabled",
      partial.serverScanEnabled ? "true" : "false",
    );
  }
  if (partial.scanMinConfidence !== undefined) {
    upsert.run("scanMinConfidence", String(partial.scanMinConfidence));
  }
  if (partial.logHuntingEnabled !== undefined) {
    upsert.run("logHuntingEnabled", String(partial.logHuntingEnabled));
  }
  if (partial.scanPollIntervalSeconds !== undefined) {
    const n = Math.max(
      MIN_SCAN_POLL_INTERVAL_SECONDS,
      partial.scanPollIntervalSeconds,
    );
    upsert.run("scanPollIntervalSeconds", String(n));
  }
  if (partial.scanJitterSeconds !== undefined) {
    upsert.run(
      "scanJitterSeconds",
      String(Math.max(0, partial.scanJitterSeconds)),
    );
  }
  return getSettings();
}

export function getAltScores(
  subjectName: string,
  world?: string,
): ReturnType<typeof listAltScoresForSubject> {
  const settings = getSettings();
  return listAltScoresForSubject(
    db,
    subjectName,
    world,
    settings.scanMinConfidence,
  );
}

export function getMonitoredScanSubjects(): string[] {
  const roster = listEnemyMembers(db).map((m) => m.name);
  const watchlist = listScanWatchlistNames(db);
  return mergeMonitoredSubjectNames(roster, watchlist);
}

function tagSubjectMonitored(
  rows: AltScoreRow[],
  rosterNames: string[],
): AltScoreRow[] {
  const monitored = new Set(rosterNames.map((n) => n.toLowerCase()));
  return rows.map((r) => ({
    ...r,
    subjectMonitored: monitored.has(r.subjectName.toLowerCase()),
  }));
}

export function getScanApiPayload(options: {
  queryWorld?: string;
  includeStored?: boolean;
}): {
  canonicalWorld: string | null;
  scanMinConfidence: number;
  filterStats: ScanFilterStats;
  results: AltScoreRow[];
  historicalResults?: AltScoreRow[];
} {
  const settings = getSettings();
  const roster = getMonitoredScanSubjects();
  const rosterWorlds = listEnemyMembers(db)
    .filter((m) => m.inRoster !== false)
    .map((m) => m.world);
  const canonicalWorld = resolveCanonicalScanWorld(
    db,
    options.queryWorld,
    rosterWorlds,
  );

  const baseStats = computeScanFilterStats(
    db,
    settings.scanMinConfidence,
    canonicalWorld,
    roster,
  );

  const listOpts = {
    minConfidence: settings.scanMinConfidence,
    world: canonicalWorld,
    applyRosterFilter: false as const,
  };

  let results = listAllAltScores(db, listOpts);
  if (
    results.length === 0 &&
    baseStats.afterConfidenceCount > 0 &&
    canonicalWorld
  ) {
    results = listAllAltScores(db, {
      minConfidence: settings.scanMinConfidence,
      applyRosterFilter: false,
    });
  }

  const tagged = tagSubjectMonitored(results, roster);
  const filterStats: ScanFilterStats = {
    ...baseStats,
    visibleCount: tagged.length,
  };

  let historicalResults: AltScoreRow[] | undefined;
  const wantHistorical =
    options.includeStored === true ||
    (baseStats.storedAltScoresCount > 0 && tagged.length === 0);
  if (wantHistorical) {
    historicalResults = listAllAltScores(db, {
      minConfidence: settings.scanMinConfidence,
      world: canonicalWorld,
      applyRosterFilter: false,
      limit: 200,
    });
    if (historicalResults.length === 0) {
      historicalResults = listAllAltScores(db, {
        minConfidence: settings.scanMinConfidence,
        applyRosterFilter: false,
        limit: 200,
      });
    }
    historicalResults = tagSubjectMonitored(historicalResults, roster);
  }

  return {
    canonicalWorld: canonicalWorld ?? null,
    scanMinConfidence: settings.scanMinConfidence,
    filterStats,
    results: tagged,
    historicalResults,
  };
}

/** @deprecated use getScanApiPayload */
export function getAllAltScores(world?: string): ReturnType<typeof listAllAltScores> {
  const payload = getScanApiPayload({ queryWorld: world });
  return payload.results;
}

export function getScanStats(): ScanPersistenceStats & { dbPath: string } {
  return {
    ...getScanPersistenceStats(db),
    dbPath: getDbPath(),
  };
}

export function getScanStatus(): ScanPollStatus {
  return getScanPollStatus(db);
}

export function getServerScanStatus(): ServerScanPollStatus {
  return getServerScanPollStatus(db);
}

export type { ServerScanPollStatus };

export function getServerScanStats(): ServerScanPersistenceStats & {
  dbPath: string;
} {
  return {
    ...getServerScanPersistenceStats(db),
    dbPath: dbPath,
  };
}

export function buildServerScanHttpPayload(options: {
  queryWorld?: string;
  includeStored?: boolean;
}) {
  const settings = getSettings();
  const persistence = getServerScanPersistenceStats(db);
  const scan = getServerScanApiPayload(db, {
    queryWorld: options.queryWorld,
    includeStored: options.includeStored,
    minConfidence: settings.scanMinConfidence,
  });
  return {
    monitoredCount: listServerScanSubjectNames(db).length,
    canonicalWorld: scan.canonicalWorld,
    scanMinConfidence: scan.scanMinConfidence,
    filterStats: scan.filterStats,
    results: scan.results,
    historicalResults: scan.historicalResults,
    persistence: {
      altScoresCount: persistence.altScoresCount,
      swapEventsCount: persistence.swapEventsCount,
      subjectsCount: persistence.subjectsCount,
      worldSnapshots: persistence.worldSnapshots,
      dbPath,
    },
  };
}

export type { ScanPollStatus };

export {
  listScanWatchlist,
  createScanWatchlistEntry,
  updateScanWatchlistEntry,
  deleteScanWatchlistEntry,
};
export type { ScanWatchlistEntry };

export function listEnemies(): EnemyMember[] {
  return listEnemyMembers(db);
}

function configuredActivityGuilds(settings: AppSettings): string[] {
  const seen = new Set<string>();
  const cols: string[] = [];
  for (const raw of [
    settings.enemyGuildName,
    settings.enemyGuildName2,
    settings.enemyGuildName3,
  ]) {
    const g = raw.trim();
    if (!g) continue;
    const key = g.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    cols.push(g);
  }
  return cols;
}

export function configuredEnemyStatusGuildNames(
  settings: AppSettings,
): string[] {
  const seen = new Set<string>();
  const cols: string[] = [];
  for (const raw of [settings.enemyGuildName, settings.enemyGuildName2]) {
    const g = raw.trim();
    if (!g) continue;
    const key = g.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    cols.push(g);
  }
  return cols;
}

export function getEnemyActivityReport(
  windowDays = 7,
  weekday: ActivityWeekday | null = null,
): GuildActivityReport {
  return getGuildActivityReport(db, {
    windowDays,
    weekday,
    guilds: configuredActivityGuilds(getSettings()),
  });
}

export {
  recordGuildActivitySamples,
  guildOnlineCountsForGuilds,
  pruneGuildActivityBuckets,
  type GuildActivityReport,
};

export function listEnemyPzlocks(): EnemyPzlockEntry[] {
  return listActiveEnemyPzlocks(db);
}

export function getEnemyHostility(): EnemyHostilityPayload {
  return buildEnemyHostilityPayload(
    db,
    configuredEnemyStatusGuildNames(getSettings()),
  );
}

export function listEnemyServerLogs(limit = 200): EnemyAlertLogRow[] {
  return listEnemyAlertLogs(db, limit);
}

export type { EnemyAlertLogRow };

export { processEnemyPzlockFromDeaths, type EnemyPzlockEntry };
export type { EnemyHostilityPayload, HostilityKill };

export function syncEnemiesFromPoll(
  guildName: string,
  roster: GuildMemberRow[],
  onlinePlayers: OnlinePlayerRow[],
  powergamers: PowerGamerRow[],
  world: string,
): EnemyPollAlerts {
  return applyEnemyPollSnapshot(
    db,
    guildName,
    roster,
    onlinePlayers,
    powergamers,
    world,
  );
}

export function syncServerHuntingFromPoll(
  onlinePlayers: OnlinePlayerRow[],
  powergamers: PowerGamerRow[],
): void {
  applyServerHuntingPoll(db, onlinePlayers, powergamers);
}

export function getServerHunting(): ServerHuntingPayload {
  return getServerHuntingPayload(db);
}

export { listServerOnlinePlayers };
export type { ServerHuntingPayload };
export type { ServerHuntingStats, ServerOnlinePlayer } from "../enemy/types.js";

export function replaceCurrentMatches(matches: MatchResult[]): void {
  const del = db.prepare("DELETE FROM current_matches");
  const ins = db.prepare(
    `INSERT INTO current_matches (
      rule_id, listing_id, name, seller, total_price, per_unit_text,
      compared_price, limit_price, limit_label, ends_in, url, rule_name, image_url, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))`,
  );
  const tx = db.transaction((rows: MatchResult[]) => {
    del.run();
    for (const m of rows) {
      ins.run(
        m.ruleId,
        m.listingId,
        m.name,
        m.seller,
        m.totalPrice,
        m.perUnitText,
        m.comparedPrice,
        m.limitPrice,
        m.limitLabel,
        m.endsIn,
        m.url,
        m.ruleName,
        m.imageUrl,
      );
    }
  });
  tx(matches);
}

export function listCurrentMatches(): MatchResult[] {
  const rows = db
    .prepare(
      "SELECT * FROM current_matches ORDER BY compared_price ASC, listing_id ASC",
    )
    .all() as Record<string, unknown>[];
  const mapped = rows.map((row) => ({
    ruleId: row.rule_id as number,
    ruleName: row.rule_name as string,
    listingId: row.listing_id as number,
    name: row.name as string,
    seller: row.seller as string,
    totalPrice: row.total_price as number,
    perUnitText: row.per_unit_text as string | null,
    comparedPrice: row.compared_price as number,
    limitPrice: row.limit_price as number,
    limitLabel: row.limit_label as string,
    endsIn: row.ends_in as string,
    url: row.url as string,
    imageUrl: (row.image_url as string | null) ?? null,
  }));
  return enrichMatchImages(mapped, listRules());
}

export function shouldAlert(
  ruleId: number,
  listingId: number,
  comparedPrice: number,
): boolean {
  const row = db
    .prepare(
      "SELECT price_at_alert FROM alerted_listings WHERE rule_id = ? AND listing_id = ?",
    )
    .get(ruleId, listingId) as { price_at_alert: number } | undefined;
  if (!row) return true;
  return comparedPrice < row.price_at_alert - 0.001;
}

export function markAlerted(
  ruleId: number,
  listingId: number,
  price: number,
): void {
  db.prepare(
    `INSERT INTO alerted_listings (rule_id, listing_id, price_at_alert)
     VALUES (?, ?, ?)
     ON CONFLICT(rule_id, listing_id) DO UPDATE SET
       price_at_alert = excluded.price_at_alert,
       alerted_at = datetime('now')`,
  ).run(ruleId, listingId, price);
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

export function getPollStatus(): PollStatus {
  const row = db
    .prepare("SELECT * FROM poll_status WHERE id = 1")
    .get() as Record<string, unknown> | undefined;
  if (!row) {
    return {
      lastPollAt: null,
      nextPollAt: null,
      lastError: null,
      lastDurationMs: null,
      currentIntervalMs: 75000,
      contentHash: null,
      lastMatchCount: 0,
    };
  }
  return {
    lastPollAt: row.last_poll_at as string | null,
    nextPollAt: row.next_poll_at as string | null,
    lastError: row.last_error as string | null,
    lastDurationMs: row.last_duration_ms as number | null,
    currentIntervalMs: row.current_interval_ms as number,
    contentHash: row.content_hash as string | null,
    lastMatchCount: (row.last_match_count as number) ?? 0,
  };
}

export function updatePollStatus(
  partial: Partial<PollStatus> & { currentIntervalMs?: number },
): void {
  const cur = getPollStatus();
  db.prepare(
    `UPDATE poll_status SET
      last_poll_at = ?,
      next_poll_at = ?,
      last_error = ?,
      last_duration_ms = ?,
      current_interval_ms = ?,
      content_hash = ?,
      last_match_count = ?
    WHERE id = 1`,
  ).run(
    partial.lastPollAt !== undefined ? partial.lastPollAt : cur.lastPollAt,
    partial.nextPollAt !== undefined ? partial.nextPollAt : cur.nextPollAt,
    partial.lastError !== undefined ? partial.lastError : cur.lastError,
    partial.lastDurationMs !== undefined
      ? partial.lastDurationMs
      : cur.lastDurationMs,
    partial.currentIntervalMs ?? cur.currentIntervalMs,
    partial.contentHash !== undefined ? partial.contentHash : cur.contentHash,
    partial.lastMatchCount !== undefined
      ? partial.lastMatchCount
      : cur.lastMatchCount,
  );
}