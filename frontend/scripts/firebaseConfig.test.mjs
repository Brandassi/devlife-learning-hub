import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "vite";

// The Firebase settings of a build: complete, or a clear error. Never a silent fallback.

const vite = await createServer({
  root: new URL("..", import.meta.url).pathname,
  configFile: false,
  logLevel: "silent",
  appType: "custom",
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true, include: [] },
});
const config = await vite.ssrLoadModule("/src/platform/firebase/firebaseConfig.ts");
test.after(() => vite.close());

const complete = {
  VITE_FIREBASE_API_KEY: "key",
  VITE_FIREBASE_AUTH_DOMAIN: "devlife.firebaseapp.com",
  VITE_FIREBASE_PROJECT_ID: "devlife",
  VITE_FIREBASE_APP_ID: "1:123:web:abc",
};

test("complete settings are read as they are", () => {
  const settings = config.readFirebaseSettings(complete);

  assert.deepEqual(settings.options, { apiKey: "key", authDomain: "devlife.firebaseapp.com", projectId: "devlife", appId: "1:123:web:abc" });
  assert.equal(settings.useEmulators, false);
  assert.equal(settings.emulatorHost, "127.0.0.1");
});

test("missing settings fail with their names, and nothing falls back", () => {
  assert.throws(
    () => config.readFirebaseSettings({}),
    (error) => error instanceof config.FirebaseConfigError && error.missing.length === 4 && /VITE_FIREBASE_PROJECT_ID/.test(error.message),
  );
  assert.throws(() => config.readFirebaseSettings({ ...complete, VITE_FIREBASE_API_KEY: "   " }), (error) => error.missing.join() === "VITE_FIREBASE_API_KEY");
  assert.throws(() => config.readFirebaseSettings({ ...complete, VITE_FIREBASE_USE_EMULATORS: "false", VITE_FIREBASE_APP_ID: undefined }), (error) => error.missing.join() === "VITE_FIREBASE_APP_ID");
});

test("the emulators need no real project, and cannot be reached by a real build by mistake", () => {
  const settings = config.readFirebaseSettings({ VITE_FIREBASE_USE_EMULATORS: "true", VITE_FIREBASE_EMULATOR_HOST: "10.0.0.5" });

  assert.equal(settings.useEmulators, true);
  assert.equal(settings.options.projectId, "demo-devlife", "a demo project cannot touch a real one");
  assert.equal(settings.emulatorHost, "10.0.0.5");
  assert.equal(config.readFirebaseSettings({ ...complete, VITE_FIREBASE_USE_EMULATORS: "TRUE" }).options.projectId, "devlife");
  assert.equal(config.readFirebaseSettings({ ...complete, VITE_FIREBASE_USE_EMULATORS: "yes" }).useEmulators, false, "only the word true turns it on");
});
