import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  api,
  normalizeAppSettings,
  type AppSettings,
  type Match,
  type PollStatus,
  type ServerHuntingStats,
  type ServerOnlinePlayer,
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
  mergeLogLists,
  logDedupeKey,
  formatEnemyLogActionLabel,
  saveStoredEnemyLogs,
  serverAlertLogToEntry,
  enemyProfileUrl,
  type EnemyLogEntry,
} from "./enemyLogs";
import {
  computeSdDamage74OnPlayer,
  isDruidVocation,
  isPaladinVocation,
  isSorcererVocation,
  PALADIN_SD_MIN_MAGIC_LEVEL,
  qualifiesForDamageTab,
} from "./sdDamage74.js";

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

function TabIconGlobe() {
  return (
    <svg
      className="tab-icon"
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <circle cx="12" cy="12" r="10" />
      <path d="M2 12h20" />
      <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
    </svg>
  );
}

function TabIconGear() {
  return (
    <svg
      className="tab-icon"
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <circle cx="12" cy="12" r="3" />
      <path d="M12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
    </svg>
  );
}

function tabIconProps() {
  return {
    className: "tab-icon",
    width: 16,
    height: 16,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 2,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true as const,
  };
}

/** Roster / guild inimiga */
function TabIconUsers() {
  return (
    <svg {...tabIconProps()}>
      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
      <path d="M16 3.13a4 4 0 0 1 0 7.75" />
    </svg>
  );
}

/** SD / dano PvP */
function TabIconZap() {
  return (
    <svg {...tabIconProps()}>
      <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
    </svg>
  );
}

/** Atividade por período */
function TabIconActivity() {
  return (
    <svg {...tabIconProps()}>
      <path d="M18 20V10" />
      <path d="M12 20V4" />
      <path d="M6 20v-6" />
    </svg>
  );
}

/** Scan de personagens (watchlist) */
function TabIconSearch() {
  return (
    <svg {...tabIconProps()}>
      <circle cx="11" cy="11" r="8" />
      <path d="m21 21-4.3-4.3" />
    </svg>
  );
}

/** Alertas persistidos */
function TabIconScroll() {
  return (
    <svg {...tabIconProps()}>
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <path d="M14 2v6h6" />
      <path d="M8 13h8" />
      <path d="M8 17h8" />
    </svg>
  );
}

/** Pz lock / kills PvP */
function TabIconShield() {
  return (
    <svg {...tabIconProps()}>
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
    </svg>
  );
}

/** Bazaar matches */
function TabIconTag() {
  return (
    <svg {...tabIconProps()}>
      <path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z" />
      <circle cx="7" cy="7" r="1" />
    </svg>
  );
}

/** Regras do bazaar */
function TabIconSliders() {
  return (
    <svg {...tabIconProps()}>
      <path d="M4 21v-7" />
      <path d="M4 10V3" />
      <path d="M12 21v-9" />
      <path d="M12 8V3" />
      <path d="M20 21v-5" />
      <path d="M20 12V3" />
      <path d="M2 14h4" />
      <path d="M10 8h4" />
      <path d="M18 16h4" />
    </svg>
  );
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

const VOCATION_SPRITE_URLS = {
  druid: "https://wiki.aldeiaonline.com/_wiki/sprites/2273.png?v=73",
  sorcerer: "https://wiki.aldeiaonline.com/_wiki/sprites/2268.png?v=73",
  paladin: "https://wiki.aldeiaonline.com/_wiki/sprites/2455.png?v=73",
  knight: "https://wiki.aldeiaonline.com/_wiki/sprites/2432.png?v=73",
} as const;

function vocationSpriteUrl(vocation: string): string | null {
  const v = vocation.toLowerCase();
  if (v.includes("druid")) return VOCATION_SPRITE_URLS.druid;
  if (v.includes("sorcerer")) return VOCATION_SPRITE_URLS.sorcerer;
  if (v.includes("paladin")) return VOCATION_SPRITE_URLS.paladin;
  if (v.includes("knight")) return VOCATION_SPRITE_URLS.knight;
  return null;
}

function guildPageHref(guildName: string): string {
  return `https://aldeiaonline.com/guilds.php?name=${encodeURIComponent(guildName)}&world=all`;
}

function pushUniqueGuild(cols: string[], seen: Set<string>, raw: string): void {
  const g = raw.trim();
  if (!g) return;
  const key = g.toLowerCase();
  if (seen.has(key)) return;
  seen.add(key);
  cols.push(g);
}

function configuredEnemyStatusGuilds(settings: AppSettings | null): string[] {
  const seen = new Set<string>();
  const cols: string[] = [];
  pushUniqueGuild(cols, seen, settings?.enemyGuildName ?? "");
  pushUniqueGuild(cols, seen, settings?.enemyGuildName2 ?? "");
  return cols;
}

function guildUsesGlobalServerScan(
  guildName: string,
  settings: AppSettings | null,
): boolean {
  const g2 = settings?.enemyGuildName2?.trim();
  if (!g2) return false;
  return guildName.trim().toLowerCase() === g2.toLowerCase();
}

/** Server Scan (aba Scan) usa sempre este world no whoisonline. */
const SERVER_SCAN_WORLD = "Trimera";

function pickScanResultList(r: {
  results: AltScanCandidate[];
  historicalResults?: AltScanCandidate[];
}): AltScanCandidate[] {
  return r.results.length > 0 ? r.results : (r.historicalResults ?? r.results);
}

function filterScanRowsByQuery(
  rows: AltScanCandidate[],
  query: string,
): AltScanCandidate[] {
  const q = query.trim().toLowerCase();
  if (!q) return rows;
  return rows.filter(
    (c) =>
      c.subjectName.toLowerCase().includes(q) ||
      c.candidateName.toLowerCase().includes(q),
  );
}

function configuredDamageGuilds(settings: AppSettings | null): string[] {
  const seen = new Set<string>();
  const cols: string[] = [];
  pushUniqueGuild(cols, seen, settings?.enemyGuildName ?? "");
  pushUniqueGuild(cols, seen, settings?.enemyGuildName2 ?? "");
  pushUniqueGuild(cols, seen, settings?.enemyGuildName3 ?? "");
  return cols;
}

function enemiesForGuild(
  enemies: EnemyMember[],
  guildName: string,
): EnemyMember[] {
  const key = guildName.toLowerCase();
  return enemies.filter((m) => (m.guildName ?? "").toLowerCase() === key);
}

type VocationBucket = "knight" | "paladin" | "mage";

function vocationBucket(vocation: string): VocationBucket | null {
  const v = vocation.toLowerCase();
  if (v.includes("knight")) return "knight";
  if (v.includes("paladin")) return "paladin";
  if (v.includes("sorcerer") || v.includes("druid")) return "mage";
  return null;
}

function matchesVocationFilter(
  vocation: string,
  active: ReadonlySet<VocationBucket>,
): boolean {
  if (active.size === 0) return true;
  const bucket = vocationBucket(vocation);
  return bucket !== null && active.has(bucket);
}

function toggleVocationInSet(
  prev: ReadonlySet<VocationBucket>,
  bucket: VocationBucket,
): Set<VocationBucket> {
  const next = new Set(prev);
  if (next.has(bucket)) next.delete(bucket);
  else next.add(bucket);
  return next;
}

function countOnlineVocations(
  members: { online: boolean; vocation: string }[],
) {
  let knights = 0;
  let paladins = 0;
  let mages = 0;
  for (const e of members) {
    if (!e.online) continue;
    const bucket = vocationBucket(e.vocation);
    if (bucket === "knight") knights += 1;
    else if (bucket === "paladin") paladins += 1;
    else if (bucket === "mage") mages += 1;
  }
  return { knights, paladins, mages };
}

const VOCATION_STAT_ITEMS: {
  bucket: VocationBucket;
  title: string;
  icon: string;
}[] = [
  { bucket: "knight", title: "Knights online", icon: "/knights.webp" },
  { bucket: "paladin", title: "Paladins online", icon: "/paladins.webp" },
  {
    bucket: "mage",
    title: "Sorcerers e Druids online",
    icon: "/mages.webp",
  },
];

function OnlineVocationStats({
  members,
  activeBuckets,
  onToggle,
}: {
  members: { online: boolean; vocation: string }[];
  activeBuckets?: ReadonlySet<VocationBucket>;
  onToggle?: (bucket: VocationBucket) => void;
}) {
  const { knights, paladins, mages } = countOnlineVocations(members);
  const counts: Record<VocationBucket, number> = {
    knight: knights,
    paladin: paladins,
    mage: mages,
  };
  const active = activeBuckets ?? new Set<VocationBucket>();
  const interactive = Boolean(onToggle);

  return (
    <div className="vocation-stats" aria-label="Inimigos online por vocação">
      {VOCATION_STAT_ITEMS.map(({ bucket, title, icon }) => {
        const pressed = active.has(bucket);
        const className = [
          "vocation-stat",
          pressed ? "vocation-stat--active" : "",
        ]
          .filter(Boolean)
          .join(" ");
        const content = (
          <>
            <img src={icon} alt="" className="vocation-stat__icon" />
            <span className="vocation-stat__value">{counts[bucket]}</span>
          </>
        );
        if (interactive && onToggle) {
          return (
            <button
              key={bucket}
              type="button"
              className={className}
              title={`${title} — clique para filtrar`}
              aria-pressed={pressed}
              onClick={() => onToggle(bucket)}
            >
              {content}
            </button>
          );
        }
        return (
          <span key={bucket} className={className} title={title}>
            {content}
          </span>
        );
      })}
    </div>
  );
}

function LogIconArrowUp() {
  return (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M8 12V4M8 4l-3 3M8 4l3 3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function LogIconArrowDown() {
  return (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M8 4v8M8 12l-3-3M8 12l3-3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function EnemyLogRow({ entry }: { entry: EnemyLogEntry }) {
  const when = new Date(entry.at).toLocaleString("pt-BR");
  const href = entry.profileUrl ?? enemyProfileUrl(entry.character);
  const actionMod =
    entry.action === "upou"
      ? "enemy-log-action--up"
      : entry.action === "morreu"
        ? "enemy-log-action--down"
        : "";

  const victimHref =
    entry.victimName != null
      ? (entry.victimProfileUrl ?? enemyProfileUrl(entry.victimName))
      : null;

  return (
    <li className="enemy-log-row">
      <span className="enemy-log-when">{when}</span>
      <span className="enemy-log-sep"> — </span>
      <a href={href} target="_blank" rel="noreferrer" className="enemy-log-name">
        {entry.character}
      </a>{" "}
      <span className={`enemy-log-action ${actionMod}`.trim()}>
        {entry.action === "upou" ? <LogIconArrowUp /> : null}
        {entry.action === "morreu" ? <LogIconArrowDown /> : null}
        {entry.action === "matou" && entry.victimName && victimHref ? (
          <span>
            (matou{" "}
            <a href={victimHref} target="_blank" rel="noreferrer">
              {entry.victimName}
            </a>
            )
          </span>
        ) : (
          <span>{formatEnemyLogActionLabel(entry.action)}</span>
        )}
      </span>
    </li>
  );
}

function EnemyLogsPanel({
  logs,
  onClear,
}: {
  logs: EnemyLogEntry[];
  onClear: () => void;
}) {
  const [serverLogs, setServerLogs] = useState<EnemyLogEntry[]>([]);

  useEffect(() => {
    void api
      .getEnemyServerLogs(200)
      .then((r) =>
        setServerLogs(r.logs.map((row) => serverAlertLogToEntry(row))),
      )
      .catch(() => setServerLogs([]));
  }, [logs.length]);

  const displayLogs = useMemo(
    () => mergeLogLists(logs, serverLogs),
    [logs, serverLogs],
  );

  return (
    <div className="enemy-logs-panel">
      <div className="panel-heading-row">
        <p className="muted small enemy-logs__hint">
          Alertas detectados nesta aba (entrou, upou, morreu, matou, caçando). Mais
          recentes no topo.
        </p>
        {displayLogs.length > 0 ? (
          <button type="button" className="btn-ghost small" onClick={onClear}>
            Limpar sessão
          </button>
        ) : null}
      </div>
      <p className="muted small">
        Mescla logs desta aba (sessão) com histórico do servidor (últimos polls).
      </p>
      {displayLogs.length === 0 ? (
        <p className="muted">Nenhum alerta registrado ainda.</p>
      ) : (
        <ul className="enemy-logs">
          {displayLogs.map((entry) => (
            <EnemyLogRow key={logDedupeKey(entry)} entry={entry} />
          ))}
        </ul>
      )}
    </div>
  );
}

function StatusPanelHeading({
  guildName,
  enemies,
  activeBuckets,
  onVocationToggle,
}: {
  guildName: string;
  enemies: EnemyMember[];
  activeBuckets: ReadonlySet<VocationBucket>;
  onVocationToggle: (bucket: VocationBucket) => void;
}) {
  const online = enemies.filter((e) => e.online && e.inRoster !== false).length;
  const rosterSize = enemies.filter((e) => e.inRoster !== false).length;

  return (
    <div className="panel-heading-row">
      <h2>
        Enemy Status
        {guildName ? (
          <span className="muted small">
            {" "}
            · {guildName}
          </span>
        ) : null}
      </h2>
      <div className="status-heading-right">
        <span className="status-online-ratio" title="Inimigos online no roster">
          <strong>{online}</strong>
          <span className="muted">/{rosterSize || enemies.length} online</span>
        </span>
        <OnlineVocationStats
          members={enemies}
          activeBuckets={activeBuckets}
          onToggle={onVocationToggle}
        />
      </div>
    </div>
  );
}

function GuildStatusHeading({
  guildName,
  enemies,
  activeBuckets,
  onVocationToggle,
}: {
  guildName: string;
  enemies: EnemyMember[];
  activeBuckets: ReadonlySet<VocationBucket>;
  onVocationToggle: (bucket: VocationBucket) => void;
}) {
  const online = enemies.filter((e) => e.online && e.inRoster !== false).length;
  const rosterSize = enemies.filter((e) => e.inRoster !== false).length;

  return (
    <div className="panel-heading-row panel-heading-row--guild">
      <h3 className="guild-status-title">
        <a href={guildPageHref(guildName)} target="_blank" rel="noreferrer">
          {guildName}
        </a>
      </h3>
      <div className="status-heading-right">
        <span className="status-online-ratio" title="Inimigos online no roster">
          <strong>{online}</strong>
          <span className="muted">/{rosterSize || enemies.length} online</span>
        </span>
        <OnlineVocationStats
          members={enemies}
          activeBuckets={activeBuckets}
          onToggle={onVocationToggle}
        />
      </div>
    </div>
  );
}

function EnemyStatusPanel({
  enemies,
  settings,
  vocationFilter,
  pzlocks,
  onVocationToggle,
}: {
  enemies: EnemyMember[];
  settings: AppSettings | null;
  vocationFilter: ReadonlySet<VocationBucket>;
  pzlocks: EnemyPzlockEntry[];
  onVocationToggle: (bucket: VocationBucket) => void;
}) {
  const guildColumns = configuredEnemyStatusGuilds(settings);
  const primaryGuild = guildColumns[0] ?? "";
  const dual = guildColumns.length > 1;

  if (dual) {
    return (
      <>
        <h2 className="enemy-status-page-title">Enemy Status</h2>
        <div className="grid-2 enemy-status-grid">
          {guildColumns.map((guildName) => {
            const list = enemiesForGuild(enemies, guildName);
            return (
              <div key={guildName} className="enemy-guild-column">
                <GuildStatusHeading
                  guildName={guildName}
                  enemies={list}
                  activeBuckets={vocationFilter}
                  onVocationToggle={onVocationToggle}
                />
                <EnemyStatusTable
                  enemies={list}
                  guildName={guildName}
                  vocationFilter={vocationFilter}
                  pzlocks={pzlocks}
                />
              </div>
            );
          })}
        </div>
      </>
    );
  }

  return (
    <>
      <StatusPanelHeading
        guildName={primaryGuild}
        enemies={enemies}
        activeBuckets={vocationFilter}
        onVocationToggle={onVocationToggle}
      />
      <EnemyStatusTable
        enemies={enemies}
        guildName={primaryGuild}
        vocationFilter={vocationFilter}
        pzlocks={pzlocks}
      />
    </>
  );
}

function formatSdNumber(n: number): string {
  return n.toLocaleString("pt-BR", { maximumFractionDigits: 0 });
}

function formatSdRange(min: number, max: number): string {
  return `${formatSdNumber(min)}–${formatSdNumber(max)}`;
}

type MageDamageRow = {
  member: EnemyMember;
  damage: { min: number; max: number; avg: number } | null;
};

function rosterDamageMembers(members: EnemyMember[]): EnemyMember[] {
  return members
    .filter(
      (m) =>
        m.inRoster !== false &&
        qualifiesForDamageTab({
          vocation: m.vocation,
          magicLevel: m.magicLevel,
        }),
    )
    .sort((a, b) => {
      if (a.online !== b.online) return a.online ? -1 : 1;
      return b.level - a.level;
    });
}

function buildMageDamageRows(members: EnemyMember[]): {
  rows: MageDamageRow[];
  totals: { min: number; max: number; avg: number };
  onlineTotals: { min: number; max: number; avg: number };
  missingMl: number;
  sorcerers: number;
  druids: number;
  paladins: number;
} {
  const mages = rosterDamageMembers(members);
  let totalMin = 0;
  let totalMax = 0;
  let totalAvg = 0;
  let onlineMin = 0;
  let onlineMax = 0;
  let onlineAvg = 0;
  let missingMl = 0;
  let sorcerers = 0;
  let druids = 0;
  let paladins = 0;
  const rows: MageDamageRow[] = mages.map((member) => {
    if (isSorcererVocation(member.vocation)) sorcerers += 1;
    else if (isDruidVocation(member.vocation)) druids += 1;
    else if (isPaladinVocation(member.vocation)) paladins += 1;
    const ml = member.magicLevel;
    if (ml == null) {
      missingMl += 1;
      return { member, damage: null };
    }
    const damage = computeSdDamage74OnPlayer(member.level, ml);
    totalMin += damage.min;
    totalMax += damage.max;
    totalAvg += damage.avg;
    if (member.online) {
      onlineMin += damage.min;
      onlineMax += damage.max;
      onlineAvg += damage.avg;
    }
    return { member, damage };
  });
  return {
    rows,
    totals: { min: totalMin, max: totalMax, avg: totalAvg },
    onlineTotals: { min: onlineMin, max: onlineMax, avg: onlineAvg },
    missingMl,
    sorcerers,
    druids,
    paladins,
  };
}

function DamageGuildColumn({
  guildName,
  members,
}: {
  guildName: string;
  members: EnemyMember[];
}) {
  const {
    rows,
    totals,
    onlineTotals,
    missingMl,
    sorcerers,
    druids,
    paladins,
  } = buildMageDamageRows(members);

  return (
    <div className="damage-guild-column">
      <h3 className="guild-status-title damage-guild-title">
        <a href={guildPageHref(guildName)} target="_blank" rel="noreferrer">
          {guildName}
        </a>
      </h3>
      {rows.length === 0 ? (
        <p className="muted small">
          Nenhum sorcerer/druid/paladin (ML≥{PALADIN_SD_MIN_MAGIC_LEVEL}) no
          roster.
        </p>
      ) : (
        <>
          <p className="muted small damage-mage-count">
            {sorcerers} MS · {druids} ED · {paladins} RP · {rows.length} SD
          </p>
          <div className="damage-guild-totals damage-guild-totals--above">
            <div className="damage-guild-totals__title">
              Total SD (só com ML)
            </div>
            <dl className="damage-guild-totals__grid">
              <div>
                <dt>Mín</dt>
                <dd>{formatSdNumber(totals.min)}</dd>
              </div>
              <div>
                <dt>Médio</dt>
                <dd>{formatSdNumber(Math.round(totals.avg))}</dd>
              </div>
              <div>
                <dt>Máx</dt>
                <dd>{formatSdNumber(totals.max)}</dd>
              </div>
            </dl>
            {missingMl > 0 ? (
              <p className="muted small damage-missing-ml">
                {missingMl} mage(s) sem ML no highscore — fora dos totais.
              </p>
            ) : null}
          </div>
          <div className="damage-guild-totals damage-guild-totals--above damage-guild-totals--online">
            <div className="damage-guild-totals__title">Online</div>
            <dl className="damage-guild-totals__grid">
              <div>
                <dt>Mín</dt>
                <dd>{formatSdNumber(onlineTotals.min)}</dd>
              </div>
              <div>
                <dt>Médio</dt>
                <dd>{formatSdNumber(Math.round(onlineTotals.avg))}</dd>
              </div>
              <div>
                <dt>Máx</dt>
                <dd>{formatSdNumber(onlineTotals.max)}</dd>
              </div>
            </dl>
          </div>
          <table className="table table-compact damage-table">
          <thead>
            <tr>
              <th>Nome</th>
              <th className="th-level">Lv</th>
              <th className="th-level">ML</th>
              <th title="Dano SD em jogador (50% do monstro, 7.4)">
                SD (min/max)
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ member, damage }) => {
              const vocSprite = vocationSpriteUrl(member.vocation);
              return (
                <tr
                  key={`${member.guildName}:${member.name}`}
                  className={member.online ? "row-enemy-online" : undefined}
                >
                  <td className="enemy-status-name">
                    <span className="enemy-status-name-line">
                      <a
                        href={member.profileUrl}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {member.name}
                      </a>
                      {vocSprite ? (
                        <img
                          src={vocSprite}
                          alt=""
                          title={member.vocation}
                          className="vocation-cell-icon enemy-status-name__icon"
                          width={17}
                          height={17}
                        />
                      ) : null}
                    </span>
                  </td>
                  <td className="th-level">{member.level}</td>
                  <td className="th-level">
                    {member.magicLevel != null ? (
                      member.magicLevel
                    ) : (
                      <span
                        className="muted"
                        title="Não encontrado no ranking Magic Level (highscores)"
                      >
                        —
                      </span>
                    )}
                  </td>
                  <td className="damage-sd-cell">
                    {damage ? (
                      formatSdRange(damage.min, damage.max)
                    ) : (
                      <span className="muted">—</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        </>
      )}
    </div>
  );
}

function DamagePanel({
  enemies,
  settings,
}: {
  enemies: EnemyMember[];
  settings: AppSettings | null;
}) {
  const guilds = configuredDamageGuilds(settings);

  return (
    <>
      <h2>Damage</h2>
      <p className="muted small damage-intro">
        Dano SD PvP estimado (Tibia 7.4): base 130–170 × (ML×3 + Lv×2) / 100,
        com 50% do dano contra monstro. ML via highscores:{" "}
        <a
          href="https://aldeiaonline.com/highscores.php?world=all&type=8&vocation=all&perpage=100"
          target="_blank"
          rel="noreferrer"
        >
          todas vocações
        </a>{" "}
        (mages) e{" "}
        <a
          href="https://aldeiaonline.com/highscores.php?world=all&type=8&vocation=paladin&perpage=100"
          target="_blank"
          rel="noreferrer"
        >
          paladins
        </a>
        . Sorcerers/druids no roster; paladins só com ML ≥
        {PALADIN_SD_MIN_MAGIC_LEVEL}.
      </p>
      {guilds.length === 0 ? (
        <p className="muted">Configure as guilds em Settings.</p>
      ) : (
        <div className="grid-3 damage-grid">
          {guilds.map((guildName) => (
            <DamageGuildColumn
              key={guildName}
              guildName={guildName}
              members={enemiesForGuild(enemies, guildName)}
            />
          ))}
        </div>
      )}
    </>
  );
}

function formatPlayerHours(playerSeconds: number): string {
  if (playerSeconds <= 0) return "0";
  const h = playerSeconds / 3600;
  return h >= 10 ? h.toFixed(0) : h.toFixed(1);
}

function emptyGuildPeriodStats(): import("./api.js").GuildPeriodActivityStats {
  return {
    playerSeconds: 0,
    avgOnline: 0,
    samples: 0,
    sharePct: 0,
    isLeader: false,
  };
}

type ActivityPeriod = import("./api.js").ActivityPeriod;
type ActivePeriodFilter = "all" | ActivityPeriod;
type ActiveWindowDays = 7 | 14 | 30;
type ActiveGuildSort = "settings" | "playerHours" | "avgOnline";

function currentActivityPeriodInSp(): ActivityPeriod {
  const hour = parseInt(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: "America/Sao_Paulo",
      hour: "numeric",
      hour12: false,
    }).format(new Date()),
    10,
  );
  if (hour < 6) return "dawn";
  if (hour < 12) return "morning";
  if (hour < 18) return "afternoon";
  return "night";
}

function activePeriodsToShow(
  report: import("./api.js").GuildActivityReport,
  filter: ActivePeriodFilter,
): ActivityPeriod[] {
  if (filter === "all") return report.periods;
  return [filter];
}

function guildActivitySortScore(
  report: import("./api.js").GuildActivityReport,
  guildName: string,
  periods: ActivityPeriod[],
  sort: ActiveGuildSort,
): number {
  if (sort === "settings") return 0;
  const stats = report.byGuild[guildName];
  if (!stats) return 0;
  if (sort === "playerHours") {
    return periods.reduce((sum, p) => sum + stats[p].playerSeconds, 0);
  }
  const withSamples = periods.filter((p) => stats[p].samples > 0);
  if (withSamples.length === 0) return 0;
  return (
    withSamples.reduce((sum, p) => sum + stats[p].avgOnline, 0) /
    withSamples.length
  );
}

function emptyGuildActivityReport(
  guilds: string[],
): import("./api.js").GuildActivityReport {
  const emptyPeriods = (): Record<
    import("./api.js").ActivityPeriod,
    import("./api.js").GuildPeriodActivityStats
  > => ({
    dawn: emptyGuildPeriodStats(),
    morning: emptyGuildPeriodStats(),
    afternoon: emptyGuildPeriodStats(),
    night: emptyGuildPeriodStats(),
  });
  return {
    timezone: "America/Sao_Paulo",
    windowDays: 7,
    periodLabels: {
      dawn: "Madrugada",
      morning: "Manhã",
      afternoon: "Tarde",
      night: "Noite",
    },
    periods: ["dawn", "morning", "afternoon", "night"],
    guilds,
    leadersByPeriod: {
      dawn: null,
      morning: null,
      afternoon: null,
      night: null,
    },
    byGuild: Object.fromEntries(guilds.map((g) => [g, emptyPeriods()])),
  };
}

function ActiveGuildColumn({
  guildName,
  report,
  periodsToShow,
  minSamples,
  hideLowSamples,
  currentPeriod,
}: {
  guildName: string;
  report: import("./api.js").GuildActivityReport;
  periodsToShow: ActivityPeriod[];
  minSamples: number;
  hideLowSamples: boolean;
  currentPeriod: ActivityPeriod;
}) {
  const stats = report.byGuild[guildName];
  if (!stats) return null;

  const visiblePeriods = periodsToShow.filter((period) => {
    if (!hideLowSamples) return true;
    return stats[period].samples >= minSamples;
  });

  const totalSamples = periodsToShow.reduce(
    (n, p) => n + stats[p].samples,
    0,
  );

  return (
    <div className="damage-guild-column active-guild-column">
      <h3 className="guild-status-title damage-guild-title">
        <a href={guildPageHref(guildName)} target="_blank" rel="noreferrer">
          {guildName}
        </a>
      </h3>
      {totalSamples === 0 ? (
        <p className="muted small">
          Coletando dados — aguarde ciclos do poll da enemy list.
        </p>
      ) : visiblePeriods.length === 0 ? (
        <p className="muted small">
          Nenhum período com ≥{minSamples} amostras na janela.
        </p>
      ) : (
        <table className="table table-compact active-period-table">
          <thead>
            <tr>
              <th>Período</th>
              <th className="th-level" title="Média de concurrentes nas amostras">
                Méd
              </th>
              <th className="th-level" title="Soma estimada de tempo-online (player-horas)">
                P-h
              </th>
              <th className="th-level">%</th>
              <th className="th-level" title="Número de amostras do poll">
                n
              </th>
            </tr>
          </thead>
          <tbody>
            {visiblePeriods.map((period) => {
              const row = stats[period];
              const lowSample = row.samples > 0 && row.samples < minSamples;
              return (
                <tr
                  key={period}
                  className={
                    row.isLeader
                      ? "row-active-period-leader"
                      : lowSample
                        ? "row-active-low-samples"
                        : period === currentPeriod
                          ? "row-active-period-now"
                          : undefined
                  }
                >
                  <td>
                    {report.periodLabels[period]}
                    {period === currentPeriod ? (
                      <span className="pill pill-active-now">Agora</span>
                    ) : null}
                    {row.isLeader ? (
                      <span className="pill pill-active-leader">Líder</span>
                    ) : null}
                    {lowSample ? (
                      <span
                        className="muted small"
                        title={`Menos de ${minSamples} amostras — use com cautela`}
                      >
                        {" "}
                        · poucas amostras
                      </span>
                    ) : null}
                  </td>
                  <td className="th-level">{row.avgOnline.toFixed(1)}</td>
                  <td className="th-level">
                    {formatPlayerHours(row.playerSeconds)}
                  </td>
                  <td className="th-level">{row.sharePct.toFixed(0)}%</td>
                  <td className="th-level muted">{row.samples}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </div>
  );
}

function ActivePanel({
  settings,
  pollIntervalSeconds,
  lastPollAt,
}: {
  settings: AppSettings | null;
  pollIntervalSeconds: number;
  lastPollAt: string | null;
}) {
  const guilds = configuredDamageGuilds(settings);
  const [report, setReport] = useState<import("./api.js").GuildActivityReport | null>(
    null,
  );
  const [loading, setLoading] = useState(false);
  const [windowDays, setWindowDays] = useState<ActiveWindowDays>(7);
  const [periodFilter, setPeriodFilter] = useState<ActivePeriodFilter>("all");
  const [guildSort, setGuildSort] = useState<ActiveGuildSort>("settings");
  const [minSamples, setMinSamples] = useState(5);
  const [hideLowSamples, setHideLowSamples] = useState(false);
  const currentPeriod = useMemo(() => currentActivityPeriodInSp(), []);

  const load = useCallback(() => {
    setLoading(true);
    void api
      .getEnemyActivity({ days: windowDays })
      .then(setReport)
      .catch(() => setReport(null))
      .finally(() => setLoading(false));
  }, [windowDays]);

  useEffect(() => {
    load();
  }, [load, lastPollAt]);

  const effectiveReport = report ?? emptyGuildActivityReport(guilds);

  const periodsForView = useMemo(
    () => activePeriodsToShow(effectiveReport, periodFilter),
    [effectiveReport, periodFilter],
  );

  const sortedGuilds = useMemo(() => {
    if (guildSort === "settings") return guilds;
    return [...guilds].sort(
      (a, b) =>
        guildActivitySortScore(
          effectiveReport,
          b,
          periodsForView,
          guildSort,
        ) -
        guildActivitySortScore(effectiveReport, a, periodsForView, guildSort),
    );
  }, [guilds, guildSort, effectiveReport, periodsForView]);

  const hasAnySample =
    report != null &&
    report.guilds.some((g) =>
      report.periods.some((p) => (report.byGuild[g]?.[p]?.samples ?? 0) > 0),
    );

  return (
    <>
      <div className="panel-heading-row">
        <h2>Active</h2>
        <button
          type="button"
          className="btn-ghost small"
          onClick={() => load()}
          disabled={loading}
        >
          Atualizar
        </button>
      </div>
      <p className="muted small active-intro">
        Atividade online por período (horário de Brasília): Madrugada 00–06,
        Manhã 06–12, Tarde 12–18, Noite 18–24. Estimativa por amostras do poll
        da enemy list (~{pollIntervalSeconds}s); não é log exato de login.
        {lastPollAt ? (
          <>
            {" "}
            · Último poll {formatWhen(lastPollAt)}
          </>
        ) : null}
      </p>
      <div className="active-filters">
        <div className="active-filters__group" role="group" aria-label="Janela">
          <span className="muted small active-filters__label">Janela</span>
          <div className="filter-row active-filters__tabs">
            {([7, 14, 30] as const).map((days) => (
              <button
                key={days}
                type="button"
                className={
                  windowDays === days ? "tab tab--inline active" : "tab tab--inline"
                }
                onClick={() => setWindowDays(days)}
              >
                {days} dias
              </button>
            ))}
          </div>
        </div>
        <div
          className="active-filters__group"
          role="group"
          aria-label="Período do dia"
        >
          <span className="muted small active-filters__label">Período</span>
          <div className="filter-row active-filters__tabs">
            <button
              type="button"
              className={
                periodFilter === "all"
                  ? "tab tab--inline active"
                  : "tab tab--inline"
              }
              onClick={() => setPeriodFilter("all")}
            >
              Todos
            </button>
            {effectiveReport.periods.map((period) => (
              <button
                key={period}
                type="button"
                className={
                  periodFilter === period
                    ? "tab tab--inline active"
                    : "tab tab--inline"
                }
                onClick={() => setPeriodFilter(period)}
              >
                {effectiveReport.periodLabels[period]}
                {period === currentPeriod ? " · agora" : ""}
              </button>
            ))}
          </div>
        </div>
        <div className="active-filters__group" role="group" aria-label="Ordenar">
          <span className="muted small active-filters__label">Ordenar colunas</span>
          <div className="filter-row active-filters__tabs">
            {(
              [
                ["settings", "Settings"],
                ["playerHours", "Mais P-h"],
                ["avgOnline", "Maior média"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                className={
                  guildSort === id ? "tab tab--inline active" : "tab tab--inline"
                }
                onClick={() => setGuildSort(id)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className="active-filters__group active-filters__group--confidence">
          <label className="active-filters__min">
            <span className="muted small">Mín. amostras</span>
            <select
              className="settings-input settings-input--compact"
              value={minSamples}
              onChange={(e) => setMinSamples(Number(e.target.value))}
            >
              <option value={0}>0 (mostrar tudo)</option>
              <option value={5}>5</option>
              <option value={15}>15</option>
              <option value={30}>30</option>
            </select>
          </label>
          <label className="active-filters__check muted small">
            <input
              type="checkbox"
              checked={hideLowSamples}
              onChange={(e) => setHideLowSamples(e.target.checked)}
            />
            Ocultar abaixo do mínimo
          </label>
        </div>
      </div>
      {report && hasAnySample ? (
        <div className="active-leaders-strip">
          <span className="active-leaders-strip__title muted small">
            Quem domina ({report.windowDays} dias
            {periodFilter !== "all"
              ? ` · ${report.periodLabels[periodFilter]}`
              : ""}
            ):
          </span>
          <div className="active-leaders-chips">
            {periodsForView.map((period) => {
              const leader = report.leadersByPeriod[period];
              const leaderStats =
                leader != null ? report.byGuild[leader]?.[period] : null;
              const hideLeader =
                hideLowSamples &&
                leaderStats != null &&
                leaderStats.samples < minSamples;
              return (
                <span
                  key={period}
                  className={
                    period === currentPeriod
                      ? "active-leader-chip active-leader-chip--now"
                      : "active-leader-chip"
                  }
                >
                  <span className="muted small">
                    {report.periodLabels[period]}
                  </span>{" "}
                  <strong>{hideLeader ? "—" : (leader ?? "—")}</strong>
                </span>
              );
            })}
          </div>
        </div>
      ) : null}
      {guilds.length === 0 ? (
        <p className="muted">Configure as guilds em Settings.</p>
      ) : !report && loading ? (
        <p className="muted">Carregando…</p>
      ) : (
        <div className="grid-3 damage-grid active-grid">
          {sortedGuilds.map((guildName) => (
            <ActiveGuildColumn
              key={guildName}
              guildName={guildName}
              report={effectiveReport}
              periodsToShow={periodsForView}
              minSamples={minSamples}
              hideLowSamples={hideLowSamples}
              currentPeriod={currentPeriod}
            />
          ))}
        </div>
      )}
    </>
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

type LevelBadgeFields = {
  level: number;
  leveledUpAt: string | null;
  diedAt: string | null;
  levelBeforeDeath: number | null;
  previousLevel: number | null;
};

function isLevelUpBadgeActive(m: LevelBadgeFields, now = Date.now()): boolean {
  if (!m.leveledUpAt) return false;
  return now - Date.parse(m.leveledUpAt) < LEVEL_UP_BADGE_MS;
}

function isDeathBadgeActive(m: LevelBadgeFields, now = Date.now()): boolean {
  if (!m.diedAt) return false;
  return now - Date.parse(m.diedAt) < LEVEL_UP_BADGE_MS;
}

function formatDeathBadgeText(m: LevelBadgeFields): string {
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

function killerGuildByName(enemies: EnemyMember[]): Map<string, string> {
  const map = new Map<string, string>();
  for (const e of enemies) {
    map.set(e.name.toLowerCase(), e.guildName);
  }
  return map;
}

function pzlocksForGuild(
  active: EnemyPzlockEntry[],
  guildName: string,
  killerGuild: Map<string, string>,
): EnemyPzlockEntry[] {
  const guildKey = guildName.trim().toLowerCase();
  return active.filter((p) => {
    const g = killerGuild.get(p.killerName.toLowerCase());
    return (g ?? "").trim().toLowerCase() === guildKey;
  });
}

function EnemyPzlockTable({
  pzlocks,
  guildName,
}: {
  pzlocks: EnemyPzlockEntry[];
  guildName?: string;
}) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const active = pzlocks.filter((p) => Date.parse(p.pzlockUntil) > now);

  if (active.length === 0) {
    return (
      <p className="muted">
        Nenhum inimigo
        {guildName ? (
          <>
            {" "}
            em <strong>{guildName}</strong>
          </>
        ) : null}{" "}
        em Pz lock agora. Kills em jogadores (Latest Deaths) da guild aparecem
        aqui por {Math.round(ENEMY_PZLOCK_MS / 60_000)} minutos.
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

function EnemyPzlockPanel({
  pzlocks,
  settings,
  enemies,
}: {
  pzlocks: EnemyPzlockEntry[];
  settings: AppSettings | null;
  enemies: EnemyMember[];
}) {
  const guildColumns = configuredEnemyStatusGuilds(settings);
  const killerGuild = useMemo(
    () => killerGuildByName(enemies),
    [enemies],
  );
  const guildListLabel =
    guildColumns.length > 0 ? guildColumns.join(" · ") : "—";

  return (
    <>
      <h2>
        Pz Lock Now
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
        . Kills feitas por membros das guilds inimigas ({guildListLabel}).
      </p>
      {guildColumns.length > 1 ? (
        <div className="grid-2 enemy-status-grid">
          {guildColumns.map((guildName) => {
            const list = pzlocksForGuild(pzlocks, guildName, killerGuild);
            return (
              <div key={guildName} className="enemy-guild-column">
                <h3 className="guild-status-title">
                  <a
                    href={guildPageHref(guildName)}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {guildName}
                  </a>
                </h3>
                <EnemyPzlockTable pzlocks={list} guildName={guildName} />
              </div>
            );
          })}
        </div>
      ) : (
        <EnemyPzlockTable
          pzlocks={pzlocks}
          guildName={guildColumns[0]}
        />
      )}
    </>
  );
}

function activePzlockKillers(pzlocks: EnemyPzlockEntry[], now = Date.now()): Set<string> {
  const set = new Set<string>();
  for (const p of pzlocks) {
    if (Date.parse(p.pzlockUntil) > now) {
      set.add(p.killerName.toLowerCase());
    }
  }
  return set;
}

type ServerHuntingFilter = "online" | "hunting" | "all";

function ServerHuntingPanelHeading({
  stats,
  players,
  activeBuckets,
  onVocationToggle,
}: {
  stats: ServerHuntingStats;
  players: ServerOnlinePlayer[];
  activeBuckets: ReadonlySet<VocationBucket>;
  onVocationToggle: (bucket: VocationBucket) => void;
}) {
  const onlineMembers = useMemo(
    () => players.filter((p) => p.online),
    [players],
  );

  return (
    <div className="panel-heading-row">
      <h2>
        Hunting
        <span className="muted small">
          {" "}
          ·{" "}
          <a
            href="https://aldeiaonline.com/sub.php?page=whoisonline"
            target="_blank"
            rel="noreferrer"
          >
            whoisonline
          </a>{" "}
          + powergamers
        </span>
      </h2>
      <div className="status-heading-right">
        <span
          className="status-online-ratio"
          title="Jogadores online agora / total já rastreados"
        >
          <strong>{stats.online}</strong>
          <span className="muted">/{stats.unique} online</span>
        </span>
        <span className="muted small" title="Caçando agora">
          <strong>{stats.hunting}</strong> caçando
        </span>
        <OnlineVocationStats
          members={onlineMembers}
          activeBuckets={activeBuckets}
          onToggle={onVocationToggle}
        />
      </div>
    </div>
  );
}

function ServerHuntingTable({
  players,
  filter,
  vocationFilter,
  pzlocks,
}: {
  players: ServerOnlinePlayer[];
  filter: ServerHuntingFilter;
  vocationFilter: ReadonlySet<VocationBucket>;
  pzlocks: EnemyPzlockEntry[];
}) {
  const pzKillers = activePzlockKillers(pzlocks);

  const displayed = useMemo(() => {
    let list = players;
    if (filter === "online") list = list.filter((p) => p.online);
    else if (filter === "hunting") {
      list = list.filter((p) => p.online && p.hunting);
    }
    let sorted = [...list].sort((a, b) => {
      if (a.online !== b.online) return a.online ? -1 : 1;
      if (a.hunting !== b.hunting) return a.hunting ? -1 : 1;
      return b.level - a.level;
    });
    if (vocationFilter.size > 0) {
      sorted = sorted.filter((p) =>
        matchesVocationFilter(p.vocation, vocationFilter),
      );
    }
    return sorted;
  }, [players, filter, vocationFilter]);

  if (players.length === 0) {
    return (
      <p className="muted">
        Nenhum jogador rastreado ainda. Aguarde o próximo poll (whoisonline +
        powergamers).
      </p>
    );
  }

  if (displayed.length === 0) {
    return (
      <p className="muted">
        Nenhum jogador neste filtro. Tente outro filtro ou aguarde novos
        online.
      </p>
    );
  }

  return (
    <table>
      <thead>
        <tr>
          <th className="th-voc" aria-label="Vocação" />
          <th>Nome</th>
          <th>World</th>
          <th>Vocação</th>
          <th>Level</th>
          <th>Status</th>
          <th>Up / Morreu</th>
        </tr>
      </thead>
      <tbody>
        {displayed.map((m) => {
          const up = isLevelUpBadgeActive(m);
          const died = isDeathBadgeActive(m);
          const pzActive = pzKillers.has(m.name.toLowerCase());
          const vocSprite = vocationSpriteUrl(m.vocation);
          return (
            <tr
              key={m.name}
              className={m.online ? "row-enemy-online" : undefined}
            >
              <td className="td-voc">
                {vocSprite ? (
                  <img
                    src={vocSprite}
                    alt={m.vocation}
                    title={m.vocation}
                    className="vocation-cell-icon"
                    width={16}
                    height={16}
                  />
                ) : (
                  <span className="muted small" title={m.vocation}>
                    —
                  </span>
                )}
              </td>
              <td>
                <a href={m.profileUrl} target="_blank" rel="noreferrer">
                  {m.name}
                </a>
              </td>
              <td className="small">{m.world}</td>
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
                ) : pzActive ? (
                  <span className="pill pill-pzlock">Pz lock</span>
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

function EnemyStatusTable({
  enemies,
  guildName,
  vocationFilter,
  pzlocks,
}: {
  enemies: EnemyMember[];
  guildName: string;
  vocationFilter: ReadonlySet<VocationBucket>;
  pzlocks: EnemyPzlockEntry[];
}) {
  const pzKillers = activePzlockKillers(pzlocks);

  const displayed = useMemo(() => {
    let list = [...enemies].sort((a, b) => {
      if (a.online !== b.online) return a.online ? -1 : 1;
      if (a.inRoster !== b.inRoster) return a.inRoster === false ? 1 : -1;
      return b.level - a.level;
    });
    if (vocationFilter.size > 0) {
      list = list.filter((m) =>
        matchesVocationFilter(m.vocation, vocationFilter),
      );
    }
    return list;
  }, [enemies, vocationFilter]);

  if (enemies.length === 0) {
    return (
      <p className="muted">
        Nenhum membro carregado ainda. Aguarde o próximo poll ou confira o nome
        da guild em Settings ({guildName || "—"}).
      </p>
    );
  }

  if (displayed.length === 0) {
    return (
      <p className="muted">
        Nenhum membro neste filtro de vocação. Desmarque os chips acima ou
        escolha outra combinação.
      </p>
    );
  }

  return (
    <table className="table table-compact enemy-status-table">
      <thead>
        <tr>
          <th>Nome</th>
          <th className="th-level">Lv</th>
          <th>Status</th>
          <th>Up / Morreu</th>
        </tr>
      </thead>
      <tbody>
        {displayed.map((m) => {
          const up = isLevelUpBadgeActive(m);
          const died = isDeathBadgeActive(m);
          const pzActive = pzKillers.has(m.name.toLowerCase());
          const offRoster = m.inRoster === false;
          const vocSprite = vocationSpriteUrl(m.vocation);
          const showOffline = !m.online;
          const showHunting = m.online && m.hunting;
          return (
            <tr
              key={`${m.guildName}:${m.name}`}
              className={m.online ? "row-enemy-online" : undefined}
            >
              <td className="enemy-status-name">
                <span className="enemy-status-name-line">
                  <a href={m.profileUrl} target="_blank" rel="noreferrer">
                    {m.name}
                  </a>
                  {vocSprite ? (
                    <img
                      src={vocSprite}
                      alt=""
                      title={m.vocation}
                      className="vocation-cell-icon enemy-status-name__icon"
                      width={17}
                      height={17}
                    />
                  ) : null}
                </span>
                {offRoster ? (
                  <span className="pill pill-off-roster">Fora</span>
                ) : null}
              </td>
              <td className="th-level">{m.level}</td>
              <td>
                {showOffline || showHunting ? (
                  <span className="status-pills status-pills--stack">
                    {showOffline ? (
                      <span className="pill pill-offline">Offline</span>
                    ) : null}
                    {showHunting ? (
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
                ) : (
                  <span className="muted">—</span>
                )}
              </td>
              <td className="enemy-status-events">
                {up && m.previousLevel != null ? (
                  <span className="pill pill-levelup">
                    {m.previousLevel}→{m.level}
                  </span>
                ) : died ? (
                  <span className="pill pill-death">{formatDeathBadgeText(m)}</span>
                ) : pzActive ? (
                  <span className="pill pill-pzlock">Pz</span>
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

type AltScanCandidate = import("./api.js").AltScanCandidate;

function isScanCandidateStrong(c: AltScanCandidate): boolean {
  return (
    c.incidentCount >= 2 ||
    (c.loginMatchCount >= 1 &&
      c.bestLoginDeltaMs != null &&
      c.bestLoginDeltaMs < 120_000)
  );
}

function ScanSubjectAccordionItem({
  subject,
  candidates,
  subtitle,
  open,
  onToggle,
  multiWorld,
}: {
  subject: string;
  candidates: AltScanCandidate[];
  subtitle?: React.ReactNode;
  open: boolean;
  onToggle: () => void;
  multiWorld: boolean;
}) {
  const top = candidates[0];
  const topStrong = top != null && isScanCandidateStrong(top);
  return (
    <li
      className={
        topStrong
          ? "scan-accordion__item scan-accordion__item--strong"
          : "scan-accordion__item"
      }
    >
      <button
        type="button"
        className="scan-accordion__trigger"
        aria-expanded={open}
        onClick={onToggle}
      >
        <span className="scan-accordion__subject">
          <span className="scan-accordion__subject-line">
            {subject}
            {subtitle ? (
              <span className="scan-accordion__subject-meta muted small">
                {subtitle}
              </span>
            ) : null}
          </span>
          {multiWorld && top?.world ? (
            <span className="muted small"> · {top.world}</span>
          ) : null}
        </span>
        <span className="scan-accordion__preview">
          {top ? (
            <>
              <span className="scan-accordion__alt-name">{top.candidateName}</span>
              <span className="scan-accordion__pct">{top.confidencePct}%</span>
              {candidates.length > 1 ? (
                <span className="muted small scan-accordion__more">
                  +{candidates.length - 1} alt
                  {candidates.length - 1 === 1 ? "" : "s"}
                </span>
              ) : null}
            </>
          ) : (
            <span className="muted small">Nenhum alt</span>
          )}
        </span>
        <span className="scan-accordion__chevron muted small" aria-hidden>
          {open ? "▾" : "▸"}
        </span>
      </button>
      {open ? (
        <div className="scan-accordion__panel">
          {candidates.length > 0 ? (
            <ScanAltCandidatesTable candidates={candidates} />
          ) : (
            <p className="muted small scan-accordion__empty">
              Nenhuma correlação para este personagem ainda.
            </p>
          )}
        </div>
      ) : null}
    </li>
  );
}

function candidatesForSubject(
  rows: AltScanCandidate[],
  subjectName: string,
): AltScanCandidate[] {
  const list = rows.filter(
    (c) => c.subjectName.toLowerCase() === subjectName.toLowerCase(),
  );
  list.sort((a, b) => b.confidencePct - a.confidencePct);
  return list;
}

function EnemyScanGuildColumn({
  guildName,
  members,
  rows,
  dataSourceLabel,
  expandedSubjects,
  onToggleSubject,
  multiWorld,
}: {
  guildName: string;
  members: EnemyMember[];
  rows: AltScanCandidate[];
  dataSourceLabel?: string;
  expandedSubjects: Set<string>;
  onToggleSubject: (guildName: string, subject: string) => void;
  multiWorld: boolean;
}) {
  const roster = useMemo(
    () =>
      members
        .filter((m) => m.inRoster !== false)
        .sort((a, b) => {
          const aC = candidatesForSubject(rows, a.name);
          const bC = candidatesForSubject(rows, b.name);
          const aN = aC.length;
          const bN = bC.length;
          if (aN !== bN) return bN - aN;
          const aTop = aC[0]?.confidencePct ?? 0;
          const bTop = bC[0]?.confidencePct ?? 0;
          if (aTop !== bTop) return bTop - aTop;
          return b.level - a.level;
        }),
    [members, rows],
  );

  const withAlts = roster.filter(
    (m) => candidatesForSubject(rows, m.name).length > 0,
  ).length;

  if (roster.length === 0) {
    return (
      <div className="enemy-scan-guild-column">
        <h3 className="guild-status-title">
          <a href={guildPageHref(guildName)} target="_blank" rel="noreferrer">
            {guildName}
          </a>
        </h3>
        <p className="muted small">Nenhum membro no roster.</p>
      </div>
    );
  }

  return (
    <div className="enemy-scan-guild-column">
      <div className="enemy-scan-guild-head">
        <h3 className="guild-status-title">
          <a href={guildPageHref(guildName)} target="_blank" rel="noreferrer">
            {guildName}
          </a>
        </h3>
        <span className="muted small enemy-scan-guild-stats">
          {dataSourceLabel ? (
            <>
              <span className="enemy-scan-source">{dataSourceLabel}</span>
              {" · "}
            </>
          ) : null}
          {roster.length} monitorados · {withAlts} com alt
        </span>
      </div>
      <ul className="scan-accordion scan-accordion--guild">
        {roster.map((member) => {
          const candidates = candidatesForSubject(rows, member.name);
          const key = `${guildName}:${member.name}`;
          const open = expandedSubjects.has(key);
          return (
            <ScanSubjectAccordionItem
              key={key}
              subject={member.name}
              candidates={candidates}
              subtitle={
                <>
                  Lv {member.level}
                  {member.online ? (
                    <span className="pill pill-online-inline">Online</span>
                  ) : null}
                </>
              }
              open={open}
              onToggle={() => onToggleSubject(guildName, member.name)}
              multiWorld={multiWorld}
            />
          );
        })}
      </ul>
    </div>
  );
}

function ScanAltCandidatesTable({
  candidates,
}: {
  candidates: AltScanCandidate[];
}) {
  return (
    <table className="table table-compact scan-accordion-table">
      <thead>
        <tr>
          <th>Possível alt</th>
          <th
            title="Score heurístico (peso acumulado), não probabilidade estatística."
          >
            Confiança ⓘ
          </th>
          <th>Incidências</th>
          <th>Last login × saída</th>
          <th>Último</th>
        </tr>
      </thead>
      <tbody>
        {candidates.map((c) => (
          <tr
            key={c.candidateName}
            className={isScanCandidateStrong(c) ? "row-scan-strong" : undefined}
          >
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
  );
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

type ScanAltPanelMode = "enemy" | "server";

function ScanAltPanel({
  mode = "enemy",
  layout = "default",
  settings = null,
  enemies,
  scanEnabled,
  serverScanEnabled = true,
  scanPollIntervalSeconds,
  lastScanAt,
  lastServerScanAt = null,
  setError,
}: {
  mode?: ScanAltPanelMode;
  layout?: "default" | "enemyGuilds";
  settings?: AppSettings | null;
  enemies: EnemyMember[];
  scanEnabled: boolean;
  serverScanEnabled?: boolean;
  scanPollIntervalSeconds: number;
  lastScanAt: string | null;
  lastServerScanAt?: string | null;
  setError: (m: string | null) => void;
}) {
  const isServer = mode === "server";
  const featureEnabled = isServer ? serverScanEnabled : scanEnabled;
  const [rows, setRows] = useState<import("./api.js").AltScanCandidate[]>([]);
  const [serverScanRows, setServerScanRows] = useState<
    import("./api.js").AltScanCandidate[]
  >([]);
  const [monitoredCount, setMonitoredCount] = useState(0);
  const [enemyRosterCount, setEnemyRosterCount] = useState(0);
  const [watchlist, setWatchlist] = useState<
    import("./api.js").ScanWatchlistEntry[]
  >([]);
  const [persistence, setPersistence] = useState<{
    altScoresCount: number;
    swapEventsCount: number;
  } | null>(null);
  const [watchlistOpen, setWatchlistOpen] = useState(false);
  const [monitoradoFilter, setMonitoradoFilter] = useState("");
  const [expandedSubjects, setExpandedSubjects] = useState<Set<string>>(
    () => new Set(),
  );
  const [showStored, setShowStored] = useState(false);
  const [scanMeta, setScanMeta] = useState<{
    canonicalWorld: string | null;
    scanMinConfidence: number;
    filterStats: import("./api.js").ScanFilterStats;
  } | null>(null);
  const enemyGuildLayout = !isServer && layout === "enemyGuilds";
  const enemyGuildColumns = enemyGuildLayout
    ? configuredEnemyStatusGuilds(settings)
    : [];

  const multiWorld =
    !isServer && new Set(rows.map((r) => r.world)).size > 1;

  const filteredRows = useMemo(
    () => filterScanRowsByQuery(rows, monitoradoFilter),
    [rows, monitoradoFilter],
  );

  const scanRowsForGuild = useCallback(
    (guildName: string): AltScanCandidate[] => {
      const useGlobal =
        enemyGuildLayout &&
        guildUsesGlobalServerScan(guildName, settings) &&
        serverScanEnabled;
      const source =
        useGlobal && serverScanRows.length > 0 ? serverScanRows : rows;
      return filterScanRowsByQuery(source, monitoradoFilter);
    },
    [
      enemyGuildLayout,
      settings,
      serverScanEnabled,
      serverScanRows,
      rows,
      monitoradoFilter,
    ],
  );

  const groupedByMonitorado = useMemo(() => {
    const map = new Map<string, AltScanCandidate[]>();
    for (const c of filteredRows) {
      const list = map.get(c.subjectName) ?? [];
      list.push(c);
      map.set(c.subjectName, list);
    }
    for (const list of map.values()) {
      list.sort((a, b) => b.confidencePct - a.confidencePct);
    }
    return [...map.entries()].sort(
      (a, b) => (b[1][0]?.confidencePct ?? 0) - (a[1][0]?.confidencePct ?? 0),
    );
  }, [filteredRows]);

  function toggleMonitorado(subject: string) {
    setExpandedSubjects((prev) => {
      const next = new Set(prev);
      if (next.has(subject)) next.delete(subject);
      else next.add(subject);
      return next;
    });
  }

  function toggleGuildSubject(guildName: string, subject: string) {
    toggleMonitorado(`${guildName}:${subject}`);
  }

  const load = useCallback(() => {
    if (!featureEnabled) return;

    if (isServer) {
      void api
        .getServerScanAll({
          includeStored: showStored,
          world: SERVER_SCAN_WORLD,
        })
        .then((r) => {
          setRows(pickScanResultList(r));
          setServerScanRows([]);
          setScanMeta({
            canonicalWorld: r.canonicalWorld,
            scanMinConfidence: r.scanMinConfidence,
            filterStats: r.filterStats,
          });
          setMonitoredCount(r.monitoredCount);
          if (r.persistence) {
            setPersistence({
              altScoresCount: r.persistence.altScoresCount,
              swapEventsCount: r.persistence.swapEventsCount,
            });
          }
        })
        .catch(() => {
          setRows([]);
          setServerScanRows([]);
          setScanMeta(null);
          setMonitoredCount(0);
        });
      return;
    }

    if (enemyGuildLayout && serverScanEnabled) {
      void Promise.all([
        api.getScanAll({ includeStored: showStored }),
        api.getServerScanAll({ includeStored: showStored }),
      ])
        .then(([enemyRes, serverRes]) => {
          setRows(pickScanResultList(enemyRes));
          setServerScanRows(pickScanResultList(serverRes));
          setScanMeta({
            canonicalWorld: enemyRes.canonicalWorld,
            scanMinConfidence: enemyRes.scanMinConfidence,
            filterStats: enemyRes.filterStats,
          });
          setMonitoredCount(enemyRes.monitoredCount);
          setEnemyRosterCount(enemyRes.enemyRosterCount);
          setWatchlist(enemyRes.watchlist);
          if (enemyRes.persistence) {
            setPersistence({
              altScoresCount: enemyRes.persistence.altScoresCount,
              swapEventsCount: enemyRes.persistence.swapEventsCount,
            });
          }
        })
        .catch(() => {
          setRows([]);
          setServerScanRows([]);
          setScanMeta(null);
          setMonitoredCount(enemies.length);
          setEnemyRosterCount(enemies.length);
          setWatchlist([]);
        });
      return;
    }

    void api
      .getScanAll({ includeStored: showStored })
      .then((r) => {
        setRows(pickScanResultList(r));
        setServerScanRows([]);
        setScanMeta({
          canonicalWorld: r.canonicalWorld,
          scanMinConfidence: r.scanMinConfidence,
          filterStats: r.filterStats,
        });
        setMonitoredCount(r.monitoredCount);
        setEnemyRosterCount(r.enemyRosterCount);
        setWatchlist(r.watchlist);
        if (r.persistence) {
          setPersistence({
            altScoresCount: r.persistence.altScoresCount,
            swapEventsCount: r.persistence.swapEventsCount,
          });
        }
      })
      .catch(() => {
        setRows([]);
        setServerScanRows([]);
        setScanMeta(null);
        setMonitoredCount(enemies.length);
        setEnemyRosterCount(enemies.length);
        setWatchlist([]);
      });
  }, [
    featureEnabled,
    isServer,
    enemyGuildLayout,
    serverScanEnabled,
    showStored,
    enemies.length,
  ]);

  useEffect(() => {
    load();
  }, [load, lastScanAt, lastServerScanAt, showStored]);

  const scanHeading = (
    <div className="panel-heading-row">
      <h2>{enemyGuildLayout ? "Enemy Scan" : "Scan"}</h2>
      {!isServer && featureEnabled ? (
        <button
          type="button"
          className="btn-ghost small"
          aria-expanded={watchlistOpen}
          onClick={() => setWatchlistOpen((open) => !open)}
        >
          {watchlistOpen
            ? "Ocultar lista extra"
            : watchlist.length > 0
              ? `Inserir na lista (${watchlist.length})`
              : "Inserir na lista"}
        </button>
      ) : null}
    </div>
  );

  if (!featureEnabled) {
    return (
      <>
        {scanHeading}
        <p className="muted small">
          {isServer
            ? "Server Scan desativado — ative em Settings → “Ativar Server Scan”."
            : "Scan desativado — ative em Settings → “Ativar scan automático”."}
        </p>
      </>
    );
  }

  return (
    <>
      {scanHeading}
      {!isServer && watchlistOpen ? (
        <ScanWatchlistEditor
          watchlist={watchlist}
          onChange={load}
          setError={setError}
        />
      ) : null}
      {isServer ? (
        <p className="muted small scan-world-fixed">
          World: <strong>{SERVER_SCAN_WORLD}</strong>
        </p>
      ) : null}
      <div className="scan-results-head">
        <h3 className="scan-results-title">Correlações detectadas</h3>
        <button type="button" className="btn-ghost small" onClick={() => load()}>
          Atualizar agora
        </button>
      </div>
      <p className="muted small">
        {isServer ? (
          <>
            Monitorando <strong>{monitoredCount}</strong> personagens em{" "}
            <strong>{SERVER_SCAN_WORLD}</strong> (whoisonline)
          </>
        ) : (
          <>
            Monitorando <strong>{monitoredCount}</strong> personagens (
            {enemyRosterCount} da enemy list + {watchlist.length} extras)
          </>
        )}{" "}
        a cada ~{scanPollIntervalSeconds}s (poll do scan).
        {lastScanAt ? (
          <>
            {" "}
            · Último scan {formatWhen(lastScanAt)}
          </>
        ) : isServer ? (
          " · Aguardando primeiro scan do whoisonline."
        ) : (
          " · Aguardando primeiro scan (precisa de roster no SQLite)."
        )}
        {persistence ? (
          <>
            {" "}
            · Dados no servidor: <strong>{persistence.altScoresCount}</strong>{" "}
            correlações, {persistence.swapEventsCount} eventos
          </>
        ) : null}
      </p>
      {rows.length === 0 && !enemyGuildLayout ? (
        <div className="scan-empty-hint">
          {persistence && persistence.altScoresCount > 0 && scanMeta ? (
            <>
              <p className="muted">
                Há <strong>{persistence.altScoresCount}</strong> correlações
                salvas no servidor, mas nenhuma aparece com os filtros atuais
                (confiança mínima <strong>{scanMeta.scanMinConfidence}%</strong>
                {scanMeta.canonicalWorld ? (
                  <>
                    , world <strong>{scanMeta.canonicalWorld}</strong>
                  </>
                ) : null}
                {isServer ? null : (
                  <>
                    , monitorados <strong>{monitoredCount}</strong>
                  </>
                )}
                ).
              </p>
              <p className="muted small">
                No banco: {scanMeta.filterStats.afterConfidenceCount} após
                confiança, {scanMeta.filterStats.afterWorldCount} após world
                {isServer ? (
                  <>
                    , {scanMeta.filterStats.afterRosterCount} subjects rastreados
                    com score.
                  </>
                ) : (
                  <>
                    , {scanMeta.filterStats.afterRosterCount} subjects no
                    roster.
                  </>
                )}
              </p>
              {!showStored ? (
                <button
                  type="button"
                  className="btn-ghost small"
                  onClick={() => setShowStored(true)}
                >
                  Mostrar correlações salvas
                </button>
              ) : null}
            </>
          ) : (
            <p className="muted">
              Nenhum candidato correlacionado ainda — aguarde trocas de
              personagem entre polls.
            </p>
          )}
        </div>
      ) : (
        <>
          {enemyGuildLayout ? (
            <p className="muted small enemy-scan-intro">
              Um painel por guild (Settings 1 e 2): expanda cada personagem do
              roster para ver possíveis alts e confiança.
            </p>
          ) : null}
          <label className="scan-monitorado-filter">
            <span className="muted small">
              {enemyGuildLayout ? "Filtrar personagem" : "Monitorado ou possível alt"}
            </span>
            <input
              type="text"
              className="settings-input"
              placeholder={
                enemyGuildLayout
                  ? "Nome no roster…"
                  : "Filtrar monitorado ou alt…"
              }
              value={monitoradoFilter}
              onChange={(e) => setMonitoradoFilter(e.target.value)}
            />
          </label>
          {enemyGuildLayout ? (
            enemyGuildColumns.length === 0 ? (
              <p className="muted">Configure as guilds 1 e 2 em Settings.</p>
            ) : (
              <div className="grid-2 enemy-scan-grid">
                {enemyGuildColumns.map((guildName) => {
                  const globalCol = guildUsesGlobalServerScan(
                    guildName,
                    settings,
                  );
                  const useGlobalData =
                    globalCol &&
                    serverScanEnabled &&
                    serverScanRows.length > 0;
                  return (
                    <EnemyScanGuildColumn
                      key={guildName}
                      guildName={guildName}
                      members={enemiesForGuild(enemies, guildName)}
                      rows={scanRowsForGuild(guildName)}
                      dataSourceLabel={
                        useGlobalData
                          ? "Scan global (whoisonline)"
                          : globalCol
                            ? "Scan enemy (fallback)"
                            : "Scan enemy"
                      }
                      expandedSubjects={expandedSubjects}
                      onToggleSubject={toggleGuildSubject}
                      multiWorld={
                        useGlobalData &&
                        new Set(serverScanRows.map((r) => r.world)).size > 1
                      }
                    />
                  );
                })}
              </div>
            )
          ) : groupedByMonitorado.length === 0 ? (
            <p className="muted small">
              Nenhuma linha para “{monitoradoFilter.trim()}”.
            </p>
          ) : (
            <ul className="scan-accordion">
              {groupedByMonitorado.map(([subject, candidates]) => (
                <ScanSubjectAccordionItem
                  key={subject}
                  subject={subject}
                  candidates={candidates}
                  open={expandedSubjects.has(subject)}
                  onToggle={() => toggleMonitorado(subject)}
                  multiWorld={multiWorld}
                />
              ))}
            </ul>
          )}
        </>
      )}
    </>
  );
}

type TabId =
  | "matches"
  | "enemies"
  | "damage"
  | "active"
  | "serverHunting"
  | "serverScan"
  | "pzlock"
  | "scan"
  | "logs"
  | "rules"
  | "settings";
type EnemyOnlyView =
  | "status"
  | "damage"
  | "active"
  | "serverHunting"
  | "serverScan"
  | "pzlock"
  | "scan"
  | "logs"
  | "settings";

function AppTitle({ onlyEnemy }: { onlyEnemy: boolean }) {
  if (onlyEnemy) {
    return <h1 className="app-title">Nofear</h1>;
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
  scanStatus,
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
  scanStatus: import("./api.js").ScanPollStatus | null;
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
  const [guild2Draft, setGuild2Draft] = useState(settings.enemyGuildName2);
  const [guild3Draft, setGuild3Draft] = useState(settings.enemyGuildName3);
  const [pollDraft, setPollDraft] = useState(settings.pollIntervalSeconds);
  const [jitterDraft, setJitterDraft] = useState(settings.jitterSeconds);
  const [scanMinDraft, setScanMinDraft] = useState(settings.scanMinConfidence);
  const [scanPollDraft, setScanPollDraft] = useState(
    settings.scanPollIntervalSeconds,
  );
  const [scanJitterDraft, setScanJitterDraft] = useState(
    settings.scanJitterSeconds,
  );

  useEffect(() => setGuildDraft(settings.enemyGuildName), [settings.enemyGuildName]);
  useEffect(
    () => setGuild2Draft(settings.enemyGuildName2),
    [settings.enemyGuildName2],
  );
  useEffect(
    () => setGuild3Draft(settings.enemyGuildName3),
    [settings.enemyGuildName3],
  );
  useEffect(
    () => setPollDraft(settings.pollIntervalSeconds),
    [settings.pollIntervalSeconds],
  );
  useEffect(() => setJitterDraft(settings.jitterSeconds), [settings.jitterSeconds]);
  useEffect(
    () => setScanMinDraft(settings.scanMinConfidence),
    [settings.scanMinConfidence],
  );
  useEffect(
    () => setScanPollDraft(settings.scanPollIntervalSeconds),
    [settings.scanPollIntervalSeconds],
  );
  useEffect(
    () => setScanJitterDraft(settings.scanJitterSeconds),
    [settings.scanJitterSeconds],
  );

  const scanSummary =
    scanStatus?.lastScanAt != null
      ? `Último scan ${formatWhen(scanStatus.lastScanAt)}`
      : "Scan: aguardando primeiro ciclo (roster vem do poll da guild)";
  const nextScan =
    scanStatus?.nextScanAt != null
      ? ` · próximo ~${formatWhen(scanStatus.nextScanAt)}`
      : "";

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
        title="Guilds inimigas"
        description="Nomes exatos no site Aldeia (roster). Guilds 1–2 na aba Enemy Status; as três na aba Damage."
      >
        <SettingField
          label="Guild principal"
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
        <SettingField
          label="Segunda guild (opcional)"
          hint="Deixe vazio para monitorar só a principal. Tab ou clique fora para salvar."
        >
          <input
            className="settings-input"
            type="text"
            value={guild2Draft}
            onChange={(e) => setGuild2Draft(e.target.value)}
            onBlur={() => {
              const trimmed = guild2Draft.trim();
              if (trimmed !== settings.enemyGuildName2) {
                patch({ enemyGuildName2: trimmed });
              }
            }}
            placeholder="El Bravos"
          />
        </SettingField>
        <SettingField
          label="Terceira guild"
          hint="Usada no poll e na aba Damage (ex. Nofear). Tab ou clique fora para salvar."
        >
          <input
            className="settings-input"
            type="text"
            value={guild3Draft}
            onChange={(e) => setGuild3Draft(e.target.value)}
            onBlur={() => {
              const trimmed = guild3Draft.trim();
              if (trimmed !== settings.enemyGuildName3) {
                patch({ enemyGuildName3: trimmed });
              }
            }}
            placeholder="Nofear"
          />
        </SettingField>
      </SettingsSection>

      <SettingsSection
        title="Alertas — enemy list"
        description="Online, level up, morte (queda de level no poll), Pz lock (kill PvP em deaths.php, até ~1 ciclo de atraso) e Caçando — neste navegador com a página aberta."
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
        <SettingToggle
          label="Registrar Caçando nos Logs"
          hint="Só afeta a aba Logs; som/notificação de Caçando segue os toggles acima."
          checked={settings.logHuntingEnabled}
          onChange={(v) => patch({ logHuntingEnabled: v })}
        />
      </SettingsSection>

      <div
        className={
          scanStatus?.lastError
            ? "settings-status settings-status--warn"
            : "settings-status"
        }
      >
        <div>
          <strong>Scan (whoisonline)</strong>
          <p className="muted small">
            {scanSummary}
            {nextScan}
          </p>
        </div>
        {scanStatus?.lastError ? (
          <span className="settings-status__badge">Erro no último scan</span>
        ) : (
          <span className="settings-status__badge settings-status__badge--ok">
            OK
          </span>
        )}
      </div>
      {scanStatus?.lastError ? (
        <p className="alert alert-warn">{scanStatus.lastError}</p>
      ) : null}

      <SettingsSection
        title="Scan de alts"
        description="Correlaciona saída/entrada no whoisonline — poll próprio, só varre whoisonline (independente do intervalo da enemy list). Lista extra na aba Scan."
      >
        <SettingToggle
          label="Ativar scan automático"
          checked={settings.scanEnabled ?? true}
          onChange={(v) => patch({ scanEnabled: v })}
        />
        <SettingToggle
          label="Ativar Server Scan"
          hint="Correlaciona alts de todo o whoisonline (todos os worlds), não só a enemy list."
          checked={settings.serverScanEnabled ?? true}
          onChange={(v) => patch({ serverScanEnabled: v })}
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
        <div className="settings-grid-2">
          <SettingField
            label="Intervalo do scan (s)"
            hint="Mín. 20. Só whoisonline; não altera o poll da enemy list."
          >
            <input
              className="settings-input"
              type="number"
              min={20}
              max={600}
              value={scanPollDraft}
              onChange={(e) => setScanPollDraft(Number(e.target.value))}
              onBlur={() => {
                const n = Math.min(600, Math.max(20, scanPollDraft));
                if (n !== settings.scanPollIntervalSeconds) {
                  patch({ scanPollIntervalSeconds: n });
                }
              }}
            />
          </SettingField>
          <SettingField label="Jitter do scan ± (s)" hint="0 a 120">
            <input
              className="settings-input"
              type="number"
              min={0}
              max={120}
              value={scanJitterDraft}
              onChange={(e) => setScanJitterDraft(Number(e.target.value))}
              onBlur={() => {
                const n = Math.min(120, Math.max(0, scanJitterDraft));
                if (n !== settings.scanJitterSeconds) {
                  patch({ scanJitterSeconds: n });
                }
              }}
            />
          </SettingField>
        </div>
      </SettingsSection>

      <SettingsSection
        title="Frequência de atualização"
        description="Intervalo do poll principal (enemy list / bazaar) — não controla o scan de alts."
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
  const [scanStatus, setScanStatus] = useState<
    import("./api.js").ScanPollStatus | null
  >(null);
  const [serverScanStatus, setServerScanStatus] = useState<
    import("./api.js").ScanPollStatus | null
  >(null);
  const [form, setForm] = useState(emptyRuleForm);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [imageLib, setImageLib] = useState<{
    count: number;
    lastUpdated: string | null;
  } | null>(null);
  const [syncingImages, setSyncingImages] = useState(false);
  const [enemyOnlyView, setEnemyOnlyView] =
    useState<EnemyOnlyView>("serverHunting");
  const [alertLogs, setAlertLogs] = useState<EnemyLogEntry[]>(() =>
    loadStoredEnemyLogs(),
  );
  const [pzlocks, setPzlocks] = useState<EnemyPzlockEntry[]>([]);
  const [serverHuntingPlayers, setServerHuntingPlayers] = useState<
    ServerOnlinePlayer[]
  >([]);
  const [serverHuntingStats, setServerHuntingStats] =
    useState<ServerHuntingStats>({ online: 0, hunting: 0, unique: 0 });
  const [serverHuntingFilter, setServerHuntingFilter] =
    useState<ServerHuntingFilter>("online");
  const [enemyVocationFilter, setEnemyVocationFilter] = useState<
    Set<VocationBucket>
  >(() => new Set());
  const [huntingVocationFilter, setHuntingVocationFilter] = useState<
    Set<VocationBucket>
  >(() => new Set());
  const toggleEnemyVocation = useCallback((bucket: VocationBucket) => {
    setEnemyVocationFilter((prev) => toggleVocationInSet(prev, bucket));
  }, []);
  const toggleHuntingVocation = useCallback((bucket: VocationBucket) => {
    setHuntingVocationFilter((prev) => toggleVocationInSet(prev, bucket));
  }, []);
  const [sseReconnecting, setSseReconnecting] = useState(false);
  const enemiesSnapshotRef = useRef<Map<string, EnemyMember> | null>(null);
  const pzlockIdsRef = useRef<Set<number> | null>(null);

  const onlyEnemy = settings?.onlyEnemyList ?? true;
  const scanEnabled = settings?.scanEnabled ?? true;
  const serverScanEnabled = settings?.serverScanEnabled ?? true;
  const enemyOnlineCount = enemies.filter((e) => e.online).length;
  const serverHuntingCount = serverHuntingStats.hunting;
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
      scanStatus={scanStatus}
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

  const refetchLiveData = useCallback(() => {
    void api.getEnemies().then((e) => setEnemies(e.enemies));
    void api.getEnemyPzlocks().then((p) => setPzlocks(p.pzlocks));
    void api.getServerHunting().then((r) => {
      setServerHuntingPlayers(r.players);
      setServerHuntingStats(r.stats);
    });
    void api.getStatus().then((s) => {
      setStatus(s.status);
      setScanStatus(s.scanStatus);
      setServerScanStatus(s.serverScanStatus);
      setSettings(normalizeAppSettings(s.settings));
    });
    if (!onlyEnemy) {
      void api.getMatches().then((m) => setMatches(m.matches));
    }
  }, [onlyEnemy]);

  useEffect(() => {
    void api
      .getSettings()
      .then((s) => setSettings(normalizeAppSettings(s.settings)));
    refetchLiveData();
  }, [refetchLiveData]);

  useEffect(() => {
    let es: EventSource | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let attempt = 0;
    let disposed = false;

    const handleMessage = (ev: MessageEvent) => {
      try {
        const data = JSON.parse(ev.data as string) as
          | { type: "matches"; matches: Match[] }
          | { type: "status"; status: PollStatus }
          | { type: "settings"; settings: AppSettings }
          | { type: "enemyStatus"; enemies: EnemyMember[] }
          | { type: "enemyPzlock"; pzlocks: EnemyPzlockEntry[] }
          | {
              type: "serverHunting";
              serverHunting: {
                players: ServerOnlinePlayer[];
                stats: ServerHuntingStats;
              };
            }
          | {
              type: "scanStatus";
              scanStatus: import("./api.js").ScanPollStatus;
            }
          | {
              type: "serverScanStatus";
              serverScanStatus: import("./api.js").ScanPollStatus;
            };
        if (data.type === "matches") setMatches(data.matches);
        if (data.type === "status") setStatus(data.status);
        if (data.type === "scanStatus") setScanStatus(data.scanStatus);
        if (data.type === "serverScanStatus") {
          setServerScanStatus(data.serverScanStatus);
        }
        if (data.type === "settings")
          setSettings(normalizeAppSettings(data.settings));
        if (data.type === "enemyStatus") setEnemies(data.enemies);
        if (data.type === "enemyPzlock") setPzlocks(data.pzlocks);
        if (data.type === "serverHunting") {
          setServerHuntingPlayers(data.serverHunting.players);
          setServerHuntingStats(data.serverHunting.stats);
        }
      } catch {
        /* heartbeat */
      }
    };

    const connect = () => {
      if (disposed) return;
      es?.close();
      es = new EventSource("/api/events");
      es.onmessage = handleMessage;
      es.onopen = () => {
        attempt = 0;
        setSseReconnecting(false);
        setError((prev) =>
          prev?.startsWith("Reconectando") || prev?.includes("SSE")
            ? null
            : prev,
        );
      };
      es.onerror = () => {
        es?.close();
        es = null;
        void (async () => {
          try {
            await api.getSession();
          } catch {
            disposed = true;
            if (reconnectTimer) clearTimeout(reconnectTimer);
            return;
          }
          setSseReconnecting(true);
          const delay = Math.min(15_000, 2000 * 2 ** attempt);
          attempt += 1;
          setError(`Reconectando ao servidor… (tentativa ${attempt})`);
          refetchLiveData();
          reconnectTimer = setTimeout(connect, delay);
        })();
      };
    };

    connect();

    return () => {
      disposed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      es?.close();
    };
  }, [refetchLiveData]);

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
    const { nextMap, logs } = processEnemyListAlerts(
      enemiesSnapshotRef.current,
      enemies,
      settings,
    );
    enemiesSnapshotRef.current = nextMap;
    appendAlertLogs(logs);
  }, [enemies, settings, appendAlertLogs]);

  useEffect(() => {
    if (!settings) return;
    const { nextIds, logs } = processEnemyPzlockAlerts(
      pzlockIdsRef.current,
      pzlocks,
      settings,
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

  const tabItems: {
    id: TabId;
    label: React.ReactNode;
    ariaLabel?: string;
  }[] = [
    {
      id: "matches",
      label: (
        <>
          <TabIconTag /> Matches ativos
        </>
      ),
    },
    {
      id: "serverHunting",
      label: (
        <>
          <TabIconGlobe /> Hunting
        </>
      ),
    },
    {
      id: "serverScan",
      label: (
        <>
          <TabIconGlobe /> Scan
        </>
      ),
    },
    {
      id: "enemies",
      label: (
        <>
          <TabIconUsers /> Enemy Status
        </>
      ),
    },
    {
      id: "scan",
      label: (
        <>
          <TabIconSearch /> Scan
        </>
      ),
    },
    {
      id: "damage",
      label: (
        <>
          <TabIconZap /> Damage
        </>
      ),
    },
    {
      id: "active",
      label: (
        <>
          <TabIconActivity /> Active
        </>
      ),
    },
    {
      id: "logs",
      label: (
        <>
          <TabIconScroll /> Logs
        </>
      ),
    },
    {
      id: "rules",
      label: (
        <>
          <TabIconSliders /> Regras
        </>
      ),
    },
    {
      id: "pzlock",
      label: (
        <>
          <TabIconShield /> Pz Lock Now
        </>
      ),
    },
    {
      id: "settings",
      label: <TabIconGear />,
      ariaLabel: "Configurações",
    },
  ];

  const enemyOnlyTabs: {
    id: EnemyOnlyView;
    label: React.ReactNode;
    ariaLabel?: string;
  }[] = [
    {
      id: "serverHunting",
      label: (
        <>
          <TabIconGlobe /> Hunting
        </>
      ),
    },
    {
      id: "serverScan",
      label: (
        <>
          <TabIconGlobe /> Scan
        </>
      ),
    },
    {
      id: "status",
      label: (
        <>
          <TabIconUsers /> Enemy Status
        </>
      ),
    },
    {
      id: "scan",
      label: (
        <>
          <TabIconSearch /> Enemy Scan
        </>
      ),
    },
    {
      id: "damage",
      label: (
        <>
          <TabIconZap /> Damage
        </>
      ),
    },
    {
      id: "active",
      label: (
        <>
          <TabIconActivity /> Active
        </>
      ),
    },
    {
      id: "logs",
      label: (
        <>
          <TabIconScroll /> Logs
        </>
      ),
    },
    {
      id: "pzlock",
      label: (
        <>
          <TabIconShield /> Pz Lock Now
        </>
      ),
    },
    {
      id: "settings",
      label: <TabIconGear />,
      ariaLabel: "Configurações",
    },
  ];

  const tabCountBadge = (id: TabId | EnemyOnlyView) => {
    if (id === "matches" && matches.length > 0) {
      return <span className="badge">{matches.length}</span>;
    }
    if (
      (id === "enemies" || id === "status") &&
      enemyOnlineCount > 0
    ) {
      return <span className="badge">{enemyOnlineCount}</span>;
    }
    if (id === "serverHunting" && serverHuntingCount > 0) {
      return <span className="badge">{serverHuntingCount}</span>;
    }
    if (id === "pzlock" && pzlockCount > 0) {
      return <span className="badge">{pzlockCount}</span>;
    }
    return null;
  };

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
          {enemyOnlyTabs.map(({ id, label, ariaLabel }) => (
            <button
              key={id}
              type="button"
              className={enemyOnlyView === id ? "tab active" : "tab"}
              aria-label={ariaLabel}
              title={ariaLabel}
              onClick={() => setEnemyOnlyView(id)}
            >
              {label}
              {tabCountBadge(id)}
            </button>
          ))}
        </nav>
      ) : (
        <nav className="tabs">
          {tabItems.map(({ id, label, ariaLabel }) => (
            <button
              key={id}
              type="button"
              className={tab === id ? "tab active" : "tab"}
              aria-label={ariaLabel}
              title={ariaLabel}
              onClick={() => setTab(id)}
            >
              {label}
              {tabCountBadge(id)}
            </button>
          ))}
        </nav>
      )}

      {error ? (
        <div
          className={
            sseReconnecting ? "alert alert-warn" : "alert alert-error"
          }
        >
          {error}
        </div>
      ) : null}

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
        <section className="panel panel--enemy-status">
          <EnemyStatusPanel
            enemies={enemies}
            settings={settings}
            vocationFilter={enemyVocationFilter}
            pzlocks={pzlocks}
            onVocationToggle={toggleEnemyVocation}
          />
        </section>
      )}

      {onlyEnemy && enemyOnlyView === "damage" && (
        <section className="panel panel--damage">
          <DamagePanel enemies={enemies} settings={settings} />
        </section>
      )}

      {onlyEnemy && enemyOnlyView === "active" && (
        <section className="panel panel--active">
          <ActivePanel
            settings={settings}
            pollIntervalSeconds={settings?.pollIntervalSeconds ?? 75}
            lastPollAt={status?.lastPollAt ?? null}
          />
        </section>
      )}

      {onlyEnemy && enemyOnlyView === "serverHunting" && (
        <section className="panel">
          <ServerHuntingPanelHeading
            stats={serverHuntingStats}
            players={serverHuntingPlayers}
            activeBuckets={huntingVocationFilter}
            onVocationToggle={toggleHuntingVocation}
          />
          <div className="filter-row" role="tablist" aria-label="Filtro">
            {(
              [
                ["online", "Online"],
                ["hunting", "Caçando"],
                ["all", "Todos"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={serverHuntingFilter === id}
                className={
                  serverHuntingFilter === id ? "tab tab--inline active" : "tab tab--inline"
                }
                onClick={() => setServerHuntingFilter(id)}
              >
                {label}
              </button>
            ))}
          </div>
          <ServerHuntingTable
            players={serverHuntingPlayers}
            filter={serverHuntingFilter}
            vocationFilter={huntingVocationFilter}
            pzlocks={pzlocks}
          />
        </section>
      )}

      {onlyEnemy && enemyOnlyView === "pzlock" && (
        <section className="panel panel--pzlock">
          <EnemyPzlockPanel
            pzlocks={pzlocks}
            settings={settings}
            enemies={enemies}
          />
        </section>
      )}

      {onlyEnemy && enemyOnlyView === "serverScan" && (
        <section className="panel">
          <ScanAltPanel
            mode="server"
            enemies={enemies}
            scanEnabled={scanEnabled}
            serverScanEnabled={serverScanEnabled}
            scanPollIntervalSeconds={settings?.scanPollIntervalSeconds ?? 37}
            lastScanAt={serverScanStatus?.lastScanAt ?? null}
            setError={setError}
          />
        </section>
      )}

      {onlyEnemy && enemyOnlyView === "scan" && (
        <section className="panel panel--enemy-scan">
          <ScanAltPanel
            layout="enemyGuilds"
            settings={settings}
            enemies={enemies}
            scanEnabled={scanEnabled}
            serverScanEnabled={serverScanEnabled}
            scanPollIntervalSeconds={settings?.scanPollIntervalSeconds ?? 37}
            lastScanAt={scanStatus?.lastScanAt ?? null}
            lastServerScanAt={serverScanStatus?.lastScanAt ?? null}
            setError={setError}
          />
        </section>
      )}

      {onlyEnemy && enemyOnlyView === "logs" && (
        <section className="panel panel--fill">
          <h2>Logs</h2>
          <EnemyLogsPanel logs={alertLogs} onClear={clearAlertLogs} />
        </section>
      )}

      {onlyEnemy && enemyOnlyView === "settings" && settingsPanel}

      {!onlyEnemy && tab === "enemies" && (
        <section className="panel panel--enemy-status">
          <EnemyStatusPanel
            enemies={enemies}
            settings={settings}
            vocationFilter={enemyVocationFilter}
            pzlocks={pzlocks}
            onVocationToggle={toggleEnemyVocation}
          />
        </section>
      )}

      {!onlyEnemy && tab === "damage" && (
        <section className="panel panel--damage">
          <DamagePanel enemies={enemies} settings={settings} />
        </section>
      )}

      {!onlyEnemy && tab === "active" && (
        <section className="panel panel--active">
          <ActivePanel
            settings={settings}
            pollIntervalSeconds={settings?.pollIntervalSeconds ?? 75}
            lastPollAt={status?.lastPollAt ?? null}
          />
        </section>
      )}

      {!onlyEnemy && tab === "serverHunting" && (
        <section className="panel">
          <ServerHuntingPanelHeading
            stats={serverHuntingStats}
            players={serverHuntingPlayers}
            activeBuckets={huntingVocationFilter}
            onVocationToggle={toggleHuntingVocation}
          />
          <div className="filter-row" role="tablist" aria-label="Filtro">
            {(
              [
                ["online", "Online"],
                ["hunting", "Caçando"],
                ["all", "Todos"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={serverHuntingFilter === id}
                className={
                  serverHuntingFilter === id ? "tab tab--inline active" : "tab tab--inline"
                }
                onClick={() => setServerHuntingFilter(id)}
              >
                {label}
              </button>
            ))}
          </div>
          <ServerHuntingTable
            players={serverHuntingPlayers}
            filter={serverHuntingFilter}
            vocationFilter={huntingVocationFilter}
            pzlocks={pzlocks}
          />
        </section>
      )}

      {!onlyEnemy && tab === "pzlock" && (
        <section className="panel panel--pzlock">
          <EnemyPzlockPanel
            pzlocks={pzlocks}
            settings={settings}
            enemies={enemies}
          />
        </section>
      )}

      {!onlyEnemy && tab === "serverScan" && (
        <section className="panel">
          <ScanAltPanel
            mode="server"
            enemies={enemies}
            scanEnabled={scanEnabled}
            serverScanEnabled={serverScanEnabled}
            scanPollIntervalSeconds={settings?.scanPollIntervalSeconds ?? 37}
            lastScanAt={serverScanStatus?.lastScanAt ?? null}
            setError={setError}
          />
        </section>
      )}

      {!onlyEnemy && tab === "scan" && (
        <section className="panel">
          <ScanAltPanel
            enemies={enemies}
            scanEnabled={scanEnabled}
            scanPollIntervalSeconds={settings?.scanPollIntervalSeconds ?? 37}
            lastScanAt={scanStatus?.lastScanAt ?? null}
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
        <section className="panel panel--fill">
          <h2>Logs</h2>
          <EnemyLogsPanel logs={alertLogs} onClear={clearAlertLogs} />
        </section>
      )}

      {!onlyEnemy && tab === "settings" ? settingsPanel : null}
    </div>
  );
}