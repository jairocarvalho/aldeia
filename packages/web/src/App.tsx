import { useCallback, useEffect, useRef, useState } from "react";
import {
  api,
  normalizeAppSettings,
  type AppSettings,
  type Match,
  type PollStatus,
  type Rule,
  type EnemyMember,
  type EnemyPzlockEntry,
  BAZAAR_TYPES,
  LEVEL_UP_BADGE_MS,
  ENEMY_PZLOCK_MS,
  TITLE_BAZAAR,
  TITLE_ENEMY_ONLY,
  type UnitKind,
  type BazaarType,
} from "./api";
import {
  processEnemyListAlerts,
  processEnemyPzlockAlerts,
  requestEnemyNotificationPermission,
} from "./enemyAlerts";
import {
  loadStoredEnemyLogs,
  mergeEnemyLogs,
  saveStoredEnemyLogs,
  type EnemyLogEntry,
} from "./enemyLogs";

function formatBrl(n: number): string {
  return n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function formatWhen(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("pt-BR");
}

function formatClock(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function StatusIcon({ children }: { children: React.ReactNode }) {
  return <span className="status-item__icon" aria-hidden>{children}</span>;
}

function StatusItem({
  title,
  value,
  icon,
}: {
  title: string;
  value: string;
  icon: React.ReactNode;
}) {
  return (
    <span className="status-item" title={title}>
      <StatusIcon>{icon}</StatusIcon>
      <span className="status-item__value">{value}</span>
    </span>
  );
}

function usePollProgressPercent(status: PollStatus): number {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 300);
    return () => window.clearInterval(t);
  }, []);

  if (!status.lastPollAt || !status.nextPollAt) return 0;
  const start = Date.parse(status.lastPollAt);
  const end = Date.parse(status.nextPollAt);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) {
    return 0;
  }
  return Math.min(100, Math.max(0, ((now - start) / (end - start)) * 100));
}

function countOnlineVocations(enemies: EnemyMember[]) {
  let knights = 0;
  let paladins = 0;
  let mages = 0;
  for (const e of enemies) {
    if (!e.online) continue;
    const v = e.vocation.toLowerCase();
    if (v.includes("knight")) knights += 1;
    else if (v.includes("paladin")) paladins += 1;
    else if (v.includes("sorcerer") || v.includes("druid")) mages += 1;
  }
  return { knights, paladins, mages };
}

function OnlineVocationStats({ enemies }: { enemies: EnemyMember[] }) {
  const { knights, paladins, mages } = countOnlineVocations(enemies);
  return (
    <div className="vocation-stats" aria-label="Inimigos online por vocação">
      <span className="vocation-stat" title="Knights online">
        <img src="/knights.webp" alt="" className="vocation-stat__icon" />
        <span className="vocation-stat__value">{knights}</span>
      </span>
      <span className="vocation-stat" title="Paladins online">
        <img src="/paladins.webp" alt="" className="vocation-stat__icon" />
        <span className="vocation-stat__value">{paladins}</span>
      </span>
      <span className="vocation-stat" title="Sorcerers e Druids online">
        <img src="/mages.webp" alt="" className="vocation-stat__icon" />
        <span className="vocation-stat__value">{mages}</span>
      </span>
    </div>
  );
}

function EnemyLogsPanel({
  logs,
  onClear,
}: {
  logs: EnemyLogEntry[];
  onClear: () => void;
}) {
  return (
    <>
      <div className="panel-heading-row">
        <p className="muted small enemy-logs__hint">
          Alertas detectados nesta aba (entrou, upou, morreu, matou). Mais
          recentes no topo.
        </p>
        {logs.length > 0 ? (
          <button type="button" className="btn-ghost small" onClick={onClear}>
            Limpar
          </button>
        ) : null}
      </div>
      {logs.length === 0 ? (
        <p className="muted">Nenhum alerta registrado ainda.</p>
      ) : (
        <ul className="enemy-logs">
          {logs.map((entry) => (
            <li key={entry.id}>{entry.line}</li>
          ))}
        </ul>
      )}
    </>
  );
}

function StatusPanelHeading({
  guildName,
  enemies,
}: {
  guildName: string;
  enemies: EnemyMember[];
}) {
  return (
    <div className="panel-heading-row">
      <h2>
        Status
        {guildName ? (
          <span className="muted small">
            {" "}
            · {guildName}
          </span>
        ) : null}
      </h2>
      <OnlineVocationStats enemies={enemies} />
    </div>
  );
}

const UNIT_SUFFIX: Record<UnitKind, string> = {
  per_total: "anúncio",
  per_item: "cada",
  per_1k: "1k",
  per_100_bolts: "100 bolts",
  per_unit: "un.",
};

function unitFromLimitLabel(limitLabel: string): UnitKind {
  const m = limitLabel.match(/\((per_[\w]+)\)/);
  if (m && m[1] in UNIT_SUFFIX) return m[1] as UnitKind;
  return limitLabel.includes("máx. total") ? "per_total" : "per_item";
}

function formatLimitPrice(match: Match): string {
  const unit = unitFromLimitLabel(match.limitLabel);
  const suffix = UNIT_SUFFIX[unit];
  return `${formatBrl(match.limitPrice)} / ${suffix}`;
}

function titleWithCount(pageTitle: string, count: number): string {
  return count > 0 ? `(${count}) ${pageTitle}` : pageTitle;
}

function useDocumentTitle(
  onlyEnemy: boolean,
  matches: Match[],
  enemies: EnemyMember[],
): void {
  const pageTitle = onlyEnemy ? TITLE_ENEMY_ONLY : TITLE_BAZAAR;
  const count = onlyEnemy
    ? enemies.filter((e) => e.online).length
    : matches.length;

  const prevCount = useRef<number | null>(null);
  const blinkTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const stopTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const base = titleWithCount(pageTitle, count);
    const increased =
      prevCount.current !== null && count > prevCount.current && count > 0;
    prevCount.current = count;

    const clearBlink = () => {
      if (blinkTimer.current) clearInterval(blinkTimer.current);
      if (stopTimer.current) clearTimeout(stopTimer.current);
      blinkTimer.current = null;
      stopTimer.current = null;
    };

    clearBlink();

    if (!increased) {
      document.title = base;
      return () => {
        document.title = pageTitle;
      };
    }

    const alert = onlyEnemy
      ? `● ${count} online`
      : `● ${count} match${count !== 1 ? "es" : ""}`;
    let showAlert = true;
    document.title = `${alert} · ${pageTitle}`;
    blinkTimer.current = setInterval(() => {
      showAlert = !showAlert;
      document.title = showAlert ? `${alert} · ${pageTitle}` : base;
    }, 1000);
    stopTimer.current = setTimeout(() => {
      clearBlink();
      document.title = base;
    }, 12_000);

    return () => {
      clearBlink();
      document.title = titleWithCount(pageTitle, count);
    };
  }, [onlyEnemy, matches, enemies, count, pageTitle]);
}

const emptyRuleForm = {
  name: "",
  enabled: true,
  bazaarType: "runes" as BazaarType,
  matchPattern: "",
  useRegex: false,
  maxTotalPrice: "" as string | number,
  maxUnitPrice: "" as string | number,
  unit: "per_item" as UnitKind,
};

function StatusBar({
  status,
  matchCount,
  onlyEnemy,
  enemyOnlineCount,
}: {
  status: PollStatus;
  matchCount: number;
  onlyEnemy: boolean;
  enemyOnlineCount: number;
}) {
  const pollPct = usePollProgressPercent(status);

  return (
    <div className="status-bar-card">
      <div className="status-bar">
      <StatusItem
        title={`Último poll: ${formatWhen(status.lastPollAt)}`}
        value={formatClock(status.lastPollAt)}
        icon={
          <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
            <circle cx="8" cy="8" r="6" />
            <path d="M8 4v4l2.5 1.5" />
          </svg>
        }
      />
      <StatusItem
        title={`Próximo poll: ${formatWhen(status.nextPollAt)}`}
        value={formatClock(status.nextPollAt)}
        icon={
          <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
            <path d="M3 8h8M9 5l3 3-3 3" />
            <path d="M12 4v8" opacity="0.5" />
          </svg>
        }
      />
      <StatusItem
        title="Intervalo entre polls"
        value={`${Math.round(status.currentIntervalMs / 1000)}s`}
        icon={
          <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
            <path d="M4 2v2M12 2v2M3 6h10M4 4h8a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z" />
          </svg>
        }
      />
      {onlyEnemy ? (
        <StatusItem
          title="Inimigos online"
          value={String(enemyOnlineCount)}
          icon={
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
              <circle cx="8" cy="8" r="4" />
              <circle cx="8" cy="8" r="6" opacity="0.45" />
            </svg>
          }
        />
      ) : (
        <StatusItem
          title="Matches ativos"
          value={String(matchCount)}
          icon={
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
              <circle cx="8" cy="8" r="4" />
              <circle cx="8" cy="8" r="6" opacity="0.45" />
            </svg>
          }
        />
      )}
      {status.lastDurationMs != null && (
        <StatusItem
          title="Duração do último fetch"
          value={`${status.lastDurationMs}ms`}
          icon={
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
              <path d="M9 2 4 9h4l-1 5 6-8H9l1-4z" />
            </svg>
          }
        />
      )}
      </div>
      <div
        className="status-bar-progress"
        role="progressbar"
        aria-label="Progresso até o próximo poll"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(pollPct)}
      >
        <div
          className="status-bar-progress__fill"
          style={{ width: `${pollPct}%` }}
        />
      </div>
    </div>
  );
}

function isLevelUpBadgeActive(m: EnemyMember, now = Date.now()): boolean {
  if (!m.leveledUpAt) return false;
  return now - Date.parse(m.leveledUpAt) < LEVEL_UP_BADGE_MS;
}

function isDeathBadgeActive(m: EnemyMember, now = Date.now()): boolean {
  if (!m.diedAt) return false;
  return now - Date.parse(m.diedAt) < LEVEL_UP_BADGE_MS;
}

function formatDeathBadgeText(m: EnemyMember): string {
  const before = m.levelBeforeDeath ?? m.level;
  if (before === m.level) return `Morreu: ${m.level}`;
  return `Morreu: ${before} → ${m.level}`;
}

function formatPzlockRemaining(pzlockUntil: string, now: number): string {
  const ms = Date.parse(pzlockUntil) - now;
  if (ms <= 0) return "0:00";
  const totalSec = Math.ceil(ms / 1000);
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

function EnemyPzlockTable({ pzlocks }: { pzlocks: EnemyPzlockEntry[] }) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const active = pzlocks.filter((p) => Date.parse(p.pzlockUntil) > now);

  if (active.length === 0) {
    return (
      <p className="muted">
        Nenhum inimigo em Pz lock agora. Kills em jogadores (Latest Deaths) da
        guild aparecem aqui por 15 minutos.
      </p>
    );
  }

  return (
    <table>
      <thead>
        <tr>
          <th>Killer (inimigo)</th>
          <th>Vítima</th>
          <th>Level</th>
          <th>World</th>
          <th>Kill</th>
          <th>Restante</th>
        </tr>
      </thead>
      <tbody>
        {active.map((p) => (
          <tr key={p.id}>
            <td>
              <a href={p.killerProfileUrl} target="_blank" rel="noreferrer">
                {p.killerName}
              </a>
              <span className="pill pill-pzlock">Pz lock</span>
            </td>
            <td>
              <a href={p.victimProfileUrl} target="_blank" rel="noreferrer">
                {p.victimName}
              </a>
            </td>
            <td>{p.victimLevel ?? "—"}</td>
            <td className="small">{p.world}</td>
            <td className="small muted">{formatWhen(p.killedAt)}</td>
            <td className="small" title={`Até ${formatWhen(p.pzlockUntil)}`}>
              {formatPzlockRemaining(p.pzlockUntil, now)}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function EnemyStatusTable({
  enemies,
  guildName,
}: {
  enemies: EnemyMember[];
  guildName: string;
}) {
  if (enemies.length === 0) {
    return (
      <p className="muted">
        Nenhum membro carregado ainda. Aguarde o próximo poll ou confira o nome
        da guild em Settings ({guildName || "—"}).
      </p>
    );
  }
  return (
    <table>
      <thead>
        <tr>
          <th>Rank</th>
          <th>Nome</th>
          <th>Vocação</th>
          <th>Level</th>
          <th>Status</th>
          <th>Up / Morreu</th>
        </tr>
      </thead>
      <tbody>
        {enemies.map((m) => {
          const up = isLevelUpBadgeActive(m);
          const died = isDeathBadgeActive(m);
          return (
            <tr
              key={m.name}
              className={m.online ? "row-enemy-online" : undefined}
            >
              <td className="muted small">{m.rank}</td>
              <td>
                <a href={m.profileUrl} target="_blank" rel="noreferrer">
                  {m.name}
                </a>
                {m.title ? (
                  <div className="muted small">{m.title}</div>
                ) : null}
              </td>
              <td className="small">{m.vocation}</td>
              <td>{m.level}</td>
              <td>
                <span className="status-pills">
                  {m.online ? (
                    <span className="pill pill-online">Online</span>
                  ) : (
                    <span className="pill pill-offline">Offline</span>
                  )}
                  {m.online && m.hunting ? (
                    <span
                      className="pill pill-hunting"
                      title={
                        m.gainedToday != null
                          ? `Gained today: ${m.gainedToday.toLocaleString("pt-BR")} XP`
                          : "No ranking powergamers"
                      }
                    >
                      Caçando
                    </span>
                  ) : null}
                </span>
              </td>
              <td>
                {up && m.previousLevel != null ? (
                  <span className="pill pill-levelup">
                    Upou: {m.previousLevel} → {m.level}
                  </span>
                ) : died ? (
                  <span className="pill pill-death">{formatDeathBadgeText(m)}</span>
                ) : (
                  <span className="muted">—</span>
                )}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function MatchesTable({ matches }: { matches: Match[] }) {
  if (matches.length === 0) return null;
  return (
    <table>
      <thead>
        <tr>
          <th>Regra</th>
          <th>Item</th>
          <th>Total</th>
          <th>Preço</th>
          <th>Limite</th>
          <th>Vendedor</th>
          <th></th>
        </tr>
      </thead>
      <tbody>
        {matches.map((m) => (
          <tr key={`${m.ruleId}-${m.listingId}`}>
            <td>
              <div className="cell-rule">
                {m.imageUrl ? (
                  <img
                    src={m.imageUrl}
                    alt=""
                    className="item-sprite"
                    width={32}
                    height={32}
                    loading="lazy"
                    decoding="async"
                  />
                ) : (
                  <span className="item-sprite item-sprite--empty" aria-hidden />
                )}
                <span className="cell-rule__label">{m.ruleName}</span>
              </div>
            </td>
            <td>
              {m.name}
              {m.perUnitText ? (
                <div className="muted small">{m.perUnitText}</div>
              ) : null}
            </td>
            <td>{formatBrl(m.totalPrice)}</td>
            <td>{formatBrl(m.comparedPrice)}</td>
            <td>{formatLimitPrice(m)}</td>
            <td>{m.seller}</td>
            <td>
              <a href={m.url} target="_blank" rel="noreferrer">
                Abrir
              </a>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function formatDeltaMs(ms: number | null): string {
  if (ms == null) return "—";
  if (ms < 60_000) return `${Math.round(ms / 1000)}s`;
  return `${Math.round(ms / 60_000)}min`;
}

function ScanWatchlistEditor({
  watchlist,
  onChange,
  setError,
}: {
  watchlist: import("./api.js").ScanWatchlistEntry[];
  onChange: () => void;
  setError: (m: string | null) => void;
}) {
  const [newName, setNewName] = useState("");
  const [newNote, setNewNote] = useState("");
  const [editingName, setEditingName] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editNote, setEditNote] = useState("");

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await api.createScanWatchlist({
        name: newName.trim(),
        note: newNote.trim() || null,
      });
      setNewName("");
      setNewNote("");
      onChange();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao adicionar");
    }
  }

  function startEdit(entry: import("./api.js").ScanWatchlistEntry) {
    setEditingName(entry.name);
    setEditName(entry.name);
    setEditNote(entry.note ?? "");
  }

  async function saveEdit() {
    if (!editingName) return;
    setError(null);
    try {
      await api.updateScanWatchlist(editingName, {
        newName:
          editName.trim() !== editingName ? editName.trim() : undefined,
        note: editNote.trim() || null,
      });
      setEditingName(null);
      onChange();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao salvar");
    }
  }

  async function remove(name: string) {
    setError(null);
    try {
      await api.deleteScanWatchlist(name);
      if (editingName === name) setEditingName(null);
      onChange();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao remover");
    }
  }

  return (
  <section className="scan-watchlist">
      <h3>Lista extra de monitoramento</h3>
      <p className="muted small">
        Personagens fora da enemy guild que também disparam correlação ao sair
        do whoisonline. A enemy list inteira já é monitorada automaticamente.
      </p>
      <form className="scan-watchlist-form" onSubmit={handleAdd}>
        <label>
          Nome do char
          <input
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Ex.: Fulano"
            required
          />
        </label>
        <label>
          Observação (opcional)
          <input
            value={newNote}
            onChange={(e) => setNewNote(e.target.value)}
            placeholder="Motivo / suspeita"
          />
        </label>
        <button type="submit" disabled={!newName.trim()}>
          Adicionar
        </button>
      </form>
      {watchlist.length === 0 ? (
        <p className="muted small">Nenhum personagem extra cadastrado.</p>
      ) : (
        <table className="table table-compact">
          <thead>
            <tr>
              <th>Personagem</th>
              <th>Observação</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {watchlist.map((entry) =>
              editingName === entry.name ? (
                <tr key={entry.name}>
                  <td>
                    <input
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                    />
                  </td>
                  <td>
                    <input
                      value={editNote}
                      onChange={(e) => setEditNote(e.target.value)}
                    />
                  </td>
                  <td className="scan-actions">
                    <button type="button" onClick={() => void saveEdit()}>
                      Salvar
                    </button>
                    <button
                      type="button"
                      className="btn-ghost"
                      onClick={() => setEditingName(null)}
                    >
                      Cancelar
                    </button>
                  </td>
                </tr>
              ) : (
                <tr key={entry.name}>
                  <td>{entry.name}</td>
                  <td className="muted small">{entry.note ?? "—"}</td>
                  <td className="scan-actions">
                    <button type="button" onClick={() => startEdit(entry)}>
                      Editar
                    </button>
                    <button
                      type="button"
                      className="btn-danger-ghost"
                      onClick={() => void remove(entry.name)}
                    >
                      Remover
                    </button>
                  </td>
                </tr>
              ),
            )}
          </tbody>
        </table>
      )}
    </section>
  );
}

function ScanAltPanel({
  enemies,
  scanEnabled,
  lastPollAt,
  setError,
}: {
  enemies: EnemyMember[];
  scanEnabled: boolean;
  lastPollAt: string | null;
  setError: (m: string | null) => void;
}) {
  const [rows, setRows] = useState<import("./api.js").AltScanCandidate[]>([]);
  const [monitoredCount, setMonitoredCount] = useState(0);
  const [enemyRosterCount, setEnemyRosterCount] = useState(0);
  const [watchlist, setWatchlist] = useState<
    import("./api.js").ScanWatchlistEntry[]
  >([]);
  const world = enemies[0]?.world;

  const load = useCallback(() => {
    if (!scanEnabled) return;
    void api
      .getScanAll(world)
      .then((r) => {
        setRows(r.results);
        setMonitoredCount(r.monitoredCount);
        setEnemyRosterCount(r.enemyRosterCount);
        setWatchlist(r.watchlist);
      })
      .catch(() => {
        setRows([]);
        setMonitoredCount(enemies.length);
        setEnemyRosterCount(enemies.length);
        setWatchlist([]);
      });
  }, [scanEnabled, world, enemies.length]);

  useEffect(() => {
    load();
  }, [load, lastPollAt]);

  if (!scanEnabled) {
    return (
      <p className="muted small">
        Scan desativado — ative em Settings → “Ativar detecção por swap
        whoisonline”.
      </p>
    );
  }

  return (
    <>
      <ScanWatchlistEditor
        watchlist={watchlist}
        onChange={load}
        setError={setError}
      />
      <h3 className="scan-results-title">Correlações detectadas</h3>
      <p className="muted small">
        Monitorando <strong>{monitoredCount}</strong> personagens (
        {enemyRosterCount} da enemy list + {watchlist.length} extras) a cada
        poll (~75s).
      </p>
      {rows.length === 0 ? (
        <p className="muted">
          Nenhum candidato correlacionado ainda — aguarde trocas de personagem
          entre polls.
        </p>
      ) : (
        <table className="table">
          <thead>
            <tr>
              <th>Monitorado</th>
              <th>Possível alt</th>
              <th>Confiança</th>
              <th>Eventos</th>
              <th>Last login × saída</th>
              <th>Último</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((c) => (
              <tr key={`${c.subjectName}-${c.candidateName}`}>
                <td>{c.subjectName}</td>
                <td>
                  <a href={c.profileUrl} target="_blank" rel="noreferrer">
                    {c.candidateName}
                  </a>
                </td>
                <td>{c.confidencePct}%</td>
                <td>{c.incidentCount}</td>
                <td>
                  {c.loginMatchCount > 0
                    ? `Sim (${formatDeltaMs(c.bestLoginDeltaMs)})`
                    : c.bestLoginDeltaMs != null
                      ? formatDeltaMs(c.bestLoginDeltaMs)
                      : "Desconhecido"}
                </td>
                <td className="small muted">
                  {c.lastEventAt ? formatWhen(c.lastEventAt) : "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}

type TabId =
  | "matches"
  | "enemies"
  | "pzlock"
  | "scan"
  | "logs"
  | "rules"
  | "settings";
type EnemyOnlyView = "status" | "pzlock" | "scan" | "logs" | "settings";

function AppTitle({ onlyEnemy }: { onlyEnemy: boolean }) {
  if (onlyEnemy) {
    return (
      <h1 className="app-title">
        <span className="badge badge-brand">A Firma</span>
        <span className="app-title__suffix">Enemy List</span>
      </h1>
    );
  }
  return <h1>{TITLE_BAZAAR}</h1>;
}

function SettingsSection({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="settings-section">
      <header className="settings-section__head">
        <h3>{title}</h3>
        {description ? <p className="muted small">{description}</p> : null}
      </header>
      <div className="settings-section__body">{children}</div>
    </section>
  );
}

function SettingToggle({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <div className="setting-row">
      <div className="setting-row__text">
        <span className="setting-row__label">{label}</span>
        {hint ? <span className="muted small">{hint}</span> : null}
      </div>
      <label className="switch" aria-label={label}>
        <input
          type="checkbox"
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
        />
        <span className="switch__slider" />
      </label>
    </div>
  );
}

function SettingField({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="setting-field">
      <span className="setting-field__label">{label}</span>
      {hint ? <span className="muted small">{hint}</span> : null}
      {children}
    </label>
  );
}

function AppSettingsPanel({
  settings,
  setSettings,
  setTab,
  status,
  imageLib,
  syncingImages,
  setSyncingImages,
  setError,
  setImageLib,
}: {
  settings: AppSettings;
  setSettings: (s: AppSettings) => void;
  setTab: (t: TabId) => void;
  status: PollStatus | null;
  imageLib: { count: number; lastUpdated: string | null } | null;
  syncingImages: boolean;
  setSyncingImages: (v: boolean) => void;
  setError: (m: string | null) => void;
  setImageLib: (v: { count: number; lastUpdated: string | null }) => void;
}) {
  const patch = useCallback(
    (partial: Partial<AppSettings>) => {
      void api
        .patchSettings(partial)
        .then((s) => setSettings(normalizeAppSettings(s.settings)));
    },
    [setSettings],
  );

  const [guildDraft, setGuildDraft] = useState(settings.enemyGuildName);
  const [pollDraft, setPollDraft] = useState(settings.pollIntervalSeconds);
  const [jitterDraft, setJitterDraft] = useState(settings.jitterSeconds);
  const [scanMinDraft, setScanMinDraft] = useState(settings.scanMinConfidence);

  useEffect(() => setGuildDraft(settings.enemyGuildName), [settings.enemyGuildName]);
  useEffect(
    () => setPollDraft(settings.pollIntervalSeconds),
    [settings.pollIntervalSeconds],
  );
  useEffect(() => setJitterDraft(settings.jitterSeconds), [settings.jitterSeconds]);
  useEffect(
    () => setScanMinDraft(settings.scanMinConfidence),
    [settings.scanMinConfidence],
  );

  const pollSummary =
    status?.lastPollAt != null
      ? `Último poll ${formatWhen(status.lastPollAt)}`
      : "Aguardando primeiro poll…";
  const nextPoll =
    status?.nextPollAt != null
      ? ` · próximo ~${formatWhen(status.nextPollAt)}`
      : "";

  return (
    <div className="panel settings-page">
      <header className="settings-page__intro">
        <h2>Settings</h2>
        <p className="muted small">
          Alterações são salvas automaticamente. Mantenha esta aba aberta para
          ouvir alertas da enemy list no navegador.
        </p>
      </header>

      <div
        className={
          status?.lastError
            ? "settings-status settings-status--warn"
            : "settings-status"
        }
      >
        <div>
          <strong>Coleta de dados</strong>
          <p className="muted small">
            {pollSummary}
            {nextPoll}
          </p>
        </div>
        {status?.lastError ? (
          <span className="settings-status__badge">Erro no último poll</span>
        ) : (
          <span className="settings-status__badge settings-status__badge--ok">
            OK
          </span>
        )}
      </div>
      {status?.lastError ? (
        <p className="alert alert-warn">{status.lastError}</p>
      ) : null}

      <SettingsSection
        title="Guild inimiga"
        description="Nome exato da guild no site Aldeia (whoisonline e roster)."
      >
        <SettingField
          label="Nome da guild"
          hint="Pressione Tab ou clique fora para salvar."
        >
          <input
            className="settings-input"
            type="text"
            value={guildDraft}
            onChange={(e) => setGuildDraft(e.target.value)}
            onBlur={() => {
              const trimmed = guildDraft.trim();
              if (trimmed && trimmed !== settings.enemyGuildName) {
                patch({ enemyGuildName: trimmed });
              }
            }}
            placeholder="Exercito Vermelho"
          />
        </SettingField>
      </SettingsSection>

      <SettingsSection
        title="Alertas — enemy list"
        description="Online, level up, morte (level caiu), kill com Pz lock e tag Caçando — neste navegador com a página aberta."
      >
        <SettingToggle
          label="Som"
          hint="Beep curto quando algo importante mudar."
          checked={settings.soundEnabled}
          onChange={(v) => patch({ soundEnabled: v })}
        />
        <SettingToggle
          label="Notificação do sistema"
          hint="O navegador pode pedir permissão na primeira vez."
          checked={settings.desktopNotifyEnabled}
          onChange={(v) => {
            if (v) requestEnemyNotificationPermission();
            patch({ desktopNotifyEnabled: v });
          }}
        />
      </SettingsSection>

      <SettingsSection
        title="Scan de alts"
        description="Correlaciona saída/entrada no whoisonline. Lista extra na aba Scan."
      >
        <SettingToggle
          label="Ativar scan automático"
          checked={settings.scanEnabled ?? true}
          onChange={(v) => patch({ scanEnabled: v })}
        />
        <SettingField
          label="Confiança mínima na tabela (%)"
          hint="Oculta pares abaixo deste valor na aba Scan."
        >
          <input
            className="settings-input settings-input--narrow"
            type="number"
            min={0}
            max={100}
            value={scanMinDraft}
            onChange={(e) => setScanMinDraft(Number(e.target.value))}
            onBlur={() => {
              const n = Math.min(100, Math.max(0, scanMinDraft));
              if (n !== settings.scanMinConfidence) {
                patch({ scanMinConfidence: n });
              }
            }}
          />
        </SettingField>
      </SettingsSection>

      <SettingsSection
        title="Frequência de atualização"
        description="Intervalo entre consultas ao site (+ variação aleatória para parecer menos robótico)."
      >
        <div className="settings-grid-2">
          <SettingField label="Intervalo (segundos)" hint="Mín. 30, máx. 600">
            <input
              className="settings-input"
              type="number"
              min={30}
              max={600}
              value={pollDraft}
              onChange={(e) => setPollDraft(Number(e.target.value))}
              onBlur={() => {
                const n = Math.min(600, Math.max(30, pollDraft));
                if (n !== settings.pollIntervalSeconds) {
                  patch({ pollIntervalSeconds: n });
                }
              }}
            />
          </SettingField>
          <SettingField label="Jitter ± (segundos)" hint="0 a 120">
            <input
              className="settings-input"
              type="number"
              min={0}
              max={120}
              value={jitterDraft}
              onChange={(e) => setJitterDraft(Number(e.target.value))}
              onBlur={() => {
                const n = Math.min(120, Math.max(0, jitterDraft));
                if (n !== settings.jitterSeconds) {
                  patch({ jitterSeconds: n });
                }
              }}
            />
          </SettingField>
        </div>
      </SettingsSection>

      {!settings.onlyEnemyList ? (
        <SettingsSection
          title="Trade Bazaar"
          description="Ícones dos itens nas regras de match."
        >
          <p className="muted small">
            {imageLib
              ? `${imageLib.count} itens na biblioteca${
                  imageLib.lastUpdated
                    ? ` · atualizado ${formatWhen(imageLib.lastUpdated)}`
                    : ""
                }`
              : "Carregando biblioteca…"}
          </p>
          <button
            type="button"
            disabled={syncingImages}
            onClick={() => {
              setSyncingImages(true);
              void api
                .syncImageLibrary()
                .then((r) => {
                  setImageLib({
                    count: r.libraryCount,
                    lastUpdated: new Date().toISOString(),
                  });
                })
                .catch((err) =>
                  setError(
                    err instanceof Error ? err.message : "Sync de imagens falhou",
                  ),
                )
                .finally(() => setSyncingImages(false));
            }}
          >
            {syncingImages
              ? "Varrendo trade…"
              : "Atualizar ícones do bazaar"}
          </button>
        </SettingsSection>
      ) : null}

      <SettingsSection
        title="Interface"
        description="Modo focado só na lista de inimigos, sem abas de trade."
      >
        <SettingToggle
          label="Somente Enemy list"
          hint="Esconde Matches e Regras do Trade Bazaar."
          checked={settings.onlyEnemyList}
          onChange={(v) => {
            patch({ onlyEnemyList: v });
            if (v) setTab("enemies");
          }}
        />
      </SettingsSection>
    </div>
  );
}

export function App() {
  const [tab, setTab] = useState<TabId>("enemies");
  const [matches, setMatches] = useState<Match[]>([]);
  const [enemies, setEnemies] = useState<EnemyMember[]>([]);
  const [rules, setRules] = useState<Rule[]>([]);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [status, setStatus] = useState<PollStatus | null>(null);
  const [form, setForm] = useState(emptyRuleForm);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [imageLib, setImageLib] = useState<{
    count: number;
    lastUpdated: string | null;
  } | null>(null);
  const [syncingImages, setSyncingImages] = useState(false);
  const [enemyOnlyView, setEnemyOnlyView] = useState<EnemyOnlyView>("status");
  const [alertLogs, setAlertLogs] = useState<EnemyLogEntry[]>(() =>
    loadStoredEnemyLogs(),
  );
  const [pzlocks, setPzlocks] = useState<EnemyPzlockEntry[]>([]);
  const enemiesSnapshotRef = useRef<Map<string, EnemyMember> | null>(null);
  const pzlockIdsRef = useRef<Set<number> | null>(null);

  const onlyEnemy = settings?.onlyEnemyList ?? true;
  const scanEnabled = settings?.scanEnabled ?? true;
  const enemyOnlineCount = enemies.filter((e) => e.online).length;
  const pzlockCount = pzlocks.filter(
    (p) => Date.parse(p.pzlockUntil) > Date.now(),
  ).length;
  useDocumentTitle(onlyEnemy, matches, enemies);

  const settingsPanel = settings ? (
    <AppSettingsPanel
      settings={settings}
      setSettings={setSettings}
      setTab={setTab}
      status={status}
      imageLib={imageLib}
      syncingImages={syncingImages}
      setSyncingImages={setSyncingImages}
      setError={setError}
      setImageLib={setImageLib}
    />
  ) : (
    <div className="panel settings-page">
      <p className="muted">Carregando configurações…</p>
    </div>
  );

  const refreshRules = useCallback(async () => {
    const { rules: r } = await api.getRules();
    setRules(r);
  }, []);

  useEffect(() => {
    if (onlyEnemy) {
      setTab((t) => (t === "matches" || t === "rules" ? "enemies" : t));
      return;
    }
    void refreshRules();
    void api.getMatches().then((m) => setMatches(m.matches));
    void api.getImageLibraryStats().then(setImageLib);
  }, [onlyEnemy, refreshRules]);

  useEffect(() => {
    void api
      .getSettings()
      .then((s) => setSettings(normalizeAppSettings(s.settings)));
    void api.getStatus().then((s) => {
      setStatus(s.status);
      setSettings(normalizeAppSettings(s.settings));
    });
    void api.getEnemies().then((e) => setEnemies(e.enemies));
    void api.getEnemyPzlocks().then((p) => setPzlocks(p.pzlocks));

    const es = new EventSource("/api/events");
    es.onmessage = (ev) => {
      try {
        const data = JSON.parse(ev.data) as
          | { type: "matches"; matches: Match[] }
          | { type: "status"; status: PollStatus }
          | { type: "settings"; settings: AppSettings }
          | { type: "enemyStatus"; enemies: EnemyMember[] }
          | { type: "enemyPzlock"; pzlocks: EnemyPzlockEntry[] };
        if (data.type === "matches") setMatches(data.matches);
        if (data.type === "status") setStatus(data.status);
        if (data.type === "settings")
          setSettings(normalizeAppSettings(data.settings));
        if (data.type === "enemyStatus") setEnemies(data.enemies);
        if (data.type === "enemyPzlock") setPzlocks(data.pzlocks);
      } catch {
        /* heartbeat */
      }
    };
    es.onerror = () =>
      setError("Conexão SSE perdida — recarregue se não atualizar.");
    return () => es.close();
  }, [refreshRules]);

  useEffect(() => {
    if (settings?.desktopNotifyEnabled) {
      requestEnemyNotificationPermission();
    }
  }, [settings?.desktopNotifyEnabled]);

  const appendAlertLogs = useCallback((incoming: EnemyLogEntry[]) => {
    if (incoming.length === 0) return;
    setAlertLogs((prev) => {
      const next = mergeEnemyLogs(prev, incoming);
      saveStoredEnemyLogs(next);
      return next;
    });
  }, []);

  const clearAlertLogs = useCallback(() => {
    setAlertLogs([]);
    saveStoredEnemyLogs([]);
  }, []);

  useEffect(() => {
    if (!settings) return;
    const alertSettings =
      settings.soundEnabled || settings.desktopNotifyEnabled ? settings : null;
    const { nextMap, logs } = processEnemyListAlerts(
      enemiesSnapshotRef.current,
      enemies,
      alertSettings,
    );
    enemiesSnapshotRef.current = nextMap;
    appendAlertLogs(logs);
  }, [enemies, settings, appendAlertLogs]);

  useEffect(() => {
    if (!settings) return;
    const alertSettings =
      settings.soundEnabled || settings.desktopNotifyEnabled ? settings : null;
    const { nextIds, logs } = processEnemyPzlockAlerts(
      pzlockIdsRef.current,
      pzlocks,
      alertSettings,
    );
    pzlockIdsRef.current = nextIds;
    appendAlertLogs(logs);
  }, [pzlocks, settings, appendAlertLogs]);

  async function saveRule(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const body = {
      name: form.name.trim(),
      enabled: form.enabled,
      bazaarType: form.bazaarType,
      matchPattern: form.matchPattern.trim(),
      useRegex: form.useRegex,
      maxTotalPrice:
        form.maxTotalPrice === "" ? null : Number(form.maxTotalPrice),
      maxUnitPrice:
        form.maxUnitPrice === "" ? null : Number(form.maxUnitPrice),
      unit: form.unit,
    };
    try {
      if (editingId) {
        await api.updateRule(editingId, body);
      } else {
        await api.createRule(body);
      }
      setForm(emptyRuleForm);
      setEditingId(null);
      await refreshRules();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao salvar regra");
    }
  }

  function startEdit(rule: Rule) {
    setEditingId(rule.id);
    setForm({
      name: rule.name,
      enabled: rule.enabled,
      bazaarType: rule.bazaarType,
      matchPattern: rule.matchPattern,
      useRegex: rule.useRegex,
      maxTotalPrice: rule.maxTotalPrice ?? "",
      maxUnitPrice: rule.maxUnitPrice ?? "",
      unit: rule.unit,
    });
    if (!onlyEnemy) setTab("rules");
  }

  const tabItems: { id: TabId; label: string }[] = [
    { id: "matches", label: "Matches ativos" },
    { id: "enemies", label: "Status" },
    { id: "pzlock", label: "Pz Lock" },
    { id: "scan", label: "Scan" },
    { id: "logs", label: "Logs" },
    { id: "rules", label: "Regras" },
    { id: "settings", label: "Settings" },
  ];

  return (
    <div className="app">
      <header className="header">
        <AppTitle onlyEnemy={onlyEnemy} />
        {status && (
          <StatusBar
            status={status}
            matchCount={matches.length}
            onlyEnemy={onlyEnemy}
            enemyOnlineCount={enemyOnlineCount}
          />
        )}
      </header>

      {onlyEnemy ? (
        <nav className="tabs">
          {(
            [
              ["status", "Status"],
              ["pzlock", "Pz Lock"],
              ["scan", "Scan"],
              ["logs", "Logs"],
              ["settings", "Settings"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={enemyOnlyView === id ? "tab active" : "tab"}
              onClick={() => setEnemyOnlyView(id)}
            >
              {label}
              {id === "status" && enemyOnlineCount > 0 ? (
                <span className="badge">{enemyOnlineCount}</span>
              ) : null}
              {id === "pzlock" && pzlockCount > 0 ? (
                <span className="badge">{pzlockCount}</span>
              ) : null}
            </button>
          ))}
        </nav>
      ) : (
        <nav className="tabs">
          {tabItems.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              className={tab === id ? "tab active" : "tab"}
              onClick={() => setTab(id)}
            >
              {label}
              {id === "matches" && matches.length > 0 ? (
                <span className="badge">{matches.length}</span>
              ) : null}
              {id === "enemies" && enemyOnlineCount > 0 ? (
                <span className="badge">{enemyOnlineCount}</span>
              ) : null}
              {id === "pzlock" && pzlockCount > 0 ? (
                <span className="badge">{pzlockCount}</span>
              ) : null}
            </button>
          ))}
        </nav>
      )}

      {error ? <div className="alert alert-error">{error}</div> : null}

      {!onlyEnemy && tab === "matches" && (
        <section className="panel">
          <h2>Oportunidades</h2>
          {matches.length === 0 ? (
            <p className="muted">
              Nenhum match no último ciclo. Ajuste as regras ou aguarde.
            </p>
          ) : null}
          <MatchesTable matches={matches} />
        </section>
      )}

      {onlyEnemy && enemyOnlyView === "status" && (
        <section className="panel">
          <StatusPanelHeading
            guildName={settings?.enemyGuildName ?? ""}
            enemies={enemies}
          />
          <EnemyStatusTable
            enemies={enemies}
            guildName={settings?.enemyGuildName ?? ""}
          />
        </section>
      )}

      {onlyEnemy && enemyOnlyView === "pzlock" && (
        <section className="panel">
          <h2>
            Pz Lock
            <span className="muted small">
              {" "}
              · {Math.round(ENEMY_PZLOCK_MS / 60_000)} min após kill em jogador
            </span>
          </h2>
          <p className="muted small">
            Fonte:{" "}
            <a href="https://aldeiaonline.com/deaths.php" target="_blank" rel="noreferrer">
              Latest Deaths
            </a>
            . Só kills feitas por membros da guild (perfil do killer no site).
          </p>
          <EnemyPzlockTable pzlocks={pzlocks} />
        </section>
      )}

      {onlyEnemy && enemyOnlyView === "scan" && (
        <section className="panel">
          <h2>Scan</h2>
          <ScanAltPanel
            enemies={enemies}
            scanEnabled={scanEnabled}
            lastPollAt={status?.lastPollAt ?? null}
            setError={setError}
          />
        </section>
      )}

      {onlyEnemy && enemyOnlyView === "logs" && (
        <section className="panel">
          <h2>Logs</h2>
          <EnemyLogsPanel logs={alertLogs} onClear={clearAlertLogs} />
        </section>
      )}

      {onlyEnemy && enemyOnlyView === "settings" && settingsPanel}

      {!onlyEnemy && tab === "enemies" && (
        <section className="panel">
          <StatusPanelHeading
            guildName={settings?.enemyGuildName ?? ""}
            enemies={enemies}
          />
          <EnemyStatusTable
            enemies={enemies}
            guildName={settings?.enemyGuildName ?? ""}
          />
        </section>
      )}

      {!onlyEnemy && tab === "pzlock" && (
        <section className="panel">
          <h2>
            Pz Lock
            <span className="muted small">
              {" "}
              · {Math.round(ENEMY_PZLOCK_MS / 60_000)} min após kill em jogador
            </span>
          </h2>
          <p className="muted small">
            Fonte:{" "}
            <a href="https://aldeiaonline.com/deaths.php" target="_blank" rel="noreferrer">
              Latest Deaths
            </a>
            . Só kills feitas por membros da guild (perfil do killer no site).
          </p>
          <EnemyPzlockTable pzlocks={pzlocks} />
        </section>
      )}

      {!onlyEnemy && tab === "scan" && (
        <section className="panel">
          <h2>Scan</h2>
          <ScanAltPanel
            enemies={enemies}
            scanEnabled={scanEnabled}
            lastPollAt={status?.lastPollAt ?? null}
            setError={setError}
          />
        </section>
      )}

      {!onlyEnemy && tab === "rules" && (
        <section className="panel grid-2">
          <div>
            <h2>Regras ({rules.length})</h2>
            <ul className="rule-list">
              {rules.map((r) => (
                <li key={r.id} className={r.enabled ? "" : "disabled"}>
                  <div>
                    <strong>{r.name}</strong>
                    <span className="muted">
                      {" "}
                      · {r.bazaarType} · “{r.matchPattern}”
                    </span>
                  </div>
                  <div className="limits muted small">
                    {r.maxTotalPrice != null
                      ? `total ≤ ${formatBrl(r.maxTotalPrice)}`
                      : null}
                    {r.maxUnitPrice != null
                      ? ` · unit ≤ ${formatBrl(r.maxUnitPrice)} (${r.unit})`
                      : null}
                  </div>
                  <div className="row-actions">
                    <button type="button" onClick={() => startEdit(r)}>
                      Editar
                    </button>
                    <button
                      type="button"
                      className="danger"
                      onClick={() =>
                        void api.deleteRule(r.id).then(refreshRules)
                      }
                    >
                      Excluir
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </div>

          <form className="rule-form" onSubmit={(e) => void saveRule(e)}>
            <h2>{editingId ? "Editar regra" : "Nova regra"}</h2>
            <label>
              Nome
              <input
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                required
              />
            </label>
            <label>
              Categoria no site
              <select
                value={form.bazaarType}
                onChange={(e) =>
                  setForm({
                    ...form,
                    bazaarType: e.target.value as BazaarType,
                  })
                }
              >
                {BAZAAR_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Texto no nome do item
              <input
                value={form.matchPattern}
                onChange={(e) =>
                  setForm({ ...form, matchPattern: e.target.value })
                }
                placeholder="ex.: sudden death, platinum coin"
                required
              />
            </label>
            <label className="checkbox">
              <input
                type="checkbox"
                checked={form.useRegex}
                onChange={(e) =>
                  setForm({ ...form, useRegex: e.target.checked })
                }
              />
              Usar regex
            </label>
            <label>
              Preço máximo total (R$)
              <input
                type="number"
                step="0.01"
                min="0"
                value={form.maxTotalPrice}
                onChange={(e) =>
                  setForm({ ...form, maxTotalPrice: e.target.value })
                }
                placeholder="opcional"
              />
            </label>
            <label>
              Preço máximo unitário (R$)
              <input
                type="number"
                step="0.01"
                min="0"
                value={form.maxUnitPrice}
                onChange={(e) =>
                  setForm({ ...form, maxUnitPrice: e.target.value })
                }
                placeholder="opcional"
              />
            </label>
            <label>
              Tipo de unidade
              <select
                value={form.unit}
                onChange={(e) =>
                  setForm({ ...form, unit: e.target.value as UnitKind })
                }
              >
                <option value="per_total">Preço total do anúncio</option>
                <option value="per_1k">Por 1k (gold)</option>
                <option value="per_item">Por rune / vial / item</option>
                <option value="per_100_bolts">Por 100 bolts</option>
                <option value="per_unit">Qualquer linha unitária</option>
              </select>
            </label>
            <label className="checkbox">
              <input
                type="checkbox"
                checked={form.enabled}
                onChange={(e) =>
                  setForm({ ...form, enabled: e.target.checked })
                }
              />
              Regra ativa
            </label>
            <div className="form-actions">
              <button type="submit">
                {editingId ? "Salvar" : "Adicionar"}
              </button>
              {editingId ? (
                <button
                  type="button"
                  onClick={() => {
                    setEditingId(null);
                    setForm(emptyRuleForm);
                  }}
                >
                  Cancelar
                </button>
              ) : null}
            </div>
          </form>
        </section>
      )}

      {!onlyEnemy && tab === "logs" && (
        <section className="panel">
          <h2>Logs</h2>
          <EnemyLogsPanel logs={alertLogs} onClear={clearAlertLogs} />
        </section>
      )}

      {!onlyEnemy && tab === "settings" ? settingsPanel : null}
    </div>
  );
}