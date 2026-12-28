import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createServer } from "vite";

// Firestore quota (Spark): the remote daily limit must never read as the browser's storage, and idle sessions must
// not spend reads or transactions on governance.

const vite = await createServer({
  root: new URL("..", import.meta.url).pathname,
  configFile: false,
  logLevel: "silent",
  appType: "custom",
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true, include: [] },
});
test.after(() => vite.close());

const source = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("the remote quota is its own code, reported as a retryable cloud limit and not as a full browser", async () => {
  const { isUnavailable } = await vite.ssrLoadModule("/src/persistence/errors.ts");
  const { describeStorageError } = await vite.ssrLoadModule("/src/persistence/storageMessages.ts");

  assert.equal(isUnavailable("REMOTE_QUOTA_EXCEEDED"), true);

  const remote = describeStorageError("REMOTE_QUOTA_EXCEEDED");
  const local = describeStorageError("QUOTA_EXCEEDED");

  assert.match(`${remote.title} ${remote.hint}`, /nuvem/);
  assert.notEqual(remote.title, local.title, "the browser-space message must not be reused for the cloud limit");
});

test("a Firestore resource-exhausted is mapped to a 429 QUOTA_EXCEEDED, never to a 500 internal error", () => {
  const api = source("src/platform/auth/firebaseApi.ts");
  const auth = source("src/platform/auth/firebaseAuthService.ts");

  for (const file of [api, auth]) {
    assert.match(file, /"resource-exhausted"[\s\S]{0,200}"QUOTA_EXCEEDED"[\s\S]{0,200}429/);
  }
});

test("idle governance sync is skipped at boot: no transaction without pending changes or removals", async () => {
  const store = new Map();
  globalThis.window = {
    localStorage: {
      getItem: (key) => (store.has(key) ? store.get(key) : null),
      setItem: (key, value) => store.set(key, String(value)),
      removeItem: (key) => store.delete(key),
    },
  };

  const pushes = [];
  const governance = await vite.ssrLoadModule("/src/services/governanceSync.ts");
  governance.setGovernanceTransport({
    push: async (channel) => {
      pushes.push(channel);
      return { records: [], removed: [] };
    },
    pull: async () => ({ records: [], removed: [] }),
  });

  const { startGovernanceSync } = await vite.ssrLoadModule("/src/services/governanceMetrics.ts");

  await startGovernanceSync();
  assert.deepEqual(pushes, [], "a session with nothing unsent must not open a Firestore transaction");

  store.set(governance.GOVERNANCE_DIRTY_KEY, JSON.stringify(["audits"]));
  await startGovernanceSync();
  assert.deepEqual(pushes, ["audits"], "only the channel with unsent work is synced");

  assert.equal(governance.hasGovernancePendingWork("audits"), false, "a successful send clears the pending marker");
  globalThis.window = undefined;
});

test("the Platform page does not poll the server; it reloads on open and on the Atualizar button", () => {
  const platform = source("src/pages/Platform/Platform.tsx");

  assert.doesNotMatch(platform, /setInterval/);
  assert.match(platform, /onClick=\{refresh\}/);
});

test("the security rules read the profile once per request", () => {
  const rules = source("firestore.rules");
  const active = rules.match(/function active\(\)[^}]*\}/);

  assert.ok(active, "active() must exist");
  assert.equal((active[0].match(/profileOf\(/g) ?? []).length, 1, "one profile read per check");
  assert.doesNotMatch(active[0], /exists\(/);
});
