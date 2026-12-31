import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import AuthShell from "../../components/auth/AuthShell";
import {
  extractAndScrubPasswordResetCode,
  parseAuthModeParam,
  serializeAuthModeParam,
  type AuthViewMode,
} from "../../components/auth/authNavigation";
import CreateAccountForm from "../../components/auth/CreateAccountForm";
import ForgotPasswordPanel from "../../components/auth/ForgotPasswordPanel";
import ResetPasswordConfirmPanel from "../../components/auth/ResetPasswordConfirmPanel";
import SignInForm from "../../components/auth/SignInForm";
import Button from "../../components/ui/Button";
import { useRuntimeHealth } from "../../hooks/useRuntimeHealth";
import { persistenceConfig } from "../../persistence/config";
import { restoreSession } from "../../platform/auth/sessionService";
import { readToken } from "../../platform/auth/tokenStore";

export default function Login() {
  const [params, setParams] = useSearchParams();
  const next = params.get("next");
  const runtime = useRuntimeHealth();
  const [retrying, setRetrying] = useState(false);
  const supportsSelfServiceAuth =
    persistenceConfig.mode === "firebase" || persistenceConfig.mode === "local";

  const [capturedOobCode, setCapturedOobCode] = useState<string | null>(() => {
    if (typeof window === "undefined") return null;
    return extractAndScrubPasswordResetCode(
      window.location.search,
      window.location.pathname,
      (cleanUrl) => window.history.replaceState(null, "", cleanUrl),
    );
  });

  const view: AuthViewMode = supportsSelfServiceAuth
    ? parseAuthModeParam(params.get("modo"))
    : "signin";

  function selectView(nextView: AuthViewMode) {
    setCapturedOobCode(null);
    const updated = new URLSearchParams(params);
    const serialized = serializeAuthModeParam(nextView);
    if (serialized) updated.set("modo", serialized);
    else updated.delete("modo");
    updated.delete("reset");
    setParams(updated, { replace: false });
  }

  const isConfirmingReset = Boolean(capturedOobCode && persistenceConfig.mode === "firebase");
  const title = isConfirmingReset
    ? "Definir nova senha"
    : view === "create"
      ? "Criar conta"
      : view === "forgot"
        ? "Recuperar senha"
        : "Entrar";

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

  const resetCompletedBanner = params.get("reset") === "1" && view === "signin";

  return (
    <AuthShell>
      <div className="auth-card">
        {supportsSelfServiceAuth && !isConfirmingReset && (
          <div className="auth-tabs" role="tablist" aria-label="Opções de acesso à conta">
            {(
              [
                ["signin", "Entrar"],
                ["create", "Criar conta"],
                ["forgot", "Recuperar senha"],
              ] as const
            ).map(([tabId, label]) => {
              const selected = view === tabId;
              return (
                <button
                  key={tabId}
                  id={`auth-tab-${tabId}`}
                  type="button"
                  role="tab"
                  className="auth-tabs__tab"
                  aria-selected={selected}
                  aria-controls="auth-panel"
                  tabIndex={selected ? 0 : -1}
                  onClick={() => selectView(tabId)}
                >
                  {label}
                </button>
              );
            })}
          </div>
        )}

        <div
          id="auth-panel"
          className="auth-card__body"
          role={supportsSelfServiceAuth && !isConfirmingReset ? "tabpanel" : undefined}
          aria-labelledby={
            supportsSelfServiceAuth && !isConfirmingReset ? `auth-tab-${view}` : undefined
          }
        >
          <h1 className="auth-card__title">{title}</h1>
          <p className="auth-card__lead">
            {isConfirmingReset
              ? "Crie uma senha forte para concluir a recuperação da sua conta."
              : view === "create"
                ? "Sua conta começa como colaborador."
                : view === "forgot"
                  ? "Recupere o acesso à sua conta com segurança."
                  : "Use sua conta da Devlife."}
          </p>

          {resetCompletedBanner && (
            <p className="auth-note auth-note--success" role="status">
              Sua senha foi redefinida. Entre abaixo com a nova credencial.
            </p>
          )}

          {unavailable && (
            <div className="auth-banner" role="alert" data-testid="login-unavailable">
              <p>
                <strong>O serviço Devlife está temporariamente indisponível.</strong>
                <br />
                Tentando reconectar…
              </p>

              <Button size="sm" onClick={() => void retry()} disabled={retrying}>
                {retrying ? "Tentando novamente…" : "Tentar novamente"}
              </Button>

              <p className="auth-banner__detail" data-testid="login-unavailable-detail">
                {runtime.health && runtime.health.database === "DOWN"
                  ? "O serviço respondeu, mas o banco de dados está temporariamente indisponível."
                  : "Verifique sua conexão de rede ou tente novamente em instantes."}
              </p>
            </div>
          )}

          {isConfirmingReset && capturedOobCode ? (
            <ResetPasswordConfirmPanel
              oobCode={capturedOobCode}
              onRequestNewLink={() => selectView("forgot")}
              onCompleted={() => {
                setCapturedOobCode(null);
                const updated = new URLSearchParams(params);
                updated.delete("modo");
                updated.set("reset", "1");
                setParams(updated, { replace: true });
                toast.success("Senha redefinida com sucesso", {
                  description: "Agora entre com sua nova senha.",
                });
              }}
            />
          ) : (
            <>
              {view === "signin" && <SignInForm next={next} />}
              {supportsSelfServiceAuth && view === "create" && <CreateAccountForm next={next} />}
              {supportsSelfServiceAuth && view === "forgot" && (
                <ForgotPasswordPanel onDone={() => selectView("signin")} />
              )}
            </>
          )}

          {persistenceConfig.mode === "local" && (
            <p className="auth-card__lead auth-local-hint" data-testid="login-local-hint">
              Modo local: contas de demonstração <strong>brandassi</strong>, <strong>estudante</strong> e{" "}
              <strong>gestor</strong>, senha <strong>devlife</strong>. Cada conta guarda os próprios dados
              neste navegador.
            </p>
          )}
        </div>
      </div>
    </AuthShell>
  );
}
