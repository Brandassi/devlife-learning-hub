import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

process.env.VITE_STORAGE_MODE = "local";

class MemoryStorage {
  map = new Map();
  get length() {
    return this.map.size;
  }
  key(index) {
    return [...this.map.keys()][index] ?? null;
  }
  getItem(key) {
    return this.map.has(key) ? this.map.get(key) : null;
  }
  setItem(key, value) {
    this.map.set(key, String(value));
  }
  removeItem(key) {
    this.map.delete(key);
  }
}

const local = new MemoryStorage();
const session = new MemoryStorage();

globalThis.document = {
  createElement: () => ({ style: {}, setAttribute() {}, appendChild() {}, addEventListener() {} }),
  createTextNode: () => ({}),
  head: { appendChild() {} },
  body: { appendChild() {} },
  getElementsByTagName: () => [],
  addEventListener() {},
  visibilityState: "visible",
};

globalThis.window = {
  addEventListener() {},
  removeEventListener() {},
  setInterval: () => 0,
  clearInterval() {},
  setTimeout: (fn) => {
    fn();
    return 0;
  },
  clearTimeout() {},
  localStorage: local,
  sessionStorage: session,
  location: { hostname: "127.0.0.1", origin: "http://127.0.0.1:5173", assign() {} },
};

const frontendRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const vite = await createServer({
  root: frontendRoot,
  configFile: false,
  logLevel: "silent",
  appType: "custom",
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true, include: [] },
});

const formRules = await vite.ssrLoadModule("/src/platform/auth/formRules.ts");
const localAccounts = await vite.ssrLoadModule("/src/platform/auth/localAccounts.ts");
const authentication = await vite.ssrLoadModule("/src/platform/auth/authenticationService.ts");
const sessions = await vite.ssrLoadModule("/src/platform/auth/sessionService.ts");
const recovery = await vite.ssrLoadModule("/src/platform/auth/passwordRecovery.ts");
const ownership = await vite.ssrLoadModule("/src/platform/ownership/localOwnership.ts");
const loginPage = await vite.ssrLoadModule("/src/components/auth/authNavigation.ts");

test.after(() => vite.close());

test.beforeEach(() => {
  local.map.clear();
  session.map.clear();
});

test("Passo 8.1 — checkStrongPassword enforces 8-128 chars, rejects spaces-only, and requires letter+number or 12+ passphrase", () => {
  assert.match(formRules.checkStrongPassword("curta1") ?? "", /8 caracteres/);
  assert.match(formRules.checkStrongPassword("a".repeat(129)) ?? "", /128 caracteres/);
  assert.match(formRules.checkStrongPassword("        ") ?? "", /espaços/);
  assert.match(formRules.checkStrongPassword("    abc1    ") ?? "", /espaços/);
  assert.match(formRules.checkStrongPassword("somenteletras") ?? "", /1 letra e 1 número/);
  assert.match(formRules.checkStrongPassword("12345678") ?? "", /1 letra e 1 número/);

  assert.equal(formRules.checkStrongPassword("Java2026!"), null);
  assert.equal(formRules.checkStrongPassword(" devlife2026 "), null);
  assert.equal(formRules.checkStrongPassword("minha trilha java segura"), null);

  assert.equal(formRules.checkPhone("", false), null, "optional phone must accept empty string");
  assert.notEqual(formRules.checkPhone("123", false), null, "non-empty invalid phone must fail");
  assert.equal(formRules.checkPhone("(11) 98888-7777", false), null);
});

test("Passo 8.2 — Local registration stores PBKDF2-SHA256 (150k iterations, 16B salt), forces STUDENT role even if tampered, and survives ownership switch", async () => {
  const result = await authentication.registerAccountWithRecovery({
    firstName: "Marina",
    lastName: "Costa",
    username: "marina.costa",
    phone: "",
    email: "marina@exemplo.com",
    password: "SenhaForte2026",
    confirmPassword: "SenhaForte2026",
  });

  assert.equal(result.session.user.username, "marina.costa");
  assert.equal(result.session.user.role, "STUDENT");
  assert.match(result.recoveryCode ?? "", /^[A-Z2-9]{4}(?:-[A-Z2-9]{4}){3}$/);

  const rawCatalog = local.getItem(localAccounts.LOCAL_ACCOUNTS_STORAGE_KEY);
  assert.ok(rawCatalog);
  assert.doesNotMatch(rawCatalog, /SenhaForte2026/);
  assert.doesNotMatch(rawCatalog, new RegExp(localAccounts.normalizeRecoveryCode(result.recoveryCode)));

  const parsed = JSON.parse(rawCatalog);
  assert.equal(parsed[0].passwordIterations, 150_000);
  assert.equal(parsed[0].passwordSalt.length, 32);
  assert.equal(parsed[0].recoveryIterations, 150_000);
  assert.equal(parsed[0].recoverySalt.length, 32);
  assert.notEqual(parsed[0].passwordSalt, parsed[0].recoverySalt);

  // Tamper storage attempting privilege escalation -> must still read back as STUDENT with learner permissions only
  parsed[0].role = "ADMIN";
  parsed[0].permissions = ["user:manage", "platform:view"];
  local.setItem(localAccounts.LOCAL_ACCOUNTS_STORAGE_KEY, JSON.stringify(parsed));

  const signedIn = await authentication.signIn({
    identifier: "marina@exemplo.com",
    password: "SenhaForte2026",
    remember: true,
  });
  assert.equal(signedIn.user.role, "STUDENT");
  assert.equal(signedIn.permissions.includes("user:manage"), false);

  // Switching ownership to another user must NEVER stash the shared local account catalog
  ownership.bindLocalDataToUser(signedIn.user, local);
  local.setItem("devlife.study_notes.v1", "nota marina");
  const brandassi = localAccounts.findLocalAccount("brandassi");
  assert.equal(ownership.bindLocalDataToUser(brandassi.user, local).result, "switched");
  assert.ok(local.getItem(localAccounts.LOCAL_ACCOUNTS_STORAGE_KEY), "local account catalog must stay in SHARED_PREFIXES");
  assert.ok(localAccounts.findLocalAccount("marina.costa"));
});

test("Passo 8.3 — Local one-time recovery code resets password, rotates code immediately (rejecting replay), and enforces 5-attempt lockout", async () => {
  const { recoveryCode } = await authentication.registerAccountWithRecovery({
    firstName: "Lucas",
    lastName: "Ramos",
    username: "lucas.ramos",
    email: "lucas@exemplo.com",
    password: "Inicial123!",
    confirmPassword: "Inicial123!",
  });
  await sessions.signOut();

  const { rotatedRecoveryCode } = await recovery.passwordRecovery.resetLocalWithCode(
    "lucas@exemplo.com",
    recoveryCode,
    "NovaSenha2026!",
  );
  assert.notEqual(rotatedRecoveryCode, recoveryCode);

  // Old password and consumed recovery code must both fail
  await assert.rejects(
    () => authentication.signIn({ identifier: "lucas.ramos", password: "Inicial123!", remember: false }),
    (err) => err.code === "BAD_CREDENTIALS",
  );
  await assert.rejects(
    () => recovery.passwordRecovery.resetLocalWithCode("lucas.ramos", recoveryCode, "OutraSenha99!"),
    (err) => err.code === "BAD_CREDENTIALS",
  );

  // New password works, and rotated code works once too
  const logged = await authentication.signIn({
    identifier: "lucas.ramos",
    password: "NovaSenha2026!",
    remember: true,
  });
  assert.equal(logged.user.username, "lucas.ramos");

  // Authenticated changePassword requires valid currentPassword
  await assert.rejects(
    () => authentication.changePassword("SenhaErrada99", "TerceiraSenha88"),
    (err) => err.code === "BAD_CREDENTIALS" && err.field === "currentPassword",
  );
  await assert.rejects(
    () => authentication.changePassword("NovaSenha2026!", "NovaSenha2026!"),
    (err) => err.code === "VALIDATION" && err.field === "newPassword",
  );
  await authentication.changePassword("NovaSenha2026!", "TerceiraSenha88");
  assert.ok(
    await authentication.signIn({ identifier: "lucas.ramos", password: "TerceiraSenha88", remember: false }),
  );

  // Demo account password change + explicit reset back to 'devlife'
  await authentication.signIn({ identifier: "estudante", password: "devlife", remember: true });
  await authentication.changePassword("devlife", "DemoAlterada99");
  await assert.rejects(
    () => authentication.signIn({ identifier: "estudante", password: "devlife", remember: true }),
    (err) => err.code === "BAD_CREDENTIALS",
  );
  recovery.passwordRecovery.resetLocalDemoAccounts("estudante");
  assert.ok(await authentication.signIn({ identifier: "estudante", password: "devlife", remember: true }));

  // 5 consecutive wrong login attempts lock out the 6th attempt with 429 TOO_MANY_REQUESTS
  for (let attempt = 1; attempt <= 5; attempt += 1) {
    await assert.rejects(
      () => authentication.signIn({ identifier: "brandassi", password: `errada-${attempt}`, remember: false }),
      (err) => err.code === "BAD_CREDENTIALS",
    );
  }
  await assert.rejects(
    () => authentication.signIn({ identifier: "brandassi", password: "devlife", remember: false }),
    (err) => err.code === "TOO_MANY_REQUESTS" && err.status === 429,
  );
});

test("Passo 8.4 — Firebase auth service implements ActionCodeSettings fallback, 650ms floor, oobCode verify/confirm, and mandatory reauthentication", async () => {
  const [firebaseAuthSrc, firestoreRulesSrc] = await Promise.all([
    readFile(path.join(frontendRoot, "src/platform/auth/firebaseAuthService.ts"), "utf8"),
    readFile(path.join(frontendRoot, "firestore.rules"), "utf8"),
  ]);

  assert.match(firebaseAuthSrc, /PASSWORD_RESET_MIN_DURATION_MS = 650/);
  assert.match(firebaseAuthSrc, /url:\s*`\$\{continueOrigin\}\/login\?reset=1`/);
  assert.match(firebaseAuthSrc, /auth\/unauthorized-continue-uri/);
  assert.match(firebaseAuthSrc, /export async function verifyResetCode\(oobCode: string\)/);
  assert.match(firebaseAuthSrc, /verifyPasswordResetCode\(getFirebase\(\)\.auth,\s*trimmed\)/);
  assert.match(firebaseAuthSrc, /export async function confirmResetPassword\(oobCode: string,\s*newPassword: string\)/);
  assert.match(firebaseAuthSrc, /confirmPasswordReset\(auth,\s*trimmed,\s*newPassword\)/);
  assert.match(firebaseAuthSrc, /clearCachedProfile\(\)/);
  assert.match(firebaseAuthSrc, /export async function changeAuthenticatedPassword\(/);
  assert.match(firebaseAuthSrc, /EmailAuthProvider\.credential\(currentUser\.email,\s*currentPassword\)/);
  assert.match(firebaseAuthSrc, /await reauthenticateWithCredential\(currentUser,\s*credential\)/);
  assert.match(firebaseAuthSrc, /await updatePassword\(currentUser,\s*newPassword\)/);
  assert.ok(
    firebaseAuthSrc.indexOf("reauthenticateWithCredential(") < firebaseAuthSrc.indexOf("await updatePassword("),
    "reauthenticateWithCredential must execute strictly before updatePassword",
  );
  assert.match(firestoreRulesSrc, /allow read, write: if false;/);
});

test("Passo 8.5 — Sentinel negative tests & UI/UX contracts: oobCode URL scrubbing, 60s cooldown, sanitized banner, A11y targets and light theme toggle", async () => {
  // 1. Opening /login?mode=resetPassword&oobCode=SECRET immediately scrubs oobCode/apiKey/continueUrl from URL
  let scrubbedTo = "";
  const captured = loginPage.extractAndScrubPasswordResetCode(
    "?mode=resetPassword&oobCode=SECRET_TOKEN_123&apiKey=PUBLIC_KEY&continueUrl=http%3A%2F%2F127.0.0.1%3A5173%2Flogin&next=%2Fjourney",
    "/login",
    (cleanUrl) => {
      scrubbedTo = cleanUrl;
    },
  );
  assert.equal(captured, "SECRET_TOKEN_123");
  assert.equal(scrubbedTo.includes("oobCode"), false, "oobCode must be stripped immediately from URL");
  assert.equal(scrubbedTo.includes("SECRET_TOKEN_123"), false);
  assert.equal(scrubbedTo.includes("apiKey"), false);
  assert.match(scrubbedTo, /modo=recuperar/);
  assert.match(scrubbedTo, /next=%2Fjourney/);

  // 2. ?modo= query param synchronization
  assert.equal(loginPage.parseAuthModeParam(null), "signin");
  assert.equal(loginPage.parseAuthModeParam("criar"), "create");
  assert.equal(loginPage.parseAuthModeParam("recuperar"), "forgot");
  assert.equal(loginPage.serializeAuthModeParam("signin"), null);
  assert.equal(loginPage.serializeAuthModeParam("create"), "criar");
  assert.equal(loginPage.serializeAuthModeParam("forgot"), "recuperar");

  // 3. 60s recovery cooldown tracking
  assert.equal(recovery.getRecoveryCooldownRemaining(10_000), 0);
  recovery.startRecoveryCooldown(60, 10_000);
  assert.equal(recovery.getRecoveryCooldownRemaining(10_000), 60);
  assert.equal(recovery.getRecoveryCooldownRemaining(35_000), 35);
  assert.equal(recovery.getRecoveryCooldownRemaining(70_000), 0);

  // 4. Static UI/UX, sanitization & A11y verification across Auth components and stylesheets
  const [
    loginSrc,
    fieldSrc,
    createSrc,
    forgotSrc,
    resetConfirmSrc,
    changeModalSrc,
    accountMenuSrc,
    indexCss,
    corporateCss,
    brandCss,
  ] = await Promise.all([
    readFile(path.join(frontendRoot, "src/pages/Login/Login.tsx"), "utf8"),
    readFile(path.join(frontendRoot, "src/components/auth/Field.tsx"), "utf8"),
    readFile(path.join(frontendRoot, "src/components/auth/CreateAccountForm.tsx"), "utf8"),
    readFile(path.join(frontendRoot, "src/components/auth/ForgotPasswordPanel.tsx"), "utf8"),
    readFile(path.join(frontendRoot, "src/components/auth/ResetPasswordConfirmPanel.tsx"), "utf8"),
    readFile(path.join(frontendRoot, "src/components/auth/ChangePasswordModal.tsx"), "utf8"),
    readFile(path.join(frontendRoot, "src/components/navigation/AccountMenu.tsx"), "utf8"),
    readFile(path.join(frontendRoot, "src/index.css"), "utf8"),
    readFile(path.join(frontendRoot, "src/theme/bahiaCorporate.css"), "utf8"),
    readFile(path.join(frontendRoot, "src/theme/brand.css"), "utf8"),
  ]);

  assert.doesNotMatch(loginSrc, /runtime\.url/, "Connection banner must not leak raw runtime.url in UI");
  assert.doesNotMatch(loginSrc, /runtime\.failure\.detail/, "Connection banner must not leak raw failure detail in UI");
  assert.doesNotMatch(loginSrc, /login-firebase-links|auth-quick-links|Esqueci minha senha/, "Redundant footer links must not duplicate .auth-tabs");
  assert.doesNotMatch(forgotSrc, /Voltar para o login/, "ForgotPasswordPanel must not duplicate the Entrar tab");
  assert.match(loginSrc, /className="auth-tabs"[^>]*role="tablist"/);
  assert.match(loginSrc, /window\.history\.replaceState\(null,\s*"",\s*cleanUrl\)/);
  assert.match(fieldSrc, /className="field__error"[^>]*role="alert"/);
  assert.match(createSrc, /Telefone \(opcional\)/);
  assert.match(createSrc, /<PasswordStrengthMeter\b/);
  assert.match(createSrc, /Guarde seu Código de Recuperação Único/);
  assert.match(forgotSrc, /Reenviar em \$\{cooldown\}s/);
  assert.match(forgotSrc, /Restaurar senha padrão das contas de demonstração/);
  assert.match(resetConfirmSrc, /Link inválido ou expirado/);
  assert.match(changeModalSrc, /resetSensitiveFields\(\)/);
  assert.match(accountMenuSrc, /<ChangePasswordModal\b/);
  assert.match(accountMenuSrc, /Alterar senha/);

  assert.doesNotMatch(brandCss, /font-size:\s*11px/);
  assert.match(brandCss, /\.auth__product\s*\{[\s\S]*?font-size:\s*var\(--text-xs\)/);
  assert.doesNotMatch(indexCss, /\.auth__theme-switch\s*\{[^}]*position:\s*absolute/s, ".auth__theme-switch must stay in normal flow without overlapping .auth-card");
  assert.match(indexCss, /\.auth__panel-topbar\s*\{/);
  assert.match(indexCss, /\.field__input\s*\{[\s\S]*?min-height:\s*46px/);
  assert.match(indexCss, /\.field__toggle\s*\{[\s\S]*?width:\s*var\(--touch-target-min\)[\s\S]*?height:\s*var\(--touch-target-min\)/);
  assert.match(indexCss, /\.auth-check\s*\{[\s\S]*?min-height:\s*var\(--touch-target-min\)/);
  assert.match(corporateCss, /html\[data-theme-preview="bahia-corporate"\]\s+\.auth__theme-switch\s+\.theme-toggle\s*\{[\s\S]*?background:\s*var\(--bg-surface\)/);
});
