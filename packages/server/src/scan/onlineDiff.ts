import { normalizeCharacterName } from "../db/enemyMembers.js";

export interface OnlineDiffInput {
  previousNames: string[] | null;
  currentNames: string[];
  enemyNames: string[];
}

export interface OnlineDiffResult {
  exited: string[];
  entered: string[];
  enemyExited: string[];
}

function displaySet(names: string[]): Map<string, string> {
  const map = new Map<string, string>();
  for (const n of names) {
    const key = normalizeCharacterName(n);
    if (!key) continue;
    if (!map.has(key)) map.set(key, n.trim());
  }
  return map;
}

export function computeOnlineDiff(input: OnlineDiffInput): OnlineDiffResult {
  const prev = input.previousNames
    ? displaySet(input.previousNames)
    : new Map<string, string>();
  const next = displaySet(input.currentNames);
  const enemyKeys = new Set(
    input.enemyNames.map((n) => normalizeCharacterName(n)),
  );

  const exited: string[] = [];
  for (const [key, display] of prev) {
    if (!next.has(key)) exited.push(display);
  }

  const entered: string[] = [];
  for (const [key, display] of next) {
    if (!prev.has(key)) entered.push(display);
  }

  const enemyExited = exited.filter((name) =>
    enemyKeys.has(normalizeCharacterName(name)),
  );

  return { exited, entered, enemyExited };
}

export function onlineNamesForWorld(
  players: { name: string; world: string }[],
  world: string,
): string[] {
  return players.filter((p) => p.world === world).map((p) => p.name);
}