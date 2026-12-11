import { useCallback, useEffect, useState } from "react";
import { App } from "./App";
import { api, ApiUnauthorizedError } from "./api";
import { LoginScreen } from "./LoginScreen";
import { setUnauthorizedListener } from "./authSession";

export function AuthGate() {
  const [state, setState] = useState<"loading" | "authenticated" | "guest">(
    "loading",
  );

  const refreshSession = useCallback(async () => {
    try {
      await api.getSession();
      setState("authenticated");
    } catch (err) {
      if (err instanceof ApiUnauthorizedError) {
        setState("guest");
        return;
      }
      setState("guest");
    }
  }, []);

  useEffect(() => {
    void refreshSession();
  }, [refreshSession]);

  useEffect(() => {
    setUnauthorizedListener(() => {
      setState("guest");
    });
    return () => setUnauthorizedListener(null);
  }, []);

  if (state === "loading") {
    return (
      <div className="login-page">
        <p className="muted">Carregando…</p>
      </div>
    );
  }

  if (state === "guest") {
    return <LoginScreen onSuccess={() => setState("authenticated")} />;
  }

  return <App />;
}