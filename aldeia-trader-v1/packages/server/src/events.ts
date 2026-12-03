import { EventEmitter } from "node:events";
import type { MatchResult } from "./rules/types.js";
import type { PollStatus } from "./db/index.js";
import type { AppSettings } from "./db/index.js";

export type SsePayload =
  | { type: "matches"; matches: MatchResult[] }
  | { type: "status"; status: PollStatus }
  | { type: "settings"; settings: AppSettings }
  | { type: "heartbeat"; at: string };

export const bus = new EventEmitter();
bus.setMaxListeners(50);

export function emitMatches(matches: MatchResult[]): void {
  bus.emit("broadcast", { type: "matches", matches } satisfies SsePayload);
}

export function emitStatus(status: PollStatus): void {
  bus.emit("broadcast", { type: "status", status } satisfies SsePayload);
}

export function emitSettings(settings: AppSettings): void {
  bus.emit("broadcast", { type: "settings", settings } satisfies SsePayload);
}