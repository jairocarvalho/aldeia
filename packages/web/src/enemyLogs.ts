export type EnemyLogAction =
  | "entrou"
  | "upou"
  | "morreu"
  | "matou"
  | "cacando";

export interface EnemyLogEntry {
  id: string;
  at: string;
  character: string;
  action: EnemyLogAction;
  line: string;
  profileUrl?: string;
  victimName?: string;
  victimProfileUrl?: string;
}

const LOG_STORAGE_KEY = "aldeia-enemy-alert-logs";
const LOG_MAX = 400;

let logSeq = 0;

export function enemyProfileUrl(name: string): string {
  return `https://aldeiaonline.com/characterprofile.php?name=${encodeURIComponent(name)}`;
}

export function formatEnemyLogLine(
  at: string,
  character: string,
  action: EnemyLogAction,
  victimName?: string,
): string {
  const when = new Date(at).toLocaleString("pt-BR");
  if (action === "matou" && victimName) {
    return `${when} - ${character} (matou ${victimName})`;
  }
  return `${when} - ${character} (${action})`;
}

export interface MakeLogOptions {
  profileUrl?: string;
  victimName?: string;
  victimProfileUrl?: string;
}

function makeLogEntry(
  character: string,
  action: EnemyLogAction,
  options: MakeLogOptions = {},
): EnemyLogEntry {
  const at = new Date().toISOString();
  logSeq += 1;
  const id = `${Date.now()}-${logSeq}-${character}-${action}`;
  return {
    id,
    at,
    character,
    action,
    line: formatEnemyLogLine(at, character, action, options.victimName),
    profileUrl: options.profileUrl,
    victimName: options.victimName,
    victimProfileUrl: options.victimProfileUrl,
  };
}

export function loadStoredEnemyLogs(): EnemyLogEntry[] {
  try {
    const raw = sessionStorage.getItem(LOG_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as EnemyLogEntry[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveStoredEnemyLogs(entries: EnemyLogEntry[]): void {
  try {
    sessionStorage.setItem(
      LOG_STORAGE_KEY,
      JSON.stringify(entries.slice(0, LOG_MAX)),
    );
  } catch {
    /* quota ou privado */
  }
}

export function mergeEnemyLogs(
  existing: EnemyLogEntry[],
  incoming: EnemyLogEntry[],
): EnemyLogEntry[] {
  if (incoming.length === 0) return existing;
  const merged = [...incoming, ...existing];
  return merged.slice(0, LOG_MAX);
}

export function serverAlertLogToEntry(log: {
  id: number;
  at: string;
  characterName: string;
  action: EnemyLogAction;
  profileUrl: string | null;
  victimName: string | null;
  victimProfileUrl: string | null;
}): EnemyLogEntry {
  return {
    id: `server-${log.id}`,
    at: log.at,
    character: log.characterName,
    action: log.action,
    line: formatEnemyLogLine(
      log.at,
      log.characterName,
      log.action,
      log.victimName ?? undefined,
    ),
    profileUrl: log.profileUrl ?? undefined,
    victimName: log.victimName ?? undefined,
    victimProfileUrl: log.victimProfileUrl ?? undefined,
  };
}

export function mergeLogLists(
  session: EnemyLogEntry[],
  server: EnemyLogEntry[],
): EnemyLogEntry[] {
  const seen = new Set<string>();
  const merged: EnemyLogEntry[] = [];
  const all = [...session, ...server].sort(
    (a, b) => Date.parse(b.at) - Date.parse(a.at),
  );
  for (const e of all) {
    const key = `${e.at}|${e.character}|${e.action}|${e.victimName ?? ""}`;
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(e);
    if (merged.length >= LOG_MAX) break;
  }
  return merged;
}

export { makeLogEntry, LOG_MAX };