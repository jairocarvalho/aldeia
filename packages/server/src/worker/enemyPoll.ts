import { fetchEnemySnapshot } from "../enemy/fetch.js";
import { AldeiaFetchError } from "../http/aldeiaFetch.js";
import {
  getDb,
  getSettings,
  listEnemies,
  syncEnemiesFromPoll,
} from "../db/index.js";
import { processScanPoll } from "../scan/processScanPoll.js";
import { notifyEnemyLevelUp, notifyEnemyOnline } from "../alerts/desktop.js";
import { emitEnemyStatus } from "../events.js";

export async function runEnemyPollCycle(): Promise<void> {
  const settings = getSettings();
  const guildName = settings.enemyGuildName.trim();
  if (!guildName) {
    emitEnemyStatus(listEnemies());
    return;
  }

  const { world, members, onlinePlayers, powergamers } =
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

  const enemies = listEnemies();
  emitEnemyStatus(enemies);

  for (const m of alerts.newlyOnline) {
    notifyEnemyOnline(m, settings);
  }
  for (const m of alerts.leveledUp) {
    notifyEnemyLevelUp(m, settings);
  }
}

export function isEnemyFetchError(err: unknown): err is AldeiaFetchError {
  return err instanceof AldeiaFetchError;
}