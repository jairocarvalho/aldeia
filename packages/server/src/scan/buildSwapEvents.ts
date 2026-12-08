import type { OnlineDiffResult } from "./onlineDiff.js";
import { eventWeight } from "./scoring.js";

export interface SwapEventDraft {
  subjectName: string;
  candidateName: string;
  world: string;
  observedAt: string;
  subjectExitAt: string;
  deltaMs: number;
  weight: number;
}

export function buildSwapEventsFromDiff(
  diff: OnlineDiffResult,
  world: string,
  observedAt: string,
  deltaMs: number,
): SwapEventDraft[] {
  if (diff.enemyExited.length === 0 || diff.entered.length === 0) {
    return [];
  }

  const subjectExitAt = observedAt;
  const weightBase = eventWeight(
    deltaMs,
    diff.enemyExited.length,
    diff.entered.length,
  );

  const events: SwapEventDraft[] = [];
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
        world,
        observedAt,
        subjectExitAt,
        deltaMs,
        weight: weightBase,
      });
    }
  }
  return events;
}