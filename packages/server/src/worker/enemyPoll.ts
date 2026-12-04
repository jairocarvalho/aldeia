import { fetchEnemySnapshot } from "../enemy/fetch.js";
import { AldeiaFetchError } from "../http/aldeiaFetch.js";
import {
  getDb,
  getSettings,
  listEnemies,
  syncEnemiesFromPoll,
} from "../db/index.js";
import { processScanPoll } from "../scan/processScanPoll.js";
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
import { emitEnemyPzlock, emitEnemyStatus } from "../events.js";

export async function runEnemyPollCycle(): Promise<void> {
  const settings = getSettings();
  const guildName = settings.enemyGuildName.trim();
  if (!guildName) {
    emitEnemyStatus(listEnemies());
    emitEnemyPzlock(listActiveEnemyPzlocks(getDb()));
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

  if (settings.scanEnabled) {
    processScanPoll(getDb(), {
      world,
      observedAt: new Date().toISOString(),
      roster: members,
      onlinePlayers,
      pollIntervalMs: settings.pollIntervalSeconds * 1000,
      enqueueProfiles: true,
    });
  }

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
}

export function isEnemyFetchError(err: unknown): err is AldeiaFetchError {
  return err instanceof AldeiaFetchError;
}