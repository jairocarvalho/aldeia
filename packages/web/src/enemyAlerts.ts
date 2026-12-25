import type { AppSettings, EnemyMember, EnemyPzlockEntry } from "./api.js";
import { makeLogEntry, type EnemyLogEntry } from "./enemyLogs.js";

export function enemyMemberMapKey(
  m: Pick<EnemyMember, "guildName" | "name">,
): string {
  const guild = (m.guildName ?? "").trim().toLowerCase();
  return `${guild}\0${m.name.trim().toLowerCase()}`;
}

export type AlertSoundKind =
  | "online"
  | "upou"
  | "morreu"
  | "matou"
  | "cacando"
  | "default";

function playAlertSound(kind: AlertSoundKind): void {
  try {
    const ctx = new AudioContext();
    const tone = (freq: number, start: number, duration: number, gain = 0.11) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = "sine";
      o.frequency.value = freq;
      g.gain.value = gain;
      o.connect(g);
      g.connect(ctx.destination);
      o.start(ctx.currentTime + start);
      o.stop(ctx.currentTime + start + duration);
    };

    switch (kind) {
      case "online":
        tone(660, 0, 0.14);
        tone(880, 0.16, 0.18);
        break;
      case "upou":
        tone(520, 0, 0.12);
        tone(780, 0.14, 0.14);
        tone(1040, 0.3, 0.2);
        break;
      case "morreu":
        tone(440, 0, 0.22);
        tone(320, 0.24, 0.28);
        break;
      case "matou":
        tone(300, 0, 0.08);
        tone(900, 0.1, 0.12);
        tone(1200, 0.22, 0.15);
        break;
      case "cacando":
        tone(740, 0, 0.1);
        tone(740, 0.14, 0.1);
        tone(980, 0.28, 0.14);
        break;
      default:
        tone(880, 0, 0.18);
        tone(1100, 0.22, 0.22);
    }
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
  sound: AlertSoundKind,
  title: string,
  message: string,
  profileUrl?: string,
): void {
  if (settings.desktopNotifyEnabled) {
    showDesktopNotification(title, message, profileUrl);
  }
  if (settings.soundEnabled) {
    playAlertSound(sound);
  }
}

function collectEnemyListLogEntries(
  previous: Map<string, EnemyMember>,
  current: EnemyMember[],
  logHuntingEnabled: boolean,
): EnemyLogEntry[] {
  const logs: EnemyLogEntry[] = [];

  for (const m of current) {
    const p = previous.get(enemyMemberMapKey(m));
    if (!p) continue;

    if (!p.online && m.online) {
      logs.push(makeLogEntry(m.name, "entrou", { profileUrl: m.profileUrl }));
    }

    if (m.level > p.level) {
      logs.push(makeLogEntry(m.name, "upou", { profileUrl: m.profileUrl }));
    }

    if (m.level < p.level) {
      logs.push(makeLogEntry(m.name, "morreu", { profileUrl: m.profileUrl }));
    } else if (
      m.diedAt &&
      m.diedAt !== p.diedAt &&
      m.level === p.level
    ) {
      logs.push(makeLogEntry(m.name, "morreu", { profileUrl: m.profileUrl }));
    }

    if (
      logHuntingEnabled &&
      m.online &&
      m.hunting &&
      !p.hunting
    ) {
      logs.push(makeLogEntry(m.name, "cacando", { profileUrl: m.profileUrl }));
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
    logs.push(
      makeLogEntry(k.killerName, "matou", {
        profileUrl: k.killerProfileUrl,
        victimName: k.victimName,
        victimProfileUrl: k.victimProfileUrl,
      }),
    );
  }
  return logs;
}

function fireEnemyListAlerts(
  previous: Map<string, EnemyMember>,
  current: EnemyMember[],
  settings: AppSettings,
): void {
  for (const m of current) {
    const p = previous.get(enemyMemberMapKey(m));
    if (!p) continue;

    if (!p.online && m.online) {
      alertEnemy(
        settings,
        "online",
        `Inimigo online: ${m.name}`,
        `Lv ${m.level} · ${m.vocation}`,
        m.profileUrl,
      );
    }

    if (m.level > p.level) {
      const from = p.level;
      alertEnemy(
        settings,
        "upou",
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
      alertEnemy(settings, "morreu", `${m.name} morreu`, body, m.profileUrl);
    } else if (
      m.diedAt &&
      m.diedAt !== p.diedAt &&
      m.level === p.level
    ) {
      alertEnemy(
        settings,
        "morreu",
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
        "cacando",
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
  const nextMap = new Map(current.map((m) => [enemyMemberMapKey(m), m]));

  if (!previous) {
    return { nextMap, logs: [] };
  }

  const logHunting = settings?.logHuntingEnabled ?? false;
  const logs = collectEnemyListLogEntries(previous, current, logHunting);
  if (shouldPlayAlerts(settings)) {
    fireEnemyListAlerts(previous, current, settings);
  }

  return { nextMap, logs };
}

/** Kill / Pz lock — logs + alertas. Ignora o primeiro snapshot. */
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
        "matou",
        `Pz Lock: ${k.killerName}`,
        `Matou ${k.victimName}${lvl} · ${k.world}`,
        k.killerProfileUrl,
      );
    }
  }

  return { nextIds, logs };
}