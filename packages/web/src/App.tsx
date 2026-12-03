import { useCallback, useEffect, useRef, useState } from "react";
import {
  api,
  type AppSettings,
  type Match,
  type PollStatus,
  type Rule,
  type EnemyMember,
  BAZAAR_TYPES,
  LEVEL_UP_BADGE_MS,
  TITLE_BAZAAR,
  TITLE_ENEMY_ONLY,
  type UnitKind,
  type BazaarType,
} from "./api";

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
  return (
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
  );
}

function isLevelUpBadgeActive(m: EnemyMember, now = Date.now()): boolean {
  if (!m.leveledUpAt) return false;
  return now - Date.parse(m.leveledUpAt) < LEVEL_UP_BADGE_MS;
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
        da guild em Configurações ({guildName || "—"}).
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
          <th>Upou</th>
        </tr>
      </thead>
      <tbody>
        {enemies.map((m) => {
          const up = isLevelUpBadgeActive(m);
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

type TabId = "matches" | "enemies" | "rules" | "settings";

function AppTitle({ onlyEnemy }: { onlyEnemy: boolean }) {
  if (onlyEnemy) {
    return (
      <h1 className="app-title">
        <span className="badge badge-brand">A Firma</span>
        <span className="app-title__suffix">Enemy list</span>
      </h1>
    );
  }
  return <h1>{TITLE_BAZAAR}</h1>;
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
  return (
    <section className="panel settings">
      <h2>Modo do app</h2>
      <label className="toggle">
        <input
          type="checkbox"
          checked={settings.onlyEnemyList}
          onChange={(e) =>
            void api
              .patchSettings({ onlyEnemyList: e.target.checked })
              .then((s) => {
                setSettings(s.settings);
                if (s.settings.onlyEnemyList) setTab("enemies");
              })
          }
        />
        <span>Somente Enemy list (esconde Trade Bazaar)</span>
      </label>

      <h2>Alertas</h2>
      <label className="toggle">
        <input
          type="checkbox"
          checked={settings.soundEnabled}
          onChange={(e) =>
            void api
              .patchSettings({ soundEnabled: e.target.checked })
              .then((s) => setSettings(s.settings))
          }
        />
        <span>Som no Windows (beep)</span>
      </label>
      <label className="toggle">
        <input
          type="checkbox"
          checked={settings.desktopNotifyEnabled}
          onChange={(e) =>
            void api
              .patchSettings({ desktopNotifyEnabled: e.target.checked })
              .then((s) => setSettings(s.settings))
          }
        />
        <span>Notificação desktop</span>
      </label>

      {!settings.onlyEnemyList ? (
        <>
          <h2>Ícones do bazaar</h2>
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
              : "Varrer trade e atualizar ícones"}
          </button>
        </>
      ) : null}

      <h2>Inimigos (guild)</h2>
      <label>
        Nome da guild no site
        <input
          type="text"
          value={settings.enemyGuildName}
          onChange={(e) =>
            void api
              .patchSettings({ enemyGuildName: e.target.value })
              .then((s) => setSettings(s.settings))
          }
          placeholder="Exercito Vermelho"
        />
      </label>
      <p className="muted small">
        Lista de membros, nível e presença online atualizados a cada poll.
      </p>

      <h2>Polling</h2>
      <label>
        Intervalo base (segundos)
        <input
          type="number"
          min={30}
          max={600}
          value={settings.pollIntervalSeconds}
          onChange={(e) =>
            void api
              .patchSettings({
                pollIntervalSeconds: Number(e.target.value),
              })
              .then((s) => setSettings(s.settings))
          }
        />
      </label>
      <label>
        Jitter (± segundos)
        <input
          type="number"
          min={0}
          max={120}
          value={settings.jitterSeconds}
          onChange={(e) =>
            void api
              .patchSettings({ jitterSeconds: Number(e.target.value) })
              .then((s) => setSettings(s.settings))
          }
        />
      </label>
      {status?.lastError ? (
        <p className="alert alert-warn">Último erro: {status.lastError}</p>
      ) : null}
    </section>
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

  const onlyEnemy = settings?.onlyEnemyList ?? true;
  const enemyOnlineCount = enemies.filter((e) => e.online).length;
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
    <section className="panel settings">
      <p className="muted">Carregando configurações…</p>
    </section>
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
    void api.getSettings().then((s) => setSettings(s.settings));
    void api.getStatus().then((s) => {
      setStatus(s.status);
      setSettings(s.settings);
    });
    void api.getEnemies().then((e) => setEnemies(e.enemies));

    const es = new EventSource("/api/events");
    es.onmessage = (ev) => {
      try {
        const data = JSON.parse(ev.data) as
          | { type: "matches"; matches: Match[] }
          | { type: "status"; status: PollStatus }
          | { type: "settings"; settings: AppSettings }
          | { type: "enemyStatus"; enemies: EnemyMember[] };
        if (data.type === "matches") setMatches(data.matches);
        if (data.type === "status") setStatus(data.status);
        if (data.type === "settings") setSettings(data.settings);
        if (data.type === "enemyStatus") setEnemies(data.enemies);
      } catch {
        /* heartbeat */
      }
    };
    es.onerror = () =>
      setError("Conexão SSE perdida — recarregue se não atualizar.");
    return () => es.close();
  }, [refreshRules]);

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
    { id: "enemies", label: "Enemy Status" },
    { id: "rules", label: "Regras" },
    { id: "settings", label: "Configurações" },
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

      {!onlyEnemy ? (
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
            {id === "enemies" && enemies.filter((e) => e.online).length > 0 ? (
              <span className="badge">
                {enemies.filter((e) => e.online).length}
              </span>
            ) : null}
          </button>
        ))}
      </nav>
      ) : null}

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

      {(onlyEnemy || tab === "enemies") && (
        <>
          <section className="panel">
            <h2>
              Enemy Status
              {settings?.enemyGuildName ? (
                <span className="muted small">
                  {" "}
                  · {settings.enemyGuildName}
                </span>
              ) : null}
            </h2>
            <EnemyStatusTable
              enemies={enemies}
              guildName={settings?.enemyGuildName ?? ""}
            />
          </section>
          {onlyEnemy ? settingsPanel : null}
        </>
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

      {!onlyEnemy && tab === "settings" ? settingsPanel : null}
    </div>
  );
}