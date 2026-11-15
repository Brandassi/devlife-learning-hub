import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import AuthShell from "../../components/auth/AuthShell";
import BootstrapForm from "../../components/auth/BootstrapForm";
import CreateAccountForm from "../../components/auth/CreateAccountForm";
import ForgotPasswordPanel from "../../components/auth/ForgotPasswordPanel";
import SignInForm from "../../components/auth/SignInForm";
import Button from "../../components/ui/Button";
import { useRuntimeHealth } from "../../hooks/useRuntimeHealth";
import { isBootstrapAvailable } from "../../platform/auth/authenticationService";
import { restoreSession } from "../../platform/auth/sessionService";
import { readToken } from "../../platform/auth/tokenStore";

type Tab = "bootstrap" | "signin" | "register" | "forgot";

const TITLES: Record<Tab, { title: string; lead: string }> = {
  bootstrap: { title: "Primeiro acesso", lead: "Crie o administrador que vai configurar a plataforma." },
  signin: { title: "Entrar", lead: "Use sua conta da UniGCB." },
  register: { title: "Criar conta", lead: "Leva menos de um minuto." },
  forgot: { title: "Esqueci a senha", lead: "Recuperar o acesso à sua conta." },
};

const LABELS: Record<Tab, string> = {
  bootstrap: "Primeiro acesso",
  signin: "Entrar",
  register: "Criar conta",
  forgot: "Esqueci a senha",
};

// The one way in, for administrators and students alike. The card changes only
// by what the person chooses to do; the experience that follows depends on the
// role of the account, which the server decides.
export default function Login() {
  const [params] = useSearchParams();
  const next = params.get("next");

  // undefined: asking the server; null: it did not answer; otherwise whether the
  // platform still waits for its first administrator.
  const [bootstrap, setBootstrap] = useState<boolean | null | undefined>(undefined);
  const [attempt, setAttempt] = useState(0);
  const [chosen, setChosen] = useState<Tab | null>(null);
  const runtime = useRuntimeHealth();
  const [retrying, setRetrying] = useState(false);

  // The service cannot take a sign-in: the bridge does not answer, MySQL is down
  // or the accounts do not work. The page stays usable and says so; it never waits
  // on the server to draw itself.
  const unavailable =
    (bootstrap === null && runtime.health?.status !== "UP") ||
    runtime.connection === "disconnected" ||
    runtime.health?.database === "DOWN" ||
    runtime.health?.authentication === "DOWN";

  // The way back: when the service answers again, ask again what the login needs to
  // know, and, if this browser still holds a session from before the outage, let
  // the server revalidate it and go in. Nobody is signed out by an outage.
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
    setBootstrap(undefined);
    setAttempt((count) => count + 1);
    await runtime.retry();
    setRetrying(false);
  }

  useEffect(() => {
    let current = true;

    isBootstrapAvailable()
      .then((available) => current && setBootstrap(available))
      .catch(() => current && setBootstrap(null));

    return () => {
      current = false;
    };
  }, [attempt, available]);

  const tabs: Tab[] = bootstrap === true ? ["bootstrap", "signin", "register", "forgot"] : ["signin", "register", "forgot"];
  const active: Tab = chosen !== null && tabs.includes(chosen) ? chosen : bootstrap === true ? "bootstrap" : "signin";

  return (
    <AuthShell>
      <div className="auth-card">
        <div role="tablist" aria-label="Acesso à UniGCB" className="auth-tabs">
          {tabs.map((tab) => (
            <button
              key={tab}
              type="button"
              role="tab"
              id={`auth-tab-${tab}`}
              aria-selected={active === tab}
              aria-controls="auth-panel"
              tabIndex={active === tab ? 0 : -1}
              className="auth-tabs__tab"
              onClick={() => setChosen(tab)}
            >
              {LABELS[tab]}
            </button>
          ))}
        </div>

        <div id="auth-panel" role="tabpanel" aria-labelledby={`auth-tab-${active}`} className="auth-card__body">
          <h2 className="auth-card__title">{TITLES[active].title}</h2>
          <p className="auth-card__lead">{TITLES[active].lead}</p>

          {unavailable && (
            <div className="auth-banner" role="alert" data-testid="login-unavailable">
              <p>
                <strong>O serviço UniGCB está temporariamente indisponível.</strong>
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

          {active === "bootstrap" && <BootstrapForm next={next} />}
          {active === "signin" && <SignInForm next={next} />}
          {active === "register" && <CreateAccountForm next={next} />}
          {active === "forgot" && <ForgotPasswordPanel />}
        </div>
      </div>
    </AuthShell>
  );
}
