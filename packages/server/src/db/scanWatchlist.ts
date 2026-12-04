import type Database from "better-sqlite3";
import { normalizeCharacterName } from "./enemyMembers.js";

export function runScanWatchlistMigrations(database: Database.Database): void {
  database.exec(`
    CREATE TABLE IF NOT EXISTS scan_watchlist (
      name TEXT PRIMARY KEY,
      note TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);
}

export interface ScanWatchlistEntry {
  name: string;
  note: string | null;
  createdAt: string;
  updatedAt: string;
}

function rowToEntry(row: Record<string, unknown>): ScanWatchlistEntry {
  return {
    name: row.name as string,
    note: (row.note as string | null) ?? null,
    createdAt: row.created_at as string,
    updatedAt: row.updated_at as string,
  };
}

export function listScanWatchlist(db: Database.Database): ScanWatchlistEntry[] {
  const rows = db
    .prepare(
      "SELECT * FROM scan_watchlist ORDER BY name COLLATE NOCASE ASC",
    )
    .all() as Record<string, unknown>[];
  return rows.map(rowToEntry);
}

export function listScanWatchlistNames(db: Database.Database): string[] {
  return listScanWatchlist(db).map((e) => e.name);
}

export function getScanWatchlistEntry(
  db: Database.Database,
  name: string,
): ScanWatchlistEntry | null {
  const row = db
    .prepare("SELECT * FROM scan_watchlist WHERE lower(name) = lower(?)")
    .get(name) as Record<string, unknown> | undefined;
  return row ? rowToEntry(row) : null;
}

function renameScanSubjectInScores(
  db: Database.Database,
  oldName: string,
  newName: string,
): void {
  const rows = db
    .prepare(
      "SELECT * FROM alt_scores WHERE lower(subject_name) = lower(?)",
    )
    .all(oldName) as Record<string, unknown>[];

  for (const row of rows) {
    const candidate = row.candidate_name as string;
    const world = row.world as string;
    const existing = db
      .prepare(
        `SELECT total_weight, incident_count FROM alt_scores
         WHERE lower(subject_name) = lower(?) AND lower(candidate_name) = lower(?) AND world = ?`,
      )
      .get(newName, candidate, world) as
      | { total_weight: number; incident_count: number }
      | undefined;

    if (existing) {
      db.prepare(
        `UPDATE alt_scores SET
          incident_count = incident_count + ?,
          total_weight = total_weight + ?
         WHERE lower(subject_name) = lower(?) AND lower(candidate_name) = lower(?) AND world = ?`,
      ).run(
        row.incident_count,
        row.total_weight,
        newName,
        candidate,
        world,
      );
      db.prepare(
        `DELETE FROM alt_scores WHERE lower(subject_name) = lower(?) AND lower(candidate_name) = lower(?) AND world = ?`,
      ).run(oldName, candidate, world);
    } else {
      db.prepare(
        `UPDATE alt_scores SET subject_name = ? WHERE lower(subject_name) = lower(?) AND lower(candidate_name) = lower(?) AND world = ?`,
      ).run(newName, oldName, candidate, world);
    }
  }

  db.prepare(
    "UPDATE alt_swap_events SET subject_name = ? WHERE lower(subject_name) = lower(?)",
  ).run(newName, oldName);
}

export function createScanWatchlistEntry(
  db: Database.Database,
  name: string,
  note: string | null,
): ScanWatchlistEntry {
  const trimmed = name.trim();
  if (!trimmed) throw new Error("Nome do personagem é obrigatório");

  const rosterCollision = db
    .prepare(
      "SELECT name FROM enemy_members WHERE lower(name) = lower(?) LIMIT 1",
    )
    .get(trimmed) as { name: string } | undefined;
  if (rosterCollision) {
    throw new Error(
      `${trimmed} já está na enemy list (monitorado automaticamente)`,
    );
  }

  const existing = getScanWatchlistEntry(db, trimmed);
  if (existing) throw new Error("Personagem já está na lista extra");

  db.prepare(
    `INSERT INTO scan_watchlist (name, note, updated_at) VALUES (?, ?, datetime('now'))`,
  ).run(trimmed, note?.trim() || null);

  return getScanWatchlistEntry(db, trimmed)!;
}

export function updateScanWatchlistEntry(
  db: Database.Database,
  currentName: string,
  updates: { newName?: string; note?: string | null },
): ScanWatchlistEntry {
  const entry = getScanWatchlistEntry(db, currentName);
  if (!entry) throw new Error("Personagem não encontrado na lista extra");

  let targetName = entry.name;
  if (updates.newName !== undefined) {
    const next = updates.newName.trim();
    if (!next) throw new Error("Nome do personagem é obrigatório");
    if (
      normalizeCharacterName(next) !== normalizeCharacterName(entry.name)
    ) {
      if (getScanWatchlistEntry(db, next)) {
        throw new Error("Já existe outro personagem com esse nome");
      }
      const tx = db.transaction(() => {
        renameScanSubjectInScores(db, entry.name, next);
        db.prepare("DELETE FROM scan_watchlist WHERE lower(name) = lower(?)").run(
          entry.name,
        );
        db.prepare(
          `INSERT INTO scan_watchlist (name, note, created_at, updated_at)
           VALUES (?, ?, ?, datetime('now'))`,
        ).run(next, updates.note ?? entry.note, entry.createdAt);
      });
      tx();
      targetName = next;
    }
  }

  if (updates.note !== undefined && targetName === entry.name) {
    db.prepare(
      `UPDATE scan_watchlist SET note = ?, updated_at = datetime('now') WHERE lower(name) = lower(?)`,
    ).run(updates.note?.trim() || null, entry.name);
  } else if (
    updates.note !== undefined &&
    targetName !== entry.name &&
    updates.newName !== undefined
  ) {
    db.prepare(
      `UPDATE scan_watchlist SET note = ?, updated_at = datetime('now') WHERE lower(name) = lower(?)`,
    ).run(updates.note?.trim() || null, targetName);
  }

  return getScanWatchlistEntry(db, targetName)!;
}

export function deleteScanWatchlistEntry(
  db: Database.Database,
  name: string,
): boolean {
  const r = db
    .prepare("DELETE FROM scan_watchlist WHERE lower(name) = lower(?)")
    .run(name);
  return r.changes > 0;
}

export function mergeMonitoredSubjectNames(
  rosterNames: string[],
  watchlistNames: string[],
): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const n of [...rosterNames, ...watchlistNames]) {
    const key = normalizeCharacterName(n);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(n.trim());
  }
  return out;
}