import {
  logDedupeKey,
  mergeLogLists,
  mergeEnemyLogs,
  type EnemyLogEntry,
} from "./enemyLogs.js";

function assert(cond: boolean, msg: string): void {
  if (!cond) throw new Error(msg);
}

const base: EnemyLogEntry = {
  id: "client-1",
  at: "2026-12-04T20:42:01.123Z",
  character: "Emed",
  action: "entrou",
  line: "",
};

const serverTwin: EnemyLogEntry = {
  ...base,
  id: "server-99",
  at: "2026-12-04T20:42:01.891Z",
};

assert(
  logDedupeKey(base) === logDedupeKey(serverTwin),
  "mesmo segundo deve ter mesma chave",
);

const merged = mergeLogLists([base], [serverTwin]);
assert(merged.length === 1, "sessão+servidor no mesmo evento = 1 linha");
assert(merged[0]!.id.startsWith("server-"), "preferir entrada do servidor");

const doubled = mergeEnemyLogs([], [base, { ...base, id: "client-2" }]);
assert(doubled.length === 1, "append duplicado na sessão = 1 linha");

console.log("enemyLogs.test ok");