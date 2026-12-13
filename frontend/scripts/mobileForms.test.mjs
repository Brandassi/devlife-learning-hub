import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";
import { createServer } from "vite";

// The account forms on a phone: the right keyboard and autofill hints on every field, an accessible show/hide for each
// password (the same input, the same text and focus), the focus sent to the first problem, and pasting left alone.

const dom = new JSDOM("<!doctype html><html><body><div id='root'></div></body></html>", { url: "http://127.0.0.1:5173/login", pretendToBeVisual: true });
const { window } = dom;

for (const name of ["window", "document", "HTMLElement", "HTMLInputElement", "Node", "Event", "MouseEvent", "KeyboardEvent", "MutationObserver", "getComputedStyle", "localStorage", "sessionStorage"]) {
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
});
const React = await import("react");
const { act } = React;
const { createRoot } = await import("react-dom/client");
const { MemoryRouter } = await import("react-router-dom");
const SignInForm = (await vite.ssrLoadModule("/src/components/auth/SignInForm.tsx")).default;
const CreateAccountForm = (await vite.ssrLoadModule("/src/components/auth/CreateAccountForm.tsx")).default;
const AccountSecurity = (await vite.ssrLoadModule("/src/pages/Account/AccountSecurity.tsx")).default;
test.after(() => vite.close());

const h = React.createElement;
const doc = window.document;
const all = (selector) => [...doc.querySelectorAll(selector)];
const byLabel = (label) => {
  const target = all("label.field__label").find((candidate) => candidate.textContent.trim() === label);

  assert.ok(target, `field "${label}"`);

  return doc.getElementById(target.getAttribute("for"));
};

async function mount(element) {
  const root = createRoot(doc.getElementById("root"));

  await act(async () => root.render(h(MemoryRouter, null, element)));

  return () => act(async () => root.unmount());
}

async function type(input, value) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set.call(input, value);
    input.dispatchEvent(new window.Event("input", { bubbles: true }));
  });
}

const submit = (form) =>
  act(async () => {
    form.dispatchEvent(new window.Event("submit", { bubbles: true, cancelable: true }));
  });

const attrs = (input) => ({ type: input.type, inputMode: input.getAttribute("inputmode"), autoComplete: input.getAttribute("autocomplete") });

test("login: e-mail keyboard, username autofill for the e-mail, current-password for the password", async () => {
  const unmount = await mount(h(SignInForm, { next: null }));

  assert.deepEqual(attrs(byLabel("E-mail")), { type: "email", inputMode: "email", autoComplete: "username" });
  assert.equal(byLabel("Senha").getAttribute("autocomplete"), "current-password");
  await unmount();
});

test("sign-up: tel keyboard for the phone, e-mail keyboard, new-password for both password fields", async () => {
  const unmount = await mount(h(CreateAccountForm, { next: null }));

  assert.deepEqual(attrs(byLabel("Telefone (opcional)")), { type: "tel", inputMode: "tel", autoComplete: "tel" });
  assert.deepEqual(attrs(byLabel("E-mail")), { type: "email", inputMode: "email", autoComplete: "email" });
  assert.equal(byLabel("Senha").getAttribute("autocomplete"), "new-password");
  assert.equal(byLabel("Confirmar senha").getAttribute("autocomplete"), "new-password");
  assert.notEqual(byLabel("Nome de usuário").getAttribute("autocomplete"), "username", "the app's username is not the login a password manager should save");
  await unmount();
});

test("change password: current-password, then new-password twice, and the login for password managers", async () => {
  const unmount = await mount(h(AccountSecurity));

  assert.equal(byLabel("Senha atual").getAttribute("autocomplete"), "current-password");
  assert.equal(byLabel("Nova senha").getAttribute("autocomplete"), "new-password");
  assert.equal(byLabel("Confirmar nova senha").getAttribute("autocomplete"), "new-password");
  assert.ok(doc.querySelector('input[name="username"][autocomplete="username"]'));
  await unmount();
});

test("every password field of the three forms has a labelled show/hide button that only flips the type", async () => {
  for (const [element, passwords] of [[h(SignInForm, { next: null }), 1], [h(CreateAccountForm, { next: null }), 2], [h(AccountSecurity), 3]]) {
    const unmount = await mount(element);
    const toggles = all("button.field__toggle");

    assert.equal(toggles.length, passwords);

    for (const toggle of toggles) {
      const input = toggle.closest(".field__control").querySelector("input");

      await type(input, "Sen ha#Longa 1!");
      input.focus();
      assert.equal(toggle.getAttribute("aria-label"), "Mostrar senha");
      assert.equal(toggle.getAttribute("aria-controls"), input.id);
      assert.equal(input.type, "password");

      toggle.dispatchEvent(new window.MouseEvent("mousedown", { bubbles: true, cancelable: true }));
      await act(async () => toggle.dispatchEvent(new window.MouseEvent("click", { bubbles: true, cancelable: true })));
      assert.equal(input.type, "text");
      assert.equal(input.value, "Sen ha#Longa 1!", "the text is kept");
      assert.equal(doc.activeElement, input, "the focus stays in the field");
      assert.equal(toggle.getAttribute("aria-label"), "Ocultar senha");
      assert.equal(toggle.getAttribute("aria-pressed"), "true");

      toggle.dispatchEvent(new window.MouseEvent("mousedown", { bubbles: true, cancelable: true }));
      await act(async () => toggle.dispatchEvent(new window.MouseEvent("click", { bubbles: true, cancelable: true })));
      assert.equal(input.type, "password");
      assert.equal(toggle.getAttribute("aria-label"), "Mostrar senha");
    }

    await unmount();
  }
});

test("a pasted complex password goes in exactly as it is, spaces and symbols included", async () => {
  const unmount = await mount(h(AccountSecurity));
  const pasted = '  P@ss "w0rd" \\ <&> ç ã  ';

  for (const label of ["Senha atual", "Nova senha", "Confirmar nova senha"]) {
    const input = byLabel(label);

    await type(input, pasted);
    assert.equal(input.value, pasted, label);
    assert.equal(input.getAttribute("maxlength"), null);
    assert.equal(input.getAttribute("pattern"), null);
  }

  await unmount();
});

test("after a failed submit the focus goes to the first invalid field", async () => {
  let unmount = await mount(h(SignInForm, { next: null }));

  await submit(doc.querySelector("form"));
  assert.equal(doc.activeElement, byLabel("E-mail"), "empty form: the first field");

  await type(byLabel("E-mail"), "alguem@example.com");
  await submit(doc.querySelector("form"));
  assert.equal(doc.activeElement, byLabel("Senha"), "e-mail filled: the password");
  await unmount();

  unmount = await mount(h(CreateAccountForm, { next: null }));
  await submit(doc.querySelector("form"));
  assert.equal(doc.activeElement, byLabel("Nome"), "sign-up: the first invalid field in the page's order");
  await type(byLabel("Nome"), "Ana");
  await type(byLabel("Sobrenome"), "Souza");
  await type(byLabel("Nome de usuário"), "ana.souza");
  await submit(doc.querySelector("form"));
  assert.equal(doc.activeElement, byLabel("E-mail"), "the next one that is wrong");
  await unmount();

  unmount = await mount(h(AccountSecurity));
  await type(byLabel("Senha atual"), "senha-atual-1");
  await type(byLabel("Nova senha"), "curta");
  await submit(doc.querySelector("form"));
  assert.equal(doc.activeElement, byLabel("Nova senha"));
  await unmount();
});
