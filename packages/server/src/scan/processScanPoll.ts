import type Database from "better-sqlite3";
import type { GuildMemberRow, OnlinePlayerRow } from "../enemy/types.js";
import {
  loadWorldSnapshot,
  recordSwapEvents,
  saveWorldSnapshot,
  type SwapEventInput,
} from "../db/scan.js";
import {
  listScanWatchlistNames,
  mergeMonitoredSubjectNames,
} from "../db/scanWatchlist.js";
import { computeOnlineDiff, onlineNamesForWorld } from "./onlineDiff.js";
import { eventWeight } from "./scoring.js";

export interface ProcessScanPollInput {
  world: string;
  observedAt: string;
  roster: GuildMemberRow[];
  onlinePlayers: OnlinePlayerRow[];
  pollIntervalMs: number;
  enqueueProfiles: boolean;
}

export function processScanPoll(
  db: Database.Database,
  input: ProcessScanPollInput,
): SwapEventInput[] {
  const currentNames = onlineNamesForWorld(input.onlinePlayers, input.world);
  const prev = loadWorldSnapshot(db, input.world);
  const monitoredNames = mergeMonitoredSubjectNames(
    input.roster.map((m) => m.name),
    listScanWatchlistNames(db),
  );

  const diff = computeOnlineDiff({
    previousNames: prev?.playerNames ?? null,
    currentNames,
    enemyNames: monitoredNames,
  });

  saveWorldSnapshot(db, input.world, input.observedAt, currentNames);

  if (diff.enemyExited.length === 0 || diff.entered.length === 0) {
    return [];
  }

  const prevAt = prev?.observedAt;
  const deltaMs =
    prevAt != null
      ? Math.max(0, Date.parse(input.observedAt) - Date.parse(prevAt))
      : Math.round(input.pollIntervalMs / 2);

  const subjectExitAt = input.observedAt;
  const exitedCount = diff.enemyExited.length;
  const enteredCount = diff.entered.length;
  const weightBase = eventWeight(deltaMs, exitedCount, enteredCount);

  const events: SwapEventInput[] = [];
  for (const subjectName of diff.enemyExited) {
    for (const candidateName of diff.entered) {
      if (
        subjectName.localeCompare(candidateName, "pt-BR", {
          sensitivity: "accent",
        }) === 0
      ) {
        continue;
      }
      events.push({
        subjectName,
        candidateName,
        world: input.world,
        observedAt: input.observedAt,
        subjectExitAt,
        deltaMs,
        weight: weightBase,
      });
    }
  }

  if (events.length > 0) {
    recordSwapEvents(db, events, input.enqueueProfiles);
  }

  return events;
}