import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";
import { createServer } from "vite";

// Coming back after the login: the whole destination (path, query and hash) is kept, only this app's own paths are
// followed (no open redirect), the old /recovery address goes somewhere sensible in both states, and an anchor in the
// address is scrolled to and focused.

const dom = new JSDOM("<!doctype html><html><body><div id='root'></div></body></html>", { url: "http://127.0.0.1:5173/", pretendToBeVisual: true });
const { window } = dom;

for (const name of ["window", "document", "HTMLElement", "HTMLInputElement", "Node", "Event", "MouseEvent", "KeyboardEvent", "MutationObserver", "getComputedStyle", "localStorage", "sessionStorage"]) {
  Object.defineProperty(globalThis, name, { value: name === "window" ? window : window[name], configurable: true, writable: true });
}

Object.defineProperty(globalThis, "navigator", { value: window.navigator, configurable: true });
globalThis.requestAnimationFrame = window.requestAnimationFrame.bind(window);
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });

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
const redirect = await vite.ssrLoadModule("/src/platform/auth/postLoginRedirect.ts");
const experience = await vite.ssrLoadModule("/src/platform/experience/experienceMode.ts");
const permissions = await vite.ssrLoadModule("/src/platform/identity/permissions.ts");
const scroll = await vite.ssrLoadModule("/src/hooks/useScrollToHash.ts");
const LoginApp = (await vite.ssrLoadModule("/src/pages/Login/LoginApp.tsx")).default;
const sessionService = await vite.ssrLoadModule("/src/platform/auth/sessionService.ts");
test.after(async () => {
  await vite.close();
  // The app's stores keep timers alive once the whole App has been rendered: end the process when the tests are done.
  setTimeout(() => process.exit(process.exitCode ?? 0), 300).unref();
});

const h = React.createElement;
let seen = "";
function Where() {
  const location = useLocation();

  seen = `${location.pathname}${location.search}${location.hash}`;

  return null;
}

async function mount(element) {
  const root = createRoot(window.document.getElementById("root"));

  await act(async () => root.render(element));

  return () => act(async () => root.unmount());
}

const sessionOf = (role) => ({ role, permissions: permissions.permissionsFor(role, [...permissions.PERMISSIONS]) });

test("the login address remembers the whole destination, and the destination comes back intact", () => {
  const where = { pathname: "/concept/java-vars", search: "?tab=revisao", hash: "#notas" };
  const full = redirect.fullPathOf(where);

  assert.equal(full, "/concept/java-vars?tab=revisao#notas");

  const address = redirect.loginAddressFor(full);

  assert.equal(address, "/login?next=%2Fconcept%2Fjava-vars%3Ftab%3Drevisao%23notas");
  assert.equal(new URLSearchParams(address.split("?")[1]).get("next"), full, "decoded once, it is the same path, query and hash");
  assert.equal(redirect.loginAddressFor("/"), "/login");
  assert.equal(redirect.loginAddressFor("/login?next=%2Fx"), "/login", "no loop through the login page");
});

test("after signing in the person goes to the saved path, with its query and hash", () => {
  const student = sessionOf("STUDENT");

  assert.equal(experience.destinationAfterSignIn(student, "/concept/java-vars?tab=revisao#notas"), "/concept/java-vars?tab=revisao#notas");
  assert.equal(experience.destinationAfterSignIn(student, "/journey/aula-1?tab=revisao#notas"), "/journey/aula-1?tab=revisao#notas");
  assert.equal(experience.destinationAfterSignIn(student, "/playbook#gateway"), "/playbook#gateway");
  assert.equal(experience.destinationAfterSignIn(sessionOf("ADMIN"), "/users?status=DISABLED"), "/users?status=DISABLED");
});

test("nothing outside this app is followed: external, protocol-relative, backslash and script destinations", () => {
  const student = sessionOf("STUDENT");

  for (const evil of [
    "https://google.com",
    "http://google.com/path",
    "//google.com",
    "///google.com",
    "/\\google.com",
    "/\t/google.com",
    "/\n/google.com",
    "\\\\google.com",
    "javascript:alert(1)",
    "data:text/html,<script>1</script>",
    "google.com",
    " https://google.com",
    "/" + "a".repeat(3000),
  ]) {
    assert.equal(redirect.safeInternalPath(evil), null, JSON.stringify(evil).slice(0, 60));
    assert.equal(experience.destinationAfterSignIn(student, evil), "/", `${JSON.stringify(evil).slice(0, 40)} falls back to Home`);
  }

  assert.equal(experience.destinationAfterSignIn(student, null), "/");
  assert.equal(experience.destinationAfterSignIn(student, ""), "/");
  assert.equal(experience.destinationAfterSignIn(student, "/login?next=/x"), "/");
  assert.equal(experience.destinationAfterSignIn(sessionOf("ADMIN"), "https://google.com"), "/platform", "the role's own starting point");
  assert.equal(experience.destinationAfterSignIn(sessionOf("MANAGER"), "//google.com"), "/manager");
  assert.equal(redirect.safeInternalPath("/%2F%2Fgoogle.com"), "/%2F%2Fgoogle.com", "an escaped slash stays a path of this app");
});

test("a destination the role may not open is not followed either", () => {
  assert.equal(experience.destinationAfterSignIn(sessionOf("STUDENT"), "/users#x"), "/");
  assert.equal(experience.destinationAfterSignIn(sessionOf("MODERATOR"), "/platform?x=1"), "/");
  assert.equal(experience.destinationAfterSignIn(sessionOf("MANAGER"), "/journey#notas"), "/manager");
});

test("signed out, any address goes to the login with its path, query and hash saved", async () => {
  const unmount = await mount(h(MemoryRouter, { initialEntries: ["/concept/java-vars?tab=revisao#notas"] }, h(LoginApp), h(Where)));

  assert.equal(seen, "/login?next=%2Fconcept%2Fjava-vars%3Ftab%3Drevisao%23notas");
  await unmount();
});

test("/recovery signed out opens the public recovery screen", async () => {
  const unmount = await mount(h(MemoryRouter, { initialEntries: ["/recovery"] }, h(LoginApp), h(Where)));

  assert.equal(seen, "/login?view=forgot");
  assert.match(window.document.body.textContent, /Recuperar senha/);
  await unmount();
});

test("/recovery signed in goes to Minha conta → Segurança, for every role, and never to an administrative page", async () => {
  const App = (await vite.ssrLoadModule("/src/App.tsx")).default;

  for (const role of ["STUDENT", "MODERATOR", "MANAGER", "ADMIN"]) {
    sessionService.adoptSession(
      {
        token: "token",
        sessionId: `session-${role}`,
        expiresAt: "2030-01-01T00:00:00.000Z",
        user: { id: `user-${role}`, firstName: "Teste", lastName: role, username: role.toLowerCase(), phone: "", email: `${role}@example.test`, role, status: "ACTIVE", createdBy: null, createdAt: "", updatedAt: "", lastLoginAt: null },
        permissions: [...permissions.PERMISSIONS],
      },
      false,
    );

    const unmount = await mount(h(MemoryRouter, { initialEntries: ["/recovery"] }, h(App), h(Where)));

    assert.equal(seen, "/account/security", role);
    assert.match(window.document.body.textContent, /Alterar minha senha/, role);
    await unmount();
  }
});

test("an anchor in the address is read from the hash or a section parameter, and a broken one is ignored", () => {
  assert.equal(scroll.anchorFromLocation({ hash: "#notas", search: "" }), "notas");
  assert.equal(scroll.anchorFromLocation({ hash: "", search: "?tab=revisao&section=pratica" }), "pratica");
  assert.equal(scroll.anchorFromLocation({ hash: "#guia%20de%20estudo", search: "" }), "guia de estudo");
  assert.equal(scroll.anchorFromLocation({ hash: "#%E0%A4%A", search: "" }), null);
  assert.equal(scroll.anchorFromLocation({ hash: "", search: "" }), null);
});

test("the page scrolls smoothly to the block and moves the focus to it, even when the block is drawn a moment later", async () => {
  const calls = [];

  window.HTMLElement.prototype.scrollIntoView = function scrollIntoView(options) {
    calls.push({ id: this.id, options });
  };

  function Page({ ready }) {
    const [late, setLate] = React.useState(false);

    React.useEffect(() => {
      const timer = setTimeout(() => setLate(true), 250);

      return () => clearTimeout(timer);
    }, []);

    scroll.useScrollToHash(ready);

    return h("main", null, h("div", { id: "guia-de-estudo" }, "guia"), late ? h("div", { id: "notas" }, "notas") : null);
  }

  const unmount = await mount(h(MemoryRouter, { initialEntries: ["/concept/java-vars?tab=revisao#notas"] }, h(Page, { ready: true })));

  for (let waited = 0; window.document.activeElement?.id !== "notas" && waited < 3000; waited += 100) {
    await act(async () => new Promise((resolve) => setTimeout(resolve, 100)));
  }

  assert.equal(window.document.activeElement?.id, "notas", "the focus is on the block");
  assert.deepEqual(calls.at(-1), { id: "notas", options: { behavior: "smooth", block: "start" } });
  assert.equal(window.document.getElementById("notas").getAttribute("tabindex"), "-1");
  await unmount();
});
