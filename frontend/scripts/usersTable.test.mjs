import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";

const storage = new Map();
globalThis.window = {
  localStorage: {
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, String(value)),
    removeItem: (key) => storage.delete(key),
    key: (index) => [...storage.keys()][index] ?? null,
    get length() { return storage.size; },
  },
  location: { origin: "http://127.0.0.1" },
  addEventListener() {},
  removeEventListener() {},
};
globalThis.document = { addEventListener() {}, visibilityState: "visible" };

const vite = await createServer({
  root: new URL("..", import.meta.url).pathname,
  configFile: false,
  logLevel: "silent",
  appType: "custom",
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true, include: [] },
});
const { default: UsersTable } = await vite.ssrLoadModule("/src/components/platform/UsersTable.tsx");
test.after(() => vite.close());

test("delete is offered only when the backend supports it", () => {
  const props = {
    users: [{ id: "student", firstName: "Ana", lastName: "Teste", username: "ana", email: "ana@example.test", role: "STUDENT", status: "ACTIVE", lastLoginAt: null }],
    currentUserId: "admin",
    nowMs: Date.now(),
    busyId: null,
    onEdit() {}, onDisable() {}, onActivate() {}, onDelete() {},
  };
  const render = (canDelete) => renderToStaticMarkup(createElement(UsersTable, { ...props, canDelete }));
  assert.doesNotMatch(render(false), /aria-label="Excluir Ana Teste"/);
  assert.match(render(true), /aria-label="Excluir Ana Teste"/);
});
