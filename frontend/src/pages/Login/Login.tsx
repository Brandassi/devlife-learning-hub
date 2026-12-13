import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import AuthShell from "../../components/auth/AuthShell";
import AuthViewLinks from "../../components/auth/AuthViewLinks";
import { searchForView, viewFromSearch } from "../../components/auth/authView";
import type { AuthView } from "../../components/auth/authView";
import LocalSignUpNotice from "../../components/auth/LocalSignUpNotice";
import CreateAccountForm from "../../components/auth/CreateAccountForm";
import ForgotPasswordPanel from "../../components/auth/ForgotPasswordPanel";
import SignInForm from "../../components/auth/SignInForm";
import Button from "../../components/ui/Button";
import { useRuntimeHealth } from "../../hooks/useRuntimeHealth";
import { persistenceConfig } from "../../persistence/config";
import { restoreSession } from "../../platform/auth/sessionService";
import { notify } from "../../platform/notifications/notify";
import { readToken } from "../../platform/auth/tokenStore";
import { PASSWORD_RECOVERY_AVAILABLE } from "../../platform/auth/passwordRecovery";

export default function Login() {
  const [params, setParams] = useSearchParams();
  const next = params.get("next");
  const runtime = useRuntimeHealth();
  const [retrying, setRetrying] = useState(false);
  // "Criar conta" and "Esqueci minha senha" are always offered; where a mode cannot do them (the local demo accounts) the
  // screen says so instead of hiding the way in.
  const local = persistenceConfig.mode === "local";
  // The view lives in the address (/login?view=forgot): Back returns to the previous view and a reload stays put.
  const view = viewFromSearch(params);
  const setView = (target: AuthView) => setParams(searchForView(params, target));
  // The password was just reset on Firebase's page and its "Continuar" brought the person back here.
  const justReset = view === "signin" && params.get("reset") === "1";

  useEffect(() => {
    if (justReset) {
      notify.passwordResetDone();
    }
  }, [justReset]);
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
          {view !== "signin" && <AuthViewLinks view={view} onChange={setView} />}

          <h2 className="auth-card__title">{title}</h2>
          <p className="auth-card__lead">
            {view === "create"
              ? "Sua conta começa como colaborador."
              : view === "forgot"
                ? PASSWORD_RECOVERY_AVAILABLE
                  ? "Informe o e-mail da conta e enviaremos um link para criar uma nova senha."
                  : "A recuperação de senha ainda não está disponível neste ambiente."
                : "Use sua conta da Devlife."}
          </p>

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

          {justReset && (
            <p className="auth-note auth-note--success" role="status" data-testid="login-password-reset">
              Senha redefinida. Entre com a nova senha.
            </p>
          )}

          {view === "signin" && <SignInForm next={next} onForgotPassword={() => setView("forgot")} />}
          {view === "create" && (local ? <LocalSignUpNotice /> : <CreateAccountForm next={next} />)}
          {view === "forgot" && <ForgotPasswordPanel />}

          {view === "signin" && <AuthViewLinks view={view} onChange={setView} />}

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
