import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";
import { createServer } from "vite";

// The login page in a real DOM (jsdom): the transitions Login -> Esqueci minha senha -> Login (and Criar conta), the
// "Lembrar sessão" box starting unchecked, and the way sign-in failures are told apart.

const dom = new JSDOM("<!doctype html><html><body><div id='root'></div></body></html>", { url: "http://127.0.0.1:5173/login", pretendToBeVisual: true });
const { window } = dom;

for (const name of ["window", "document", "HTMLElement", "Node", "Event", "MouseEvent", "KeyboardEvent", "MutationObserver", "getComputedStyle", "localStorage", "sessionStorage"]) {
  Object.defineProperty(globalThis, name, { value: name === "window" ? window : window[name], configurable: true, writable: true });
}

Object.defineProperty(globalThis, "navigator", { value: window.navigator, configurable: true });
globalThis.requestAnimationFrame = window.requestAnimationFrame.bind(window);
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

process.env.VITE_STORAGE_MODE = "firebase";
process.env.VITE_FIREBASE_USE_EMULATORS = "true";

const vite = await createServer({
  root: new URL("..", import.meta.url).pathname,
  configFile: false,
  logLevel: "silent",
  appType: "custom",
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true, include: [] },
  resolve: { alias: [{ find: /^.*\/hooks\/useRuntimeHealth$/, replacement: new URL("./fixtures/useRuntimeHealthStub.mjs", import.meta.url).pathname }] },
});
const React = await import("react");
const { act } = React;
const { createRoot } = await import("react-dom/client");
const { MemoryRouter, useLocation } = await import("react-router-dom");
const Login = (await vite.ssrLoadModule("/src/pages/Login/Login.tsx")).default;
const SignInForm = (await vite.ssrLoadModule("/src/components/auth/SignInForm.tsx")).default;
const alertModule = await vite.ssrLoadModule("/src/components/auth/AuthAlert.tsx");
const failureModule = await vite.ssrLoadModule("/src/components/auth/authFailure.ts");
const authView = await vite.ssrLoadModule("/src/components/auth/authView.ts");
const { renderToStaticMarkup } = await import("react-dom/server");

test.after(() => vite.close());

const h = React.createElement;
const text = () => window.document.body.textContent.replace(/\s+/g, " ");
const button = (label) => [...window.document.querySelectorAll("button")].find((candidate) => candidate.textContent.trim() === label);
const click = async (label) => {
  const target = button(label);

  assert.ok(target, `the "${label}" control is on the screen`);
  await act(async () => {
    target.dispatchEvent(new window.MouseEvent("click", { bubbles: true, cancelable: true }));
  });
};

let seenLocation = "";
function Where() {
  seenLocation = useLocation().search;

  return null;
}

async function mount(element) {
  const container = window.document.getElementById("root");
  const root = createRoot(container);

  await act(async () => root.render(element));

  return () => act(async () => root.unmount());
}

test("the 'Lembrar sessão' box starts unchecked", async () => {
  const unmount = await mount(h(MemoryRouter, { initialEntries: ["/login"] }, h(SignInForm, { next: null })));
  const box = window.document.querySelector('input[type="checkbox"]');

  assert.ok(box);
  assert.equal(box.checked, false);
  await unmount();
});

test("Esqueci minha senha opens the recovery screen with a working way back, and Criar conta opens the sign-up", async () => {
  const unmount = await mount(h(MemoryRouter, { initialEntries: ["/login?next=%2Fjourney"] }, h(Login), h(Where)));

  assert.match(text(), /Entrar/);
  assert.ok(button("Esqueci minha senha") && button("Criar conta"));

  await click("Esqueci minha senha");
  assert.match(text(), /Recuperar senha/);
  assert.ok(!window.document.querySelector("input[type=password]"), "the sign-in form is hidden");
  assert.ok(window.document.querySelector("input[type=email]"), "the recovery form is shown");
  assert.ok(seenLocation.includes("view=forgot") && seenLocation.includes("next=%2Fjourney"), `the view is in the address and 'next' is kept (${seenLocation})`);
  assert.equal([...window.document.querySelectorAll("button")].filter((candidate) => candidate.textContent.includes("Voltar para o login")).length, 1);

  await click("Voltar para o login");
  assert.match(text(), /Use sua conta da Devlife/);
  assert.ok(window.document.querySelector("input[type=password]"));
  assert.ok(!seenLocation.includes("view="), "the view is gone from the address");

  await click("Criar conta");
  assert.match(text(), /Sua conta começa como colaborador/);
  assert.ok(seenLocation.includes("view=create"));

  await click("Voltar para o login");
  assert.match(text(), /Use sua conta da Devlife/);
  await unmount();
});

test("SignInForm calls onForgotPassword when Esqueci minha senha is clicked", async () => {
  let calls = 0;
  const unmount = await mount(h(MemoryRouter, null, h(SignInForm, { next: null, onForgotPassword: () => { calls += 1; } })));

  await click("Esqueci minha senha");
  assert.equal(calls, 1);
  await unmount();
});

test("the address decides the view and keeps where the person was going", () => {
  assert.equal(authView.viewFromSearch(new URLSearchParams("")), "signin");
  assert.equal(authView.viewFromSearch(new URLSearchParams("view=forgot")), "forgot");
  assert.equal(authView.viewFromSearch(new URLSearchParams("view=create")), "create");
  assert.equal(authView.viewFromSearch(new URLSearchParams("view=lixo")), "signin");
  assert.equal(authView.searchForView(new URLSearchParams("next=%2Fa&reset=1"), "forgot").toString(), "next=%2Fa&view=forgot");
  assert.equal(authView.searchForView(new URLSearchParams("next=%2Fa&view=forgot"), "signin").toString(), "next=%2Fa");
});

test("a wrong password, a deactivated account and no internet look different", () => {
  assert.equal(failureModule.classifyAuthFailure("BAD_CREDENTIALS"), "credential");
  assert.equal(failureModule.classifyAuthFailure("ACCOUNT_DISABLED"), "blocked");
  assert.equal(failureModule.classifyAuthFailure("NETWORK_ERROR"), "offline");
  assert.equal(failureModule.classifyAuthFailure("SERVER_UNREACHABLE"), "offline");
  assert.equal(failureModule.classifyAuthFailure("INTERNAL"), "other");

  const render = (kind, message) => renderToStaticMarkup(h(alertModule.default, { kind, message }));
  const credential = render("credential", "E-mail ou senha incorretos.");
  const blocked = render("blocked", "Esta conta foi desativada. Entre em contato com a administração.");
  const offline = render("offline", "Sem conexão com o Firebase.");

  assert.match(credential, /data-kind="credential"[\s\S]*Credenciais incorretas/);
  assert.match(blocked, /data-kind="blocked"[\s\S]*Conta desativada[\s\S]*Entre em contato com a administração/);
  assert.match(offline, /data-kind="offline"[\s\S]*Sem conexão/);
  assert.equal(new Set([credential, blocked, offline].map((html) => /data-kind="(\w+)"/.exec(html)[1])).size, 3);
});
