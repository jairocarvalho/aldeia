import {
  fetchDeathsSince,
  fetchEnemySharedPollData,
  fetchGuildRoster,
  fetchMagicLevelHighscoresForNames,
} from "../enemy/fetch.js";
import {
  isMageVocation,
  isPaladinVocation,
} from "../combat/sdDamage74.js";
import { AldeiaFetchError } from "../http/aldeiaFetch.js";
import {
  runEnemyMemberMigrations,
  type EnemyPollAlerts,
} from "../db/enemyMembers.js";
import {
  configuredEnemyStatusGuildNames,
  getDb,
  getEnemyHostility,
  getSettings,
  getServerHunting,
  listEnemies,
  guildOnlineCountsForGuilds,
  pruneGuildActivityBuckets,
  recordGuildActivitySamples,
  syncEnemiesFromPoll,
  syncMagicLevelsFromHighscores,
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
  processHostilityFromDeaths,
  pruneHostilityBeforeEpoch,
  runHostilityBackfillInBackground,
  type HostilityGuildContext,
} from "../db/enemyHostility.js";
import {
  emitEnemyHostility,
  emitEnemyPzlock,
  emitEnemyStatus,
  emitServerHunting,
} from "../events.js";
import {
  persistEnemyPollAlerts,
  persistPzlockKills,
} from "../alerts/enemyLogPersist.js";

function emptyAlerts(): EnemyPollAlerts {
  return {
    newlyOnline: [],
    leveledUp: [],
    newlyHunting: [],
    newlyDied: [],
  };
}

function mergeAlerts(
  target: EnemyPollAlerts,
  source: EnemyPollAlerts,
): void {
  target.newlyOnline.push(...source.newlyOnline);
  target.leveledUp.push(...source.leveledUp);
  target.newlyHunting.push(...source.newlyHunting);
  target.newlyDied.push(...source.newlyDied);
}

function configuredGuildNames(settings: ReturnType<typeof getSettings>): string[] {
  const names: string[] = [];
  const seen = new Set<string>();
  for (const raw of [
    settings.enemyGuildName,
    settings.enemyGuildName2,
    settings.enemyGuildName3,
  ]) {
    const g = raw.trim();
    if (!g) continue;
    const key = g.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    names.push(g);
  }
  return names;
}

export async function runEnemyPollCycle(): Promise<void> {
  const settings = getSettings();
  const guildNames = configuredGuildNames(settings);
  if (guildNames.length === 0) {
    emitEnemyStatus(listEnemies());
    emitEnemyPzlock(listActiveEnemyPzlocks(getDb()));
    emitEnemyHostility(getEnemyHostility());
    emitServerHunting(getServerHunting());
    return;
  }

  const statusGuildKeys = new Set(
    configuredEnemyStatusGuildNames(settings).map((g) => g.toLowerCase()),
  );

  const shared = await fetchEnemySharedPollData();
  syncServerHuntingFromPoll(shared.onlinePlayers, shared.powergamers);

  const alerts = emptyAlerts();
  const pollIntervalMs = settings.pollIntervalSeconds * 1000;
  const db = getDb();
  const allPzlockKills: Awaited<
    ReturnType<typeof processEnemyPzlockFromDeaths>
  >["newKills"] = [];
  const mageNames = new Set<string>();
  const paladinNames = new Set<string>();
  const hostilityContexts: HostilityGuildContext[] = [];

  for (const guildName of guildNames) {
    const { world, members } = await fetchGuildRoster(guildName);
    for (const m of members) {
      if (isMageVocation(m.vocation)) mageNames.add(m.name);
      else if (isPaladinVocation(m.vocation)) paladinNames.add(m.name);
    }
    const guildAlerts = syncEnemiesFromPoll(
      guildName,
      members,
      shared.onlinePlayers,
      shared.powergamers,
      world,
    );
    mergeAlerts(alerts, guildAlerts);

    const pzlockAlerts = processEnemyPzlockFromDeaths(
      db,
      shared.deaths,
      members.map((m) => m.name),
      world,
      pollIntervalMs,
    );
    allPzlockKills.push(...pzlockAlerts.newKills);

    if (statusGuildKeys.has(guildName.toLowerCase())) {
      const rosterNames = members.map((m) => m.name);
      processHostilityFromDeaths(
        db,
        shared.deaths,
        guildName,
        rosterNames,
        world,
      );
      hostilityContexts.push({ guildName, world, rosterNames });
    }
  }

  pruneHostilityBeforeEpoch(db);
  runHostilityBackfillInBackground(db, hostilityContexts, (cutoff) =>
    fetchDeathsSince(cutoff, { delayMs: 400 }),
  );

  const mlTargetCount = mageNames.size + paladinNames.size;
  try {
    runEnemyMemberMigrations(db);
    const [fromMages, fromPaladins] = await Promise.all([
      fetchMagicLevelHighscoresForNames(mageNames),
      fetchMagicLevelHighscoresForNames(paladinNames, {
        vocation: "paladin",
      }),
    ]);
    const byName = new Map<string, { name: string; magicLevel: number }>();
    for (const row of [...fromMages, ...fromPaladins]) {
      const key = row.name.trim().toLowerCase();
      if (!byName.has(key)) {
        byName.set(key, { name: row.name, magicLevel: row.magicLevel });
      }
    }
    const magicRows = [...byName.values()];
    syncMagicLevelsFromHighscores(db, magicRows);
    console.log(
      `[enemyPoll] ML sync: mageTargets=${mageNames.size} paladinTargets=${paladinNames.size} found=${magicRows.length}`,
    );
    if (mlTargetCount > 0 && magicRows.length === 0) {
      console.warn(
        "[enemyPoll] ML sync: nenhum nome encontrado no highscore (Cloudflare/cookie ou fora do ranking?)",
      );
    }
  } catch (err) {
    console.error(
      "[enemyPoll] Falha ao sincronizar ML do highscore:",
      err instanceof Error ? err.message : err,
    );
  }

  const enemies = listEnemies();
  recordGuildActivitySamples(
    db,
    guildOnlineCountsForGuilds(enemies, guildNames),
    new Date(),
  );
  pruneGuildActivityBuckets(db, 35);

  const pzlocks = listActiveEnemyPzlocks(db);
  emitEnemyStatus(enemies);
  emitEnemyPzlock(pzlocks);
  emitEnemyHostility(getEnemyHostility());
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
  for (const k of allPzlockKills) {
    notifyEnemyPzlockKill(k, settings);
  }

  persistEnemyPollAlerts(db, alerts);
  persistPzlockKills(db, allPzlockKills);
}

export function isEnemyFetchError(err: unknown): err is AldeiaFetchError {
  return err instanceof AldeiaFetchError;
}