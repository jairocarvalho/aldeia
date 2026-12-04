import type { AppSettings, EnemyMember, EnemyPzlockEntry } from "./api.js";
import { makeLogEntry, type EnemyLogEntry } from "./enemyLogs.js";

function playBrowserBeep(): void {
  try {
    const ctx = new AudioContext();
    const tone = (freq: number, start: number, duration: number) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = "sine";
      o.frequency.value = freq;
      g.gain.value = 0.12;
      o.connect(g);
      g.connect(ctx.destination);
      o.start(ctx.currentTime + start);
      o.stop(ctx.currentTime + start + duration);
    };
    tone(880, 0, 0.18);
    tone(1100, 0.22, 0.22);
    void ctx.close();
  } catch {
    /* autoplay ou contexto indisponível */
  }
}

function showDesktopNotification(
  title: string,
  body: string,
  url?: string,
): void {
  if (typeof Notification === "undefined") return;
  if (Notification.permission !== "granted") return;
  const n = new Notification(title, { body });
  if (url) {
    n.onclick = () => {
      window.open(url, "_blank", "noopener,noreferrer");
      n.close();
    };
  }
}

export function requestEnemyNotificationPermission(): void {
  if (typeof Notification === "undefined") return;
  if (Notification.permission === "default") {
    void Notification.requestPermission();
  }
}

function shouldPlayAlerts(settings: AppSettings | null): settings is AppSettings {
  if (!settings) return false;
  return settings.soundEnabled || settings.desktopNotifyEnabled;
}

function alertEnemy(
  settings: AppSettings,
  title: string,
  message: string,
  profileUrl?: string,
): void {
  if (settings.desktopNotifyEnabled) {
    showDesktopNotification(title, message, profileUrl);
  }
  if (settings.soundEnabled) {
    playBrowserBeep();
  }
}

function collectEnemyListLogEntries(
  previous: Map<string, EnemyMember>,
  current: EnemyMember[],
): EnemyLogEntry[] {
  const logs: EnemyLogEntry[] = [];

  for (const m of current) {
    const p = previous.get(m.name);
    if (!p) continue;

    if (!p.online && m.online) {
      logs.push(makeLogEntry(m.name, "entrou"));
    }

    if (m.level > p.level) {
      logs.push(makeLogEntry(m.name, "upou"));
    }

    if (m.level < p.level) {
      logs.push(makeLogEntry(m.name, "morreu"));
    } else if (
      m.diedAt &&
      m.diedAt !== p.diedAt &&
      m.level === p.level
    ) {
      logs.push(makeLogEntry(m.name, "morreu"));
    }
  }

  return logs;
}

function collectPzlockLogEntries(
  previousIds: Set<number>,
  current: EnemyPzlockEntry[],
): EnemyLogEntry[] {
  const logs: EnemyLogEntry[] = [];
  for (const k of current) {
    if (previousIds.has(k.id)) continue;
    logs.push(makeLogEntry(k.killerName, "matou"));
  }
  return logs;
}

function fireEnemyListAlerts(
  previous: Map<string, EnemyMember>,
  current: EnemyMember[],
  settings: AppSettings,
): void {
  for (const m of current) {
    const p = previous.get(m.name);
    if (!p) continue;

    if (!p.online && m.online) {
      alertEnemy(
        settings,
        `Inimigo online: ${m.name}`,
        `Lv ${m.level} · ${m.vocation}`,
        m.profileUrl,
      );
    }

    if (m.level > p.level) {
      const from = p.level;
      alertEnemy(
        settings,
        `${m.name} upou level`,
        `${from} → ${m.level}`,
        m.profileUrl,
      );
    }

    if (m.level < p.level) {
      const before = m.levelBeforeDeath ?? p.level;
      const body =
        before === m.level
          ? `Level ${m.level}`
          : `${before} → ${m.level}`;
      alertEnemy(settings, `${m.name} morreu`, body, m.profileUrl);
    } else if (
      m.diedAt &&
      m.diedAt !== p.diedAt &&
      m.level === p.level
    ) {
      alertEnemy(
        settings,
        `${m.name} morreu`,
        `Level ${m.level}`,
        m.profileUrl,
      );
    }

    if (m.online && m.hunting && !p.hunting) {
      const gained =
        m.gainedToday != null
          ? ` · +${m.gainedToday.toLocaleString("pt-BR")} XP hoje`
          : "";
      alertEnemy(
        settings,
        `Caçando: ${m.name}`,
        `Lv ${m.level} · ${m.vocation}${gained}`,
        m.profileUrl,
      );
    }
  }
}

/** Compara snapshots, registra logs e dispara alertas (navegador). Ignora o primeiro snapshot. */
export function processEnemyListAlerts(
  previous: Map<string, EnemyMember> | null,
  current: EnemyMember[],
  settings: AppSettings | null,
): { nextMap: Map<string, EnemyMember>; logs: EnemyLogEntry[] } {
  const nextMap = new Map(current.map((m) => [m.name, m]));

  if (!previous) {
    return { nextMap, logs: [] };
  }

  const logs = collectEnemyListLogEntries(previous, current);
  if (shouldPlayAlerts(settings)) {
    fireEnemyListAlerts(previous, current, settings);
  }

  return { nextMap, logs };
}

/** Kill / PZ lock — logs + alertas. Ignora o primeiro snapshot. */
export function processEnemyPzlockAlerts(
  previousIds: Set<number> | null,
  current: EnemyPzlockEntry[],
  settings: AppSettings | null,
): { nextIds: Set<number>; logs: EnemyLogEntry[] } {
  const nextIds = new Set(current.map((k) => k.id));

  if (!previousIds) {
    return { nextIds, logs: [] };
  }

  const logs = collectPzlockLogEntries(previousIds, current);
  if (shouldPlayAlerts(settings)) {
    for (const k of current) {
      if (previousIds.has(k.id)) continue;
      const lvl =
        k.victimLevel != null ? ` (lv ${k.victimLevel})` : "";
      alertEnemy(
        settings!,
        `Pz Lock: ${k.killerName}`,
        `Matou ${k.victimName}${lvl} · ${k.world}`,
        k.killerProfileUrl,
      );
    }
  }

  return { nextIds, logs };
}