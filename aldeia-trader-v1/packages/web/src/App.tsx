import { useCallback, useEffect, useRef, useState } from "react";
import {
  api,
  type AppSettings,
  type Match,
  type PollStatus,
  type Rule,
  BAZAAR_TYPES,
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

const PAGE_TITLE = "Aldeia Trade Bazaar";

function titleWithCount(count: number): string {
  return count > 0 ? `(${count}) ${PAGE_TITLE}` : PAGE_TITLE;
}

function useDocumentTitle(matches: Match[]): void {
  const prevCount = useRef<number | null>(null);
  const blinkTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const stopTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const count = matches.length;
    const base = titleWithCount(count);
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
        document.title = PAGE_TITLE;
      };
    }

    const alert = `● ${count} match${count !== 1 ? "es" : ""}`;
    let showAlert = true;
    document.title = `${alert} · ${PAGE_TITLE}`;
    blinkTimer.current = setInterval(() => {
      showAlert = !showAlert;
      document.title = showAlert ? `${alert} · ${PAGE_TITLE}` : base;
    }, 1000);
    stopTimer.current = setTimeout(() => {
      clearBlink();
      document.title = base;
    }, 12_000);

    return () => {
      clearBlink();
      document.title = titleWithCount(matches.length);
    };
  }, [matches]);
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
}: {
  status: PollStatus;
  matchCount: number;
}) {
  return (
    <div className="status-bar">
      <span>Último poll: {formatWhen(status.lastPollAt)}</span>
      <span>Próximo: {formatWhen(status.nextPollAt)}</span>
      <span>Intervalo: {Math.round(status.currentIntervalMs / 1000)}s</span>
      <span>Matches: {matchCount}</span>
      {status.lastDurationMs != null && (
        <span>Fetch: {status.lastDurationMs}ms</span>
      )}
    </div>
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
          <th>Preço</th>
          <th>Limite</th>
          <th>Vendedor</th>
          <th>Termina</th>
          <th></th>
        </tr>
      </thead>
      <tbody>
        {matches.map((m) => (
          <tr key={`${m.ruleId}-${m.listingId}`}>
            <td>{m.ruleName}</td>
            <td>
              #{m.listingId} {m.name}
              {m.perUnitText ? (
                <div className="muted small">{m.perUnitText}</div>
              ) : null}
            </td>
            <td>{formatBrl(m.comparedPrice)}</td>
            <td className="muted small">{m.limitLabel}</td>
            <td>{m.seller}</td>
            <td>{m.endsIn}</td>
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

export function App() {
  const [tab, setTab] = useState<"matches" | "rules" | "settings">("matches");
  const [matches, setMatches] = useState<Match[]>([]);
  const [rules, setRules] = useState<Rule[]>([]);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [status, setStatus] = useState<PollStatus | null>(null);
  const [form, setForm] = useState(emptyRuleForm);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  useDocumentTitle(matches);

  const refreshRules = useCallback(async () => {
    const { rules: r } = await api.getRules();
    setRules(r);
  }, []);

  useEffect(() => {
    void refreshRules();
    void api.getSettings().then((s) => setSettings(s.settings));
    void api.getStatus().then((s) => {
      setStatus(s.status);
      setSettings(s.settings);
    });
    void api.getMatches().then((m) => setMatches(m.matches));

    const es = new EventSource("/api/events");
    es.onmessage = (ev) => {
      try {
        const data = JSON.parse(ev.data) as
          | { type: "matches"; matches: Match[] }
          | { type: "status"; status: PollStatus }
          | { type: "settings"; settings: AppSettings };
        if (data.type === "matches") setMatches(data.matches);
        if (data.type === "status") setStatus(data.status);
        if (data.type === "settings") setSettings(data.settings);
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
    setTab("rules");
  }

  return (
    <div className="app">
      <header className="header">
        <h1>Aldeia Trade Bazaar</h1>
        <p className="subtitle">Monitor local · Pix · várias regras</p>
        {status && <StatusBar status={status} matchCount={matches.length} />}
      </header>

      <nav className="tabs">
        {(
          [
            ["matches", "Matches ativos"],
            ["rules", "Regras"],
            ["settings", "Configurações"],
          ] as const
        ).map(([id, label]) => (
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
          </button>
        ))}
      </nav>

      {error ? <div className="alert alert-error">{error}</div> : null}

      {tab === "matches" && (
        <section className="panel">
          <h2>Listagens dentro do seu limite</h2>
          {matches.length === 0 ? (
            <p className="muted">
              Nenhum match no último ciclo. Ajuste as regras ou aguarde.
            </p>
          ) : null}
          <MatchesTable matches={matches} />
        </section>
      )}

      {tab === "rules" && (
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

      {tab === "settings" && settings && (
        <section className="panel settings">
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
      )}
    </div>
  );
}