import { fetchWhoIsOnlinePlayers } from "../enemy/fetch.js";
import type { GuildMemberRow } from "../enemy/types.js";
import { AldeiaFetchError } from "../http/aldeiaFetch.js";
import {
  getDb,
  getSettings,
  listEnemyMembers,
} from "../db/index.js";
import {
  getScanPollStatus,
  updateScanPollStatus,
} from "../db/scan.js";
import {
  getServerScanPollStatus,
  updateServerScanPollStatus,
} from "../db/serverScan.js";
import { processScanPoll } from "../scan/processScanPoll.js";
import { processServerScanPoll } from "../scan/processServerScanPoll.js";
import { MIN_SCAN_POLL_INTERVAL_SECONDS } from "../db/schema.js";
import { emitScanStatus, emitServerScanStatus } from "../events.js";

let timer: ReturnType<typeof setTimeout> | null = null;
let running = false;
let stopped = false;
let scanBackoffMultiplier = 1;

function scanJitterMs(settings: ReturnType<typeof getSettings>): number {
  const base =
    Math.max(
      MIN_SCAN_POLL_INTERVAL_SECONDS,
      settings.scanPollIntervalSeconds,
    ) *
    1000 *
    scanBackoffMultiplier;
  const jitter = settings.scanJitterSeconds * 1000;
  const delta = Math.floor(Math.random() * (jitter * 2 + 1)) - jitter;
  return Math.max(MIN_SCAN_POLL_INTERVAL_SECONDS * 1000, base + delta);
}

function rosterFromDb(): { world: string | null; roster: GuildMemberRow[] } {
  const members = listEnemyMembers(getDb()).filter((m) => m.inRoster !== false);
  const world = members.find((m) => m.world)?.world ?? null;
  const roster: GuildMemberRow[] = members.map((m) => ({
    rank: m.rank,
    name: m.name,
    title: m.title,
    level: m.level,
    vocation: m.vocation,
  }));
  return { world, roster };
}

function shouldRunEnemyScan(settings: ReturnType<typeof getSettings>): boolean {
  return Boolean(
    settings.scanEnabled &&
      (settings.enemyGuildName.trim() ||
        settings.enemyGuildName2.trim() ||
        settings.enemyGuildName3.trim()),
  );
}

function shouldRunServerScan(settings: ReturnType<typeof getSettings>): boolean {
  return settings.serverScanEnabled;
}

async function runScanPollCycle(): Promise<void> {
  if (running) return;
  running = true;
  const db = getDb();
  const started = Date.now();
  const settings = getSettings();
  const runEnemy = shouldRunEnemyScan(settings);
  const runServer = shouldRunServerScan(settings);
  const observedAt = new Date().toISOString();

  try {
    if (!runEnemy && !runServer) {
      updateScanPollStatus(db, {
        lastError: null,
        lastDurationMs: Date.now() - started,
      });
      updateServerScanPollStatus(db, {
        lastError: null,
        lastDurationMs: Date.now() - started,
      });
      return;
    }

    const onlinePlayers = await fetchWhoIsOnlinePlayers();
    const intervalMs =
      Math.max(
        MIN_SCAN_POLL_INTERVAL_SECONDS,
        settings.scanPollIntervalSeconds,
      ) * 1000;

    if (runEnemy) {
      const { world, roster } = rosterFromDb();
      if (world && roster.length > 0) {
        processScanPoll(db, {
          world,
          observedAt,
          roster,
          onlinePlayers,
          pollIntervalMs: intervalMs,
          enqueueProfiles: true,
        });
        updateScanPollStatus(db, {
          lastScanAt: observedAt,
          lastError: null,
          lastDurationMs: Date.now() - started,
        });
      } else {
        updateScanPollStatus(db, {
          lastError: null,
          lastDurationMs: Date.now() - started,
        });
      }
    }

    if (runServer) {
      processServerScanPoll(db, {
        onlinePlayers,
        observedAt,
        pollIntervalMs: intervalMs,
        enqueueProfiles: true,
      });
      updateServerScanPollStatus(db, {
        lastScanAt: observedAt,
        lastError: null,
        lastDurationMs: Date.now() - started,
      });
    }

    scanBackoffMultiplier = 1;
  } catch (err) {
    const message =
      err instanceof AldeiaFetchError
        ? err.message
        : err instanceof Error
          ? err.message
          : String(err);
    if (err instanceof AldeiaFetchError && err.status && err.status >= 429) {
      scanBackoffMultiplier = Math.min(scanBackoffMultiplier * 2, 8);
    } else if (err instanceof AldeiaFetchError && err.status === 403) {
      scanBackoffMultiplier = Math.min(scanBackoffMultiplier * 2, 8);
    }
    if (runEnemy) {
      updateScanPollStatus(db, {
        lastScanAt: observedAt,
        lastError: message,
        lastDurationMs: Date.now() - started,
      });
    }
    if (runServer) {
      updateServerScanPollStatus(db, {
        lastScanAt: observedAt,
        lastError: message,
        lastDurationMs: Date.now() - started,
      });
    }
  } finally {
    running = false;
    const interval = scanJitterMs(getSettings());
    const nextScanAt = new Date(Date.now() + interval).toISOString();
    updateScanPollStatus(db, {
      currentIntervalMs: interval,
      nextScanAt,
    });
    updateServerScanPollStatus(db, {
      currentIntervalMs: interval,
      nextScanAt,
    });
    emitScanStatus(getScanPollStatus(db));
    emitServerScanStatus(getServerScanPollStatus(db));
    scheduleNext(interval);
  }
}

function scheduleNext(ms: number): void {
  if (stopped) return;
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    void runScanPollCycle();
  }, ms);
}

export function startScanPoller(): void {
  stopped = false;
  void runScanPollCycle();
}

export function stopScanPoller(): void {
  stopped = true;
  if (timer) clearTimeout(timer);
  timer = null;
}

export function getScanPollerStatus() {
  return getScanPollStatus(getDb());
}