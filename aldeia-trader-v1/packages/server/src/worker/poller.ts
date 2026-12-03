import { createHash } from "node:crypto";
import type { BazaarType, Listing } from "../bazaar/types.js";
import { fetchAllListingsForType, BazaarFetchError } from "../bazaar/fetch.js";
import {
  applyRules,
  maxTotalPriceForType,
  requiredBazaarTypes,
} from "../rules/engine.js";
import {
  getSettings,
  listRules,
  replaceCurrentMatches,
  shouldAlert,
  markAlerted,
  getPollStatus,
  updatePollStatus,
  listCurrentMatches,
} from "../db/index.js";
import { notifyMatch } from "../alerts/desktop.js";
import { emitMatches, emitStatus } from "../events.js";
import type { MatchResult } from "../rules/types.js";

let timer: ReturnType<typeof setTimeout> | null = null;
let running = false;
let stopped = false;

const baseIntervalMsDefault = 75_000;
let backoffMultiplier = 1;

function jitterMs(settings: ReturnType<typeof getSettings>): number {
  const base = settings.pollIntervalSeconds * 1000 * backoffMultiplier;
  const jitter = settings.jitterSeconds * 1000;
  const delta = Math.floor(Math.random() * (jitter * 2 + 1)) - jitter;
  return Math.max(30_000, base + delta);
}

function hashMatches(matches: MatchResult[]): string {
  const payload = matches
    .map(
      (m) =>
        `${m.listingId}:${m.ruleId}:${m.comparedPrice.toFixed(4)}:${m.totalPrice.toFixed(2)}`,
    )
    .join("|");
  return createHash("sha256").update(payload).digest("hex").slice(0, 16);
}

async function runPollCycle(): Promise<void> {
  if (running) return;
  running = true;
  const started = Date.now();
  let lastError: string | null = null;

  try {
    const rules = listRules();
    const types = requiredBazaarTypes(rules);
    if (types.length === 0) {
      replaceCurrentMatches([]);
      emitMatches([]);
      updatePollStatus({
        lastPollAt: new Date().toISOString(),
        lastError: null,
        lastDurationMs: Date.now() - started,
        lastMatchCount: 0,
        contentHash: hashMatches([]),
      });
      emitStatus(getPollStatus());
      backoffMultiplier = 1;
      return;
    }

    const allListings: Listing[] = [];
    for (const type of types) {
      const maxTotal = maxTotalPriceForType(rules, type);
      const listings = await fetchAllListingsForType(
        type as BazaarType,
        maxTotal,
      );
      allListings.push(...listings);
    }

    const matches = applyRules(rules, allListings);
    const contentHash = hashMatches(matches);
    const prev = getPollStatus();

    replaceCurrentMatches(matches);
    emitMatches(matches);

    const settings = getSettings();
    if (prev.contentHash && contentHash !== prev.contentHash) {
      for (const m of matches) {
        if (shouldAlert(m.ruleId, m.listingId, m.comparedPrice)) {
          notifyMatch(m, settings);
          markAlerted(m.ruleId, m.listingId, m.comparedPrice);
        }
      }
    }

    updatePollStatus({
      lastPollAt: new Date().toISOString(),
      lastError: null,
      lastDurationMs: Date.now() - started,
      lastMatchCount: matches.length,
      contentHash,
    });
    backoffMultiplier = 1;
  } catch (err) {
    const message =
      err instanceof BazaarFetchError
        ? err.message
        : err instanceof Error
          ? err.message
          : String(err);
    lastError = message;
    if (err instanceof BazaarFetchError && err.status && err.status >= 429) {
      backoffMultiplier = Math.min(backoffMultiplier * 2, 8);
    } else if (err instanceof BazaarFetchError && err.status === 403) {
      backoffMultiplier = Math.min(backoffMultiplier * 2, 8);
    }
    updatePollStatus({
      lastPollAt: new Date().toISOString(),
      lastError,
      lastDurationMs: Date.now() - started,
    });
    emitMatches(listCurrentMatches());
  } finally {
    running = false;
    const settings = getSettings();
    const interval = jitterMs(settings);
    updatePollStatus({
      currentIntervalMs: interval,
      nextPollAt: new Date(Date.now() + interval).toISOString(),
    });
    emitStatus(getPollStatus());
    scheduleNext(interval);
  }
}

function scheduleNext(ms: number): void {
  if (stopped) return;
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    void runPollCycle();
  }, ms);
}

export function startPoller(): void {
  stopped = false;
  void runPollCycle();
}

export function stopPoller(): void {
  stopped = true;
  if (timer) clearTimeout(timer);
  timer = null;
}
