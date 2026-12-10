import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import AuthShell from "../../components/auth/AuthShell";
import CreateAccountForm from "../../components/auth/CreateAccountForm";
import ForgotPasswordPanel from "../../components/auth/ForgotPasswordPanel";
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
  // Creating an account and recovering a password are offered where there is a server that can do them (Firebase).
  const firebase = persistenceConfig.mode === "firebase";
  const [view, setView] = useState<"signin" | "create" | "forgot">("signin");
  const title = view === "create" ? "Criar conta" : view === "forgot" ? "Recuperar senha" : "Entrar";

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
          <h2 className="auth-card__title">{title}</h2>
          <p className="auth-card__lead">{view === "create" ? "Sua conta começa como colaborador." : "Use sua conta da Devlife."}</p>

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

          {view === "signin" && <SignInForm next={next} />}
          {firebase && view === "create" && <CreateAccountForm next={next} />}
          {firebase && view === "forgot" && <ForgotPasswordPanel onDone={() => setView("signin")} />}

          {firebase && (
            <p className="auth-card__lead" data-testid="login-firebase-links">
              {view === "signin" ? (
                <>
                  <Button type="button" size="sm" variant="neutral" subtle onClick={() => setView("forgot")}>Esqueci minha senha</Button>{" "}
                  <Button type="button" size="sm" variant="neutral" subtle onClick={() => setView("create")}>Criar conta</Button>
                </>
              ) : (
                <Button type="button" size="sm" variant="neutral" subtle onClick={() => setView("signin")}>Já tenho conta</Button>
              )}
            </p>
          )}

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
