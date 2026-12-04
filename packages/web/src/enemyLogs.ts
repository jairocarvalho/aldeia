export type EnemyLogAction = "entrou" | "upou" | "morreu" | "matou";

export interface EnemyLogEntry {
  id: string;
  at: string;
  character: string;
  action: EnemyLogAction;
  line: string;
}

const LOG_STORAGE_KEY = "aldeia-enemy-alert-logs";
const LOG_MAX = 400;

let logSeq = 0;

export function formatEnemyLogLine(
  at: string,
  character: string,
  action: EnemyLogAction,
): string {
  const when = new Date(at).toLocaleString("pt-BR");
  return `${when} - ${character} (${action})`;
}

function makeLogEntry(character: string, action: EnemyLogAction): EnemyLogEntry {
  const at = new Date().toISOString();
  logSeq += 1;
  const id = `${Date.now()}-${logSeq}-${character}-${action}`;
  return {
    id,
    at,
    character,
    action,
    line: formatEnemyLogLine(at, character, action),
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

export { makeLogEntry, LOG_MAX };