import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "vite";

// The "Esqueci minha senha" screen: one way back to the login, an accessible e-mail field, the neutral message, and the
// old /recovery address leading somewhere public.

process.env.VITE_STORAGE_MODE = "firebase";
process.env.VITE_FIREBASE_USE_EMULATORS = "true";

const noop = () => undefined;
const element = () => ({ style: {}, setAttribute: noop, appendChild: noop, addEventListener: noop });
globalThis.document = { createElement: element, createTextNode: () => ({}), head: { appendChild: noop }, body: { appendChild: noop }, getElementsByTagName: () => [], addEventListener: noop, visibilityState: "visible" };
globalThis.window = { addEventListener: noop, setInterval: noop, localStorage: { getItem: () => null, setItem: noop, removeItem: noop }, location: { hostname: "127.0.0.1", origin: "http://127.0.0.1:5173" } };

const vite = await createServer({
  root: new URL("..", import.meta.url).pathname,
  configFile: false,
  logLevel: "silent",
  appType: "custom",
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true, include: [] },
});
const { createElement } = await import("react");
const { renderToStaticMarkup } = await import("react-dom/server");
const panel = await vite.ssrLoadModule("/src/components/auth/ForgotPasswordPanel.tsx");
const links = await vite.ssrLoadModule("/src/components/auth/AuthViewLinks.tsx");
const recovery = await vite.ssrLoadModule("/src/platform/auth/passwordRecovery.ts");
const routes = await vite.ssrLoadModule("/src/routes.ts");
test.after(() => vite.close());

const count = (html, text) => html.split(text).length - 1;

test("the recovery form has a single e-mail field with the right attributes and no way back of its own", () => {
  const html = renderToStaticMarkup(createElement(panel.default));

  assert.match(html, /type="email"/);
  assert.match(html, /autoComplete="email"/);
  assert.match(html, /inputMode="email"/);
  assert.equal(count(html, "Voltar"), 0, "the way back lives under the card, not inside the form");
});

test("only one way back to the login is shown on the recovery view, and none on the sign-in view", () => {
  const forgot = renderToStaticMarkup(createElement(links.default, { view: "forgot", onChange: noop }));
  const create = renderToStaticMarkup(createElement(links.default, { view: "create", onChange: noop }));
  const signin = renderToStaticMarkup(createElement(links.default, { view: "signin", onChange: noop }));

  assert.equal(count(forgot, "<button"), 1);
  assert.equal(count(forgot, "Voltar para o login"), 1);
  assert.equal(count(create, "<button"), 1);
  assert.equal(count(signin, "Voltar"), 0);
  assert.ok(signin.includes("Criar conta") && !signin.includes("Esqueci"), "Esqueci minha senha sits inside the sign-in form");
});

test("the confirmation is neutral: it does not say whether the address has an account", () => {
  assert.match(recovery.PASSWORD_RECOVERY_SENT_MESSAGE, /^Se este e-mail estiver cadastrado, você receberá as instruções/);
  assert.match(recovery.PASSWORD_RECOVERY_SENT_MESSAGE, /spam/);
});

test("the old /recovery address has a public destination", () => {
  assert.equal(routes.routePatterns.removedRecovery, "/recovery");
  assert.equal(routes.paths.forgotPassword, "/login?view=forgot");
});
