import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "vite";

// The sign-up form on Firebase: optional phone, the e-mail said to be the login, the right keyboards.

process.env.VITE_STORAGE_MODE = "firebase";
process.env.VITE_FIREBASE_USE_EMULATORS = "true";

const noop = () => undefined;
const element = () => ({ style: {}, setAttribute: noop, appendChild: noop, addEventListener: noop });
globalThis.document = { createElement: element, createTextNode: () => ({}), head: { appendChild: noop }, body: { appendChild: noop }, getElementsByTagName: () => [], addEventListener: noop, visibilityState: "visible" };
globalThis.window = { addEventListener: noop, setInterval: noop, localStorage: { getItem: () => null, setItem: noop, removeItem: noop }, location: { hostname: "127.0.0.1", origin: "http://127.0.0.1:5173" } };

const vite = await createServer({ root: new URL("..", import.meta.url).pathname, configFile: false, logLevel: "silent", appType: "custom", server: { middlewareMode: true, hmr: false, watch: null }, optimizeDeps: { noDiscovery: true, include: [] } });
const { createElement } = await import("react");
const { renderToStaticMarkup } = await import("react-dom/server");
const Form = (await vite.ssrLoadModule("/src/components/auth/CreateAccountForm.tsx")).default;
const rules = await vite.ssrLoadModule("/src/platform/auth/formRules.ts");
const firebaseAuth = await vite.ssrLoadModule("/src/platform/auth/firebaseAuthService.ts");
test.after(() => vite.close());

const html = renderToStaticMarkup(createElement(Form, { next: null }));

test("the phone is marked optional, with a hint, and the e-mail is said to be the login", () => {
  assert.match(html, /Telefone \(opcional\)/);
  assert.match(html, /Pode deixar em branco/);
  assert.match(html, /Este e-mail será o seu usuário de login\./);
  assert.match(html, /type="tel"[^>]*inputMode="tel"|inputMode="tel"[^>]*type="tel"/);
  assert.match(html, /type="email"/);
});

test("the form accepts an empty phone and refuses a malformed one", () => {
  assert.equal(rules.checkOptionalPhone(""), null);
  assert.notEqual(rules.checkOptionalPhone("12"), null);
});

test("the Firebase failures of a sign-up are said in Portuguese, at the field they belong to", () => {
  const duplicate = firebaseAuth.firebaseError({ code: "auth/email-already-in-use" });

  assert.equal(duplicate.field, "email");
  assert.match(duplicate.message, /^Este e-mail já está cadastrado\./);
  assert.match(firebaseAuth.firebaseError({ code: "auth/weak-password" }).message, /A senha é fraca/);
  assert.equal(firebaseAuth.checkRegistration({ firstName: "A", lastName: "B", username: "ab", phone: "", email: "a@b.co", password: "x" })?.field, "username");
  assert.equal(firebaseAuth.checkRegistration({ firstName: "A", lastName: "B", username: "abc", phone: "", email: "a@b.co", password: "x" }), null);
});
