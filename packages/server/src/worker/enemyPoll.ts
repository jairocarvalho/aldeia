import { fetchEnemySnapshot } from "../enemy/fetch.js";
import { AldeiaFetchError } from "../http/aldeiaFetch.js";
import {
  getDb,
  getSettings,
  getServerHunting,
  listEnemies,
  syncEnemiesFromPoll,
  syncServerHuntingFromPoll,
} from "../db/index.js";
import {
  notifyEnemyDeath,
  notifyEnemyHunting,
  notifyEnemyLevelUp,
  notifyEnemyOnline,
  notifyEnemyPzlockKill,
} from "../alerts/desktop.js";
import {
  listActiveEnemyPzlocks,
  processEnemyPzlockFromDeaths,
} from "../db/enemyPzlock.js";
import {
  emitEnemyPzlock,
  emitEnemyStatus,
  emitServerHunting,
} from "../events.js";
import {
  persistEnemyPollAlerts,
  persistPzlockKills,
} from "../alerts/enemyLogPersist.js";

export async function runEnemyPollCycle(): Promise<void> {
  const settings = getSettings();
  const guildName = settings.enemyGuildName.trim();
  if (!guildName) {
    emitEnemyStatus(listEnemies());
    emitEnemyPzlock(listActiveEnemyPzlocks(getDb()));
    emitServerHunting(getServerHunting());
    return;
  }

  const { world, members, onlinePlayers, powergamers, deaths } =
    await fetchEnemySnapshot(guildName);
  const alerts = syncEnemiesFromPoll(
    members,
    onlinePlayers,
    powergamers,
    world,
  );
  syncServerHuntingFromPoll(onlinePlayers, powergamers);

  const pzlockAlerts = processEnemyPzlockFromDeaths(
    getDb(),
    deaths,
    members.map((m) => m.name),
    world,
    settings.pollIntervalSeconds * 1000,
  );
  const pzlocks = listActiveEnemyPzlocks(getDb());

  const enemies = listEnemies();
  emitEnemyStatus(enemies);
  emitEnemyPzlock(pzlocks);
  emitServerHunting(getServerHunting());

  for (const m of alerts.newlyOnline) {
    notifyEnemyOnline(m, settings);
  }
  for (const m of alerts.leveledUp) {
    notifyEnemyLevelUp(m, settings);
  }
  for (const m of alerts.newlyHunting) {
    notifyEnemyHunting(m, settings);
  }
  for (const m of alerts.newlyDied) {
    notifyEnemyDeath(m, settings);
  }
  for (const k of pzlockAlerts.newKills) {
    notifyEnemyPzlockKill(k, settings);
  }

  const db = getDb();
  persistEnemyPollAlerts(db, alerts);
  persistPzlockKills(db, pzlockAlerts.newKills);
}

export function isEnemyFetchError(err: unknown): err is AldeiaFetchError {
  return err instanceof AldeiaFetchError;
}