import { EventEmitter } from "node:events";
import type { MatchResult } from "./rules/types.js";
import type { PollStatus } from "./db/index.js";
import type {
  AppSettings,
  ScanPollStatus,
  ServerScanPollStatus,
} from "./db/index.js";
import type { EnemyMember } from "./enemy/types.js";
import type { ServerHuntingPayload } from "./db/serverHunting.js";
import type { EnemyPzlockEntry } from "./db/enemyPzlock.js";
import type { EnemyHostilityPayload } from "./db/enemyHostility.js";

export type SsePayload =
  | { type: "matches"; matches: MatchResult[] }
  | { type: "matchAlerts"; names: string[] }
  | { type: "status"; status: PollStatus }
  | { type: "settings"; settings: AppSettings }
  | { type: "enemyStatus"; enemies: EnemyMember[] }
  | { type: "enemyPzlock"; pzlocks: EnemyPzlockEntry[] }
  | { type: "enemyHostility"; hostility: EnemyHostilityPayload }
  | { type: "scanStatus"; scanStatus: ScanPollStatus }
  | { type: "serverScanStatus"; serverScanStatus: ServerScanPollStatus }
  | { type: "serverHunting"; serverHunting: ServerHuntingPayload }
  | { type: "heartbeat"; at: string };

export const bus = new EventEmitter();
bus.setMaxListeners(50);

export function emitMatches(matches: MatchResult[]): void {
  bus.emit("broadcast", { type: "matches", matches } satisfies SsePayload);
}

export function emitMatchAlerts(names: string[]): void {
  if (names.length === 0) return;
  bus.emit("broadcast", { type: "matchAlerts", names } satisfies SsePayload);
}

export function emitStatus(status: PollStatus): void {
  bus.emit("broadcast", { type: "status", status } satisfies SsePayload);
}

export function emitSettings(settings: AppSettings): void {
  bus.emit("broadcast", { type: "settings", settings } satisfies SsePayload);
}

export function emitEnemyStatus(enemies: EnemyMember[]): void {
  bus.emit("broadcast", {
    type: "enemyStatus",
    enemies,
  } satisfies SsePayload);
}

export function emitScanStatus(scanStatus: ScanPollStatus): void {
  bus.emit("broadcast", {
    type: "scanStatus",
    scanStatus,
  } satisfies SsePayload);
}

export function emitServerScanStatus(
  serverScanStatus: ServerScanPollStatus,
): void {
  bus.emit("broadcast", {
    type: "serverScanStatus",
    serverScanStatus,
  } satisfies SsePayload);
}

export function emitEnemyPzlock(pzlocks: EnemyPzlockEntry[]): void {
  bus.emit("broadcast", {
    type: "enemyPzlock",
    pzlocks,
  } satisfies SsePayload);
}

export function emitEnemyHostility(hostility: EnemyHostilityPayload): void {
  bus.emit("broadcast", {
    type: "enemyHostility",
    hostility,
  } satisfies SsePayload);
}

export function emitServerHunting(serverHunting: ServerHuntingPayload): void {
  bus.emit("broadcast", {
    type: "serverHunting",
    serverHunting,
  } satisfies SsePayload);
}