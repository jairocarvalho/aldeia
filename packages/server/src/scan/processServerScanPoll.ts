import type Database from "better-sqlite3";
import type { OnlinePlayerRow } from "../enemy/types.js";
import {
  listServerScanSnapshotWorlds,
  listServerScanSubjectNames,
  loadServerWorldSnapshot,
  recordServerSwapEvents,
  saveServerWorldSnapshot,
  upsertServerScanSubjects,
  type ServerSwapEventInput,
} from "../db/serverScan.js";
import { buildSwapEventsFromDiff } from "./buildSwapEvents.js";
import { computeOnlineDiff, onlineNamesForWorld } from "./onlineDiff.js";

export interface ProcessServerScanPollInput {
  onlinePlayers: OnlinePlayerRow[];
  observedAt: string;
  pollIntervalMs: number;
  enqueueProfiles: boolean;
}

export function collectServerScanWorlds(
  onlinePlayers: OnlinePlayerRow[],
  snapshotWorlds: string[],
): string[] {
  const set = new Set<string>();
  for (const p of onlinePlayers) {
    const w = p.world.trim();
    if (w) set.add(w);
  }
  for (const w of snapshotWorlds) {
    const t = w.trim();
    if (t) set.add(t);
  }
  return [...set];
}

export function processServerScanPoll(
  db: Database.Database,
  input: ProcessServerScanPollInput,
): ServerSwapEventInput[] {
  upsertServerScanSubjects(db, input.onlinePlayers, input.observedAt);
  const monitoredNames = listServerScanSubjectNames(db);
  const worlds = collectServerScanWorlds(
    input.onlinePlayers,
    listServerScanSnapshotWorlds(db),
  );

  const allEvents: ServerSwapEventInput[] = [];

  for (const world of worlds) {
    const currentNames = onlineNamesForWorld(input.onlinePlayers, world);
    const prev = loadServerWorldSnapshot(db, world);

    const diff = computeOnlineDiff({
      previousNames: prev?.playerNames ?? null,
      currentNames,
      enemyNames: monitoredNames,
    });

    saveServerWorldSnapshot(db, world, input.observedAt, currentNames);

    if (diff.enemyExited.length === 0 || diff.entered.length === 0) {
      continue;
    }

    const prevAt = prev?.observedAt;
    const deltaMs =
      prevAt != null
        ? Math.max(0, Date.parse(input.observedAt) - Date.parse(prevAt))
        : Math.round(input.pollIntervalMs / 2);

    const events = buildSwapEventsFromDiff(
      diff,
      world,
      input.observedAt,
      deltaMs,
    );
    if (events.length > 0) {
      recordServerSwapEvents(db, events, input.enqueueProfiles);
      allEvents.push(...events);
    }
  }

  return allEvents;
}