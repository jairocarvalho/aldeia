import { FormEvent, useState } from "react";
import { api } from "./api";

export function LoginScreen({ onSuccess }: { onSuccess: () => void }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setPending(true);
    try {
      await api.login(password);
      onSuccess();
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Falha ao entrar";
      setError(message);
    } finally {
      setPending(false);
    }
  };

  return (
    <div className="login-page">
      <div className="login-card panel">
        <h1 className="app-title">
          <span className="badge badge-brand">Nofear</span>
          <span className="app-title__suffix">Dashboard</span>
        </h1>
        <p className="muted small">Digite a senha para continuar.</p>
        <form className="login-form" onSubmit={(e) => void submit(e)}>
          <label>
            Senha
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              autoFocus
              disabled={pending}
            />
          </label>
          {error ? (
            <p className="login-form__error" role="alert">
              {error}
            </p>
          ) : null}
          <div className="form-actions">
            <button type="submit" disabled={pending || !password}>
              {pending ? "Entrando…" : "Entrar"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}