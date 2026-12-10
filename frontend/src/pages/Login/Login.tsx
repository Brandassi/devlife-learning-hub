import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import AuthShell from "../../components/auth/AuthShell";
import SignInForm from "../../components/auth/SignInForm";
import Button from "../../components/ui/Button";
import { useRuntimeHealth } from "../../hooks/useRuntimeHealth";
import { persistenceConfig } from "../../persistence/config";
import { restoreSession } from "../../platform/auth/sessionService";
import { readToken } from "../../platform/auth/tokenStore";

export default function Login() {
  const [params] = useSearchParams();
  const next = params.get("next");
  const runtime = useRuntimeHealth();
  const [retrying, setRetrying] = useState(false);

  const unavailable =
    runtime.connection === "disconnected" ||
    runtime.health?.database === "DOWN" ||
    runtime.health?.authentication === "DOWN";

  const available = !unavailable && runtime.connection === "connected";

  useEffect(() => {
    if (!available) {
      return;
    }

    if (readToken() !== null) {
      void restoreSession().then((auth) => {
        if (auth.status === "authenticated") {
          window.location.reload();
        }
      });
    }
  }, [available]);

  async function retry() {
    setRetrying(true);
    await runtime.retry();
    setRetrying(false);
  }

  return (
    <AuthShell>
      <div className="auth-card">
        <div id="auth-panel" className="auth-card__body">
          <h2 className="auth-card__title">Entrar</h2>
          <p className="auth-card__lead">Use sua conta da Devlife.</p>

          {unavailable && (
            <div className="auth-banner" role="alert" data-testid="login-unavailable">
              <p>
                <strong>O serviço Devlife está temporariamente indisponível.</strong>
                <br />
                Tentando reconectar...
              </p>

              <Button size="sm" onClick={() => void retry()} disabled={retrying}>
                {retrying ? "Tentando novamente…" : "Tentar novamente"}
              </Button>

              {/* Why, in one line: what the browser tried and what happened. */}
              <p className="auth-banner__detail" data-testid="login-unavailable-detail">
                {runtime.failure
                  ? `${runtime.url} — ${runtime.failure.detail}`
                  : runtime.health && runtime.health.database === "DOWN"
                    ? "O serviço responde, mas o banco de dados não."
                    : `${runtime.url}`}
              </p>
            </div>
          )}

          <SignInForm next={next} />

          {persistenceConfig.mode === "local" && (
            <p className="auth-card__lead" data-testid="login-local-hint">
              Modo local: contas de demonstração <strong>brandassi</strong>, <strong>estudante</strong> e <strong>gestor</strong>, senha{" "}
              <strong>devlife</strong>. Cada conta guarda os próprios dados neste navegador.
            </p>
          )}
        </div>
      </div>
    </AuthShell>
  );
}
