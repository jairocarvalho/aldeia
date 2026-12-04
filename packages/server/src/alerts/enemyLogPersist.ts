import type Database from "better-sqlite3";
import type { EnemyPollAlerts } from "../db/enemyMembers.js";
import type { EnemyPzlockEntry } from "../db/enemyPzlock.js";
import type { EnemyMember } from "../enemy/types.js";
import {
  appendEnemyAlertLog,
  pruneEnemyAlertLogs,
} from "../db/enemyAlertLogs.js";

function persistMember(
  db: Database.Database,
  member: EnemyMember,
  action: "entrou" | "upou" | "morreu" | "cacando",
  detail?: string,
): void {
  appendEnemyAlertLog(db, {
    characterName: member.name,
    action,
    detail: detail ?? null,
    profileUrl: member.profileUrl,
  });
}

export function persistEnemyPollAlerts(
  db: Database.Database,
  alerts: EnemyPollAlerts,
): void {
  for (const m of alerts.newlyOnline) {
    persistMember(db, m, "entrou", `Lv ${m.level} · ${m.vocation}`);
  }
  for (const m of alerts.leveledUp) {
    const from = m.previousLevel ?? "?";
    persistMember(db, m, "upou", `${from} → ${m.level}`);
  }
  for (const m of alerts.newlyDied) {
    const before = m.levelBeforeDeath ?? m.level;
    const detail =
      before === m.level
        ? `Level ${m.level}`
        : `${before} → ${m.level}`;
    persistMember(db, m, "morreu", detail);
  }
  for (const m of alerts.newlyHunting) {
    persistMember(db, m, "cacando", `Lv ${m.level} · ${m.vocation}`);
  }
  pruneEnemyAlertLogs(db);
}

export function persistPzlockKills(
  db: Database.Database,
  kills: EnemyPzlockEntry[],
): void {
  for (const k of kills) {
    const lvl =
      k.victimLevel != null ? ` (lv ${k.victimLevel})` : "";
    appendEnemyAlertLog(db, {
      characterName: k.killerName,
      action: "matou",
      detail: `${k.victimName}${lvl} · ${k.world}`,
      profileUrl: k.killerProfileUrl,
      victimName: k.victimName,
      victimProfileUrl: k.victimProfileUrl,
    });
  }
  pruneEnemyAlertLogs(db);
}