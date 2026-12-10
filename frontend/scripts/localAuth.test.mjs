import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "vite";

process.env.VITE_STORAGE_MODE = "local";

class MemoryStorage {
  map = new Map();
  get length() { return this.map.size; }
  key(index) { return [...this.map.keys()][index] ?? null; }
  getItem(key) { return this.map.has(key) ? this.map.get(key) : null; }
  setItem(key, value) { this.map.set(key, String(value)); }
  removeItem(key) { this.map.delete(key); }
}

const local = new MemoryStorage();
const session = new MemoryStorage();
const navigations = [];
const element = () => ({ style: {}, setAttribute() {}, appendChild() {}, addEventListener() {} });

globalThis.document = {
  createElement: element,
  createTextNode: () => ({}),
  head: { appendChild() {} },
  body: { appendChild() {} },
  getElementsByTagName: () => [],
  addEventListener() {},
  visibilityState: "visible",
};
globalThis.window = {
  addEventListener() {},
  setInterval() {},
  setTimeout: (fn) => { fn(); return 0; },
  clearTimeout() {},
  localStorage: local,
  sessionStorage: session,
  location: { hostname: "127.0.0.1", origin: "http://127.0.0.1:5173", assign: (url) => navigations.push(url) },
};

const vite = await createServer({
  root: new URL("..", import.meta.url).pathname,
  configFile: false,
  logLevel: "silent",
  appType: "custom",
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true, include: [] },
});
const sessions = await vite.ssrLoadModule("/src/platform/auth/sessionService.ts");
const authentication = await vite.ssrLoadModule("/src/platform/auth/authenticationService.ts");
const accounts = await vite.ssrLoadModule("/src/platform/auth/localAccounts.ts");
const platform = await vite.ssrLoadModule("/src/platform/identity/session.ts");
const ownership = await vite.ssrLoadModule("/src/platform/ownership/localOwnership.ts");
const config = await vite.ssrLoadModule("/src/persistence/config.ts");
test.after(() => vite.close());

test.beforeEach(() => {
  local.map.clear();
  session.map.clear();
  navigations.length = 0;
});

const SESSION_KEY = "devlife.auth.local-session.v1";
const signIn = (identifier, password = "devlife", remember = true) => authentication.signIn({ identifier, password, remember });

test("the tests run in the local mode", () => {
  assert.equal(config.persistenceConfig.mode, "local");
});

test("nobody is signed in by themselves: without a saved session the start-up is anonymous", async () => {
  const state = await sessions.restoreSession();

  assert.equal(state.status, "anonymous");
  assert.equal(state.expired, false);
  assert.equal(platform.getPlatformSession().authentication, "none");
  assert.equal(platform.getPlatformSession().permissions.size, 0);
});

test("a stored session of an unknown account, or a corrupted one, is not restored and is dropped", async () => {
  local.setItem(SESSION_KEY, JSON.stringify({ username: "intruso" }));
  assert.equal((await sessions.restoreSession()).status, "anonymous");
  assert.equal(local.getItem(SESSION_KEY), null);

  local.setItem(SESSION_KEY, "not json");
  assert.equal((await sessions.restoreSession()).status, "anonymous");

  local.setItem(SESSION_KEY, JSON.stringify({ role: "ADMIN" }));
  assert.equal((await sessions.restoreSession()).status, "anonymous");
});

test("the demo accounts sign in by username or e-mail, and the session survives a restart", async () => {
  const brandassi = await signIn("  Brandassi ");

  assert.equal(brandassi.user.username, "brandassi");
  assert.equal(brandassi.user.role, "STUDENT");
  assert.equal(brandassi.user.id, "local", "keeps the id the browser always had");
  assert.deepEqual(JSON.parse(local.getItem(SESSION_KEY)), { username: "brandassi" });

  const state = await sessions.restoreSession();
  assert.equal(state.status, "authenticated");
  assert.equal(state.session.user.username, "brandassi");
  assert.equal(platform.getPlatformSession().authentication, "local");

  assert.equal((await signIn("estudante@devlife.local")).user.id, "local:estudante");
  const manager = await signIn("gestor");
  assert.equal(manager.user.role, "MANAGER");
  assert.ok(manager.permissions.includes("leadership:view"));
});

test("a wrong password or an unknown user is refused with the same message and no session is saved", async () => {
  for (const [identifier, password] of [["brandassi", "errada"], ["ninguem", "devlife"], ["brandassi", ""], ["", "devlife"]]) {
    await assert.rejects(() => signIn(identifier, password), (error) => error.code === "BAD_CREDENTIALS" && /incorretos/.test(error.message));
  }

  assert.equal(local.getItem(SESSION_KEY), null);
  assert.equal((await sessions.restoreSession()).status, "anonymous");
});

test("\"remember\" decides where the session lives: this browser, or only this tab", async () => {
  await signIn("estudante", "devlife", false);
  assert.equal(local.getItem(SESSION_KEY), null);
  assert.deepEqual(JSON.parse(session.getItem(SESSION_KEY)), { username: "estudante" });

  const state = await sessions.restoreSession();
  assert.equal(state.status, "authenticated");
  assert.equal(state.session.remember, false);

  await signIn("estudante", "devlife", true);
  assert.equal(session.getItem(SESSION_KEY), null, "only one copy at a time");
  assert.ok(local.getItem(SESSION_KEY));
});

test("signing out ends the session, tells the next page, and sends the person to /login", async () => {
  await signIn("brandassi");
  assert.equal(sessions.getAuthState().status, "authenticated");

  await sessions.signOut();

  assert.equal(sessions.getAuthState().status, "anonymous");
  assert.equal(local.getItem(SESSION_KEY), null);
  assert.equal(session.getItem(SESSION_KEY), null);
  assert.deepEqual(navigations, ["/login"]);
  assert.match(session.getItem("devlife.flash.v1") ?? "", /signed-out/);
  assert.equal(platform.getPlatformSession().authentication, "none");

  assert.equal((await sessions.restoreSession()).status, "anonymous", "a reload stays at the login");
});

test("the passwords are not kept in plain text and the digest depends on the user", async () => {
  const hash = await accounts.hashLocalPassword("brandassi", "devlife");

  assert.equal(hash, accounts.LOCAL_ACCOUNTS[0].passwordHash);
  assert.notEqual(hash, await accounts.hashLocalPassword("estudante", "devlife"));
  assert.ok(accounts.LOCAL_ACCOUNTS.every((item) => !JSON.stringify(item).includes('"devlife"')));
  assert.equal(new Set(accounts.LOCAL_ACCOUNTS.map((item) => item.user.id)).size, accounts.LOCAL_ACCOUNTS.length);
});

// Isolation: what one account keeps in the browser is set aside when another signs in, and comes back with its owner.
const KEYS = {
  notes: "devlife.study_notes.v1",
  mastery: "devlife.drill_cards_mastery.v1",
  glossary: "devlife.glossary.custom_terms.v1",
  progress: "devlife.progress.v2",
};

function openAs(username) {
  const found = accounts.findLocalAccount(username);

  return ownership.bindLocalDataToUser(found.user, local);
}

function learn(tag) {
  for (const key of Object.values(KEYS)) local.setItem(key, `${tag}:${key}`);
}

const snapshot = () => Object.fromEntries(Object.values(KEYS).map((key) => [key, local.getItem(key)]));

test("each account sees only its own notes, flashcard mastery, glossary terms and progress", () => {
  openAs("brandassi");
  learn("brandassi");

  assert.equal(openAs("estudante").result, "switched");
  assert.deepEqual(snapshot(), Object.fromEntries(Object.values(KEYS).map((key) => [key, null])), "the new account starts clean");

  learn("estudante");
  assert.equal(local.getItem(KEYS.notes), `estudante:${KEYS.notes}`);

  openAs("brandassi");
  assert.deepEqual(snapshot(), Object.fromEntries(Object.values(KEYS).map((key) => [key, `brandassi:${key}`])));

  openAs("gestor");
  assert.equal(local.getItem(KEYS.notes), null);
  openAs("estudante");
  assert.equal(local.getItem(KEYS.mastery), `estudante:${KEYS.mastery}`);
});

test("the data this browser already had belongs to brandassi, and nobody else inherits it", () => {
  learn("legado");

  assert.equal(openAs("estudante").result, "switched");
  assert.equal(local.getItem(KEYS.notes), null, "the other account does not see it");

  assert.equal(openAs("brandassi").result, "switched");
  assert.equal(local.getItem(KEYS.notes), `legado:${KEYS.notes}`, "brandassi gets it back");
  assert.equal(openAs("brandassi").result, "same");
});

test("browser settings and the session itself are never set aside", () => {
  local.setItem(SESSION_KEY, JSON.stringify({ username: "brandassi" }));
  local.setItem("devlife.theme.preview", "dark");
  local.setItem("devlife.sidebar.collapsed.v1", "true");

  openAs("brandassi");
  learn("brandassi");
  openAs("estudante");

  assert.ok(local.getItem(SESSION_KEY));
  assert.equal(local.getItem("devlife.theme.preview"), "dark");
  assert.equal(local.getItem("devlife.sidebar.collapsed.v1"), "true");
  assert.ok([...local.map.keys()].every((key) => !key.startsWith("devlife.stash.") || !/auth|theme|sidebar/.test(key)));
});
