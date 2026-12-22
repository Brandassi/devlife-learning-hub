import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import Toaster from "./components/ui/Toaster";
import { persistenceConfig, usesJavaBridge } from "./persistence/config";
import "./index.css";
// The corporate theme (the default): the half generated from index.css, the brand mark, and the hand-written tokens.
// Every rule of the theme is scoped to <html data-theme-preview="bahia-corporate">; the dark theme is index.css alone.
import "virtual:bahia-corporate-generated.css";
import "./theme/brand.css";
import "./theme/bahiaCorporate.css";

// What happens, in this order, every time DevLife opens:
//
//   0. the browser's storage is brought up to date if an earlier version wrote it (never touching
//      the learner's data), and the API URL this browser can really reach is settled: the
//      configured one, or this page's own origin when the dev server proxies /api. The console
//      gets the diagnostics (window.devlifeDiagnostics()) so "unavailable" is never a guess;
//   1. this browser is registered as a device;
//   2. the session is checked with the server;
//   3. nobody signed in: the login page, alone. The learning app, its stores and
//      the synchronization are not loaded at all;
//   4. somebody signed in: the browser's learning data is bound to them (the data of
//      whoever used the browser before is set aside, never deleted), the synchronization
//      starts as that user, and only then
//      the app, so the stores read the browser's storage after MySQL's data is in
//      it (with MySQL down this still resolves: the app starts on the browser's copy).
async function start() {
  // The look of the app (a preview theme the browser may have switched on) is settled before anything is drawn.
  const { installThemePreview } = await import("./platform/theme/themePreview");

  await installThemePreview();

  const { migrateStorage } = await import("./platform/ownership/localOwnership");
  const { installDiagnosticsHelper, updateDiagnostics } = await import("./platform/runtime/startupDiagnostics");

  installDiagnosticsHelper();
  updateDiagnostics({ migration: migrateStorage() });

  const { startDeviceRegistry, takeNewRegistration } = await import("./platform/device/deviceStore");

  startDeviceRegistry();
  const bridge = usesJavaBridge();

  if (bridge) {
    const { resolveApiUrl } = await import("./platform/runtime/apiUrl");
    await resolveApiUrl();
  }

  const { restoreSession, startSessionWatch } = await import("./platform/auth/sessionService");
  const { queueFlash, showFlashes } = await import("./platform/notifications/notify");
  let auth;

  try {
    auth = await restoreSession();
  } catch (error) {
    // A Firebase build without its settings: said plainly, never a silent fallback to some profile.
    const { default: SetupError } = await import("./components/auth/FirebaseSetupError");

    ReactDOM.createRoot(document.getElementById("root")!).render(<SetupError error={error} />);

    return;
  }

  updateDiagnostics(
    { signedInAs: auth.status === "authenticated" ? auth.session.user.id : null },
    auth.status === "authenticated" ? "signed in" : "not signed in",
  );

  const root = ReactDOM.createRoot(document.getElementById("root")!);

  // The toasts that were waiting for this page (signed in, session expired...).
  const announce = () => window.setTimeout(showFlashes, 350);
  // The health poller asks the Java bridge; Firebase has its own signals (the sync status and the connection).
  const startHealthMonitor = bridge ? (await import("./platform/runtime/healthMonitor")).startHealthMonitor : undefined;

  if (auth.status !== "authenticated") {
    const { default: LoginApp } = await import("./pages/Login/LoginApp");

    root.render(
      <React.StrictMode>
        <BrowserRouter>
          <LoginApp />
        </BrowserRouter>
        <Toaster />
      </React.StrictMode>
    );
    announce();
    startHealthMonitor?.();

    return;
  }

  // Every piece of learning data belongs to a user: before any store reads the browser's
  // storage, it must hold this user's data and nobody else's.
  const { bindLocalDataToUser, watchLocalOwner } = await import("./platform/ownership/localOwnership");

  const bound = bindLocalDataToUser(auth.session.user);

  if (bound.result === "failed") {
    const { default: AuthShell } = await import("./components/auth/AuthShell");
    root.render(
      <AuthShell>
        <div className="auth-card">
          <div className="auth-card__body">
            <h1 className="auth-card__title">Não foi possível abrir os dados da conta</h1>
            <p className="auth-card__lead" role="alert">
              A troca de conta foi interrompida. Para proteger seus dados, a sincronização não foi iniciada.
              Não limpe os dados do navegador. Verifique se há espaço disponível e recarregue a página;
              se o problema persistir, procure suporte para recuperar os dados.
            </p>
          </div>
        </div>
      </AuthShell>,
    );
    return;
  }

  watchLocalOwner(auth.session.user.id);
  updateDiagnostics(
    { binding: `binding at sign-in: ${bound.result}${bound.previousOwner ? ` (browser belonged to ${bound.previousOwner})` : ""}` },
    "data bound to the signed-in user",
  );
  startSessionWatch();

  const device = takeNewRegistration();

  if (device) {
    queueFlash({ kind: "device-registered", name: device.name });
  }

  if (persistenceConfig.mode !== "local") {
    const { startSyncAudit } = await import("./platform/sync/syncAudit");
    const { startPersistence } = await import("./persistence/syncService");

    startSyncAudit();

    const { startConflictToasts } = await import("./platform/sync/syncToasts");

    startConflictToasts();

    // Technical news about synchronization is for administrators.
    if (auth.session.user.role === "ADMIN") {
      const { startSyncToasts } = await import("./platform/sync/syncToasts");

      startSyncToasts();
    }

    await startPersistence();

    // What the learner does, as events, sent in batches (and kept, if the bridge is away).
    const { startLearningEvents } = await import("./persistence/learningEventDispatcher");

    startLearningEvents();

    // Governance and War Room records: what this device holds goes up and what the server holds comes down, in the
    // background (the app starts on the browser's copy and its screens update when the server's arrives).
    const { startGovernanceSync } = await import("./services/governanceMetrics");

    void startGovernanceSync();

    const { getSyncStatus } = await import("./persistence/syncService");

    updateDiagnostics(
      {
        sync: () => {
          const sync = getSyncStatus();

          return `${sync.state}; last sync ${sync.lastSyncedAt ?? "never"}${sync.error ? `; error ${sync.error.code}` : ""}${sync.conflict ? "; conflict waiting for a decision" : ""}${sync.openConflicts > 0 ? `; ${sync.openConflicts} note conflict(s) open` : ""}`;
        },
      },
      "synchronization started",
    );
  } else {
    updateDiagnostics({ sync: () => "local mode (no synchronization)" });
  }

  const { default: App } = await import("./App");

  root.render(
    <React.StrictMode>
      <BrowserRouter>
        <App />
      </BrowserRouter>
      <Toaster />
    </React.StrictMode>
  );
  announce();
  startHealthMonitor?.();
}

void start();
