import type Database from "better-sqlite3";

export type ServerEnemyLogAction =
  | "entrou"
  | "upou"
  | "morreu"
  | "matou"
  | "cacando";

export interface EnemyAlertLogRow {
  id: number;
  at: string;
  characterName: string;
  action: ServerEnemyLogAction;
  detail: string | null;
  profileUrl: string | null;
  victimName: string | null;
  victimProfileUrl: string | null;
}

export function runEnemyAlertLogMigrations(db: Database.Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS enemy_alert_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      at TEXT NOT NULL,
      character_name TEXT NOT NULL,
      action TEXT NOT NULL,
      detail TEXT,
      profile_url TEXT,
      victim_name TEXT,
      victim_profile_url TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_enemy_alert_logs_at ON enemy_alert_logs (at DESC);
  `);
}

export interface AppendEnemyAlertLogInput {
  characterName: string;
  action: ServerEnemyLogAction;
  detail?: string | null;
  profileUrl?: string | null;
  victimName?: string | null;
  victimProfileUrl?: string | null;
  at?: string;
}

export function appendEnemyAlertLog(
  db: Database.Database,
  input: AppendEnemyAlertLogInput,
): void {
  db.prepare(
    `INSERT INTO enemy_alert_logs (
      at, character_name, action, detail, profile_url, victim_name, victim_profile_url
    ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    input.at ?? new Date().toISOString(),
    input.characterName,
    input.action,
    input.detail ?? null,
    input.profileUrl ?? null,
    input.victimName ?? null,
    input.victimProfileUrl ?? null,
  );
}

export function listEnemyAlertLogs(
  db: Database.Database,
  limit = 200,
): EnemyAlertLogRow[] {
  const rows = db
    .prepare(
      `SELECT id, at, character_name, action, detail, profile_url, victim_name, victim_profile_url
       FROM enemy_alert_logs
       ORDER BY id DESC
       LIMIT ?`,
    )
    .all(limit) as Record<string, unknown>[];

  return rows.map((row) => ({
    id: row.id as number,
    at: row.at as string,
    characterName: row.character_name as string,
    action: row.action as ServerEnemyLogAction,
    detail: (row.detail as string | null) ?? null,
    profileUrl: (row.profile_url as string | null) ?? null,
    victimName: (row.victim_name as string | null) ?? null,
    victimProfileUrl: (row.victim_profile_url as string | null) ?? null,
  }));
}

export function pruneEnemyAlertLogs(
  db: Database.Database,
  keep = 2000,
): void {
  db.prepare(
    `DELETE FROM enemy_alert_logs WHERE id NOT IN (
      SELECT id FROM enemy_alert_logs ORDER BY id DESC LIMIT ?
    )`,
  ).run(keep);
}