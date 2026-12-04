import notifier from "node-notifier";
import { execFile } from "node:child_process";
import type { MatchResult } from "../rules/types.js";
import type { AppSettings } from "../db/index.js";
import type { EnemyMember } from "../enemy/types.js";
import type { EnemyPzlockEntry } from "../db/enemyPzlock.js";

function playWindowsBeep(): void {
  if (process.platform === "win32") {
    execFile(
      "powershell",
      [
        "-NoProfile",
        "-Command",
        "[console]::beep(880,200); [console]::beep(1100,250)",
      ],
      { windowsHide: true },
      () => {},
    );
  }
}

export function notifyMatch(match: MatchResult, settings: AppSettings): void {
  if (!settings.desktopNotifyEnabled) return;

  const title = `Aldeia: ${match.ruleName}`;
  const price =
    match.perUnitText != null
      ? `R$ ${match.comparedPrice.toFixed(2)} (${match.perUnitText})`
      : `R$ ${match.totalPrice.toFixed(2)}`;
  const message = `${match.name}\n${price} · ${match.seller}`;

  notifier.notify({
    title,
    message,
    open: match.url,
    timeout: 10,
    sound: false,
    wait: false,
  });

  if (settings.soundEnabled) {
    playWindowsBeep();
  }
}

export function notifyEnemyOnline(
  member: EnemyMember,
  settings: AppSettings,
): void {
  if (settings.desktopNotifyEnabled) {
    notifier.notify({
      title: `Inimigo online: ${member.name}`,
      message: `Lv ${member.level} · ${member.vocation}`,
      open: member.profileUrl,
      timeout: 10,
      sound: false,
      wait: false,
    });
  }

  if (settings.soundEnabled) playWindowsBeep();
}

export function notifyEnemyLevelUp(
  member: EnemyMember,
  settings: AppSettings,
): void {
  const from = member.previousLevel ?? "?";
  if (settings.desktopNotifyEnabled) {
    notifier.notify({
      title: `${member.name} upou level`,
      message: `${from} → ${member.level}`,
      open: member.profileUrl,
      timeout: 12,
      sound: false,
      wait: false,
    });
  }

  if (settings.soundEnabled) playWindowsBeep();
}

export function notifyEnemyDeath(
  member: EnemyMember,
  settings: AppSettings,
): void {
  const before = member.levelBeforeDeath ?? member.level;
  const message =
    before === member.level
      ? `Level ${member.level}`
      : `${before} → ${member.level}`;
  if (settings.desktopNotifyEnabled) {
    notifier.notify({
      title: `${member.name} morreu`,
      message,
      open: member.profileUrl,
      timeout: 12,
      sound: false,
      wait: false,
    });
  }

  if (settings.soundEnabled) playWindowsBeep();
}

export function notifyEnemyPzlockKill(
  kill: EnemyPzlockEntry,
  settings: AppSettings,
): void {
  const lvl =
    kill.victimLevel != null ? ` (lv ${kill.victimLevel})` : "";
  if (settings.desktopNotifyEnabled) {
    notifier.notify({
      title: `Pz Lock: ${kill.killerName}`,
      message: `Matou ${kill.victimName}${lvl} · ${kill.world}`,
      open: kill.killerProfileUrl,
      timeout: 12,
      sound: false,
      wait: false,
    });
  }

  if (settings.soundEnabled) playWindowsBeep();
}

export function notifyEnemyHunting(
  member: EnemyMember,
  settings: AppSettings,
): void {
  const gained =
    member.gainedToday != null
      ? ` · +${member.gainedToday.toLocaleString("pt-BR")} XP hoje`
      : "";
  if (settings.desktopNotifyEnabled) {
    notifier.notify({
      title: `Caçando: ${member.name}`,
      message: `Lv ${member.level} · ${member.vocation}${gained}`,
      open: member.profileUrl,
      timeout: 10,
      sound: false,
      wait: false,
    });
  }

  if (settings.soundEnabled) playWindowsBeep();
}