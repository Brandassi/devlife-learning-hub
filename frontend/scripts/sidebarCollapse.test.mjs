import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "vite";

const storage = new Map();
const listeners = new Map();
globalThis.window = {
  localStorage: {
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
    removeItem: (key) => storage.delete(key),
  },
  addEventListener: (type, listener) => listeners.set(type, [...(listeners.get(type) ?? []), listener]),
  removeEventListener: (type, listener) => listeners.set(type, (listeners.get(type) ?? []).filter((item) => item !== listener)),
  dispatchEvent: (event) => {
    for (const listener of listeners.get(event.type) ?? []) listener(event);
    return true;
  },
};

const KEY = "devlife.sidebar.collapsed.v1";

const vite = await createServer({
  root: new URL("..", import.meta.url).pathname,
  configFile: false,
  logLevel: "silent",
  appType: "custom",
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true, include: [] },
});
const sidebar = await vite.ssrLoadModule("/src/components/navigation/sidebarState.ts");
test.after(() => vite.close());
test.beforeEach(() => {
  storage.clear();
  listeners.clear();
});

const key = (overrides = {}) => ({ key: "b", ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, target: { tagName: "DIV" }, ...overrides });

test("the sidebar starts expanded when nothing is stored", () => {
  assert.equal(sidebar.isSidebarCollapsed(), false);
  assert.equal(storage.has(KEY), false);

  storage.set(KEY, "lixo");
  assert.equal(sidebar.isSidebarCollapsed(), false, "anything but \"true\" means expanded");
});

test("toggling flips false to true, stores it, and flips back", () => {
  assert.equal(sidebar.toggleSidebarCollapse(), true);
  assert.equal(storage.get(KEY), "true");
  assert.equal(sidebar.isSidebarCollapsed(), true);

  assert.equal(sidebar.toggleSidebarCollapse(), false);
  assert.equal(storage.get(KEY), "false");
  assert.equal(sidebar.isSidebarCollapsed(), false);

  sidebar.setSidebarCollapsed(true);
  assert.equal(sidebar.isSidebarCollapsed(), true);
});

test("a stored state survives a reload", () => {
  storage.set(KEY, "true");
  assert.equal(sidebar.isSidebarCollapsed(), true);

  storage.set(KEY, "false");
  assert.equal(sidebar.isSidebarCollapsed(), false);
});

test("subscribers hear every change right away, and stop hearing after unsubscribing", () => {
  let heard = 0;
  const stop = sidebar.subscribeToSidebarCollapse(() => {
    heard += 1;
  });

  sidebar.toggleSidebarCollapse();
  sidebar.toggleSidebarCollapse();
  assert.equal(heard, 2);

  stop();
  sidebar.toggleSidebarCollapse();
  assert.equal(heard, 2);

  let fromOtherTab = 0;
  const stopTab = sidebar.subscribeToSidebarCollapse(() => {
    fromOtherTab += 1;
  });
  window.dispatchEvent(Object.assign(new Event("storage"), { key: KEY }));
  window.dispatchEvent(Object.assign(new Event("storage"), { key: "outra.chave" }));
  assert.equal(fromOtherTab, 1, "only this key counts");
  stopTab();
});

test("a blocked storage falls back to expanded and still announces the change", () => {
  const original = window.localStorage;
  window.localStorage = {
    getItem: () => {
      throw new Error("blocked");
    },
    setItem: () => {
      throw new Error("blocked");
    },
  };

  let heard = 0;
  const stop = sidebar.subscribeToSidebarCollapse(() => {
    heard += 1;
  });

  assert.equal(sidebar.isSidebarCollapsed(), false);
  assert.doesNotThrow(() => sidebar.toggleSidebarCollapse());
  assert.equal(heard, 1);

  stop();
  window.localStorage = original;
});

test("aria-expanded and the labels follow the state", () => {
  const expanded = sidebar.sidebarToggleA11y(false);
  const collapsed = sidebar.sidebarToggleA11y(true);

  assert.equal(expanded["aria-expanded"], true);
  assert.equal(expanded["aria-label"], "Recolher menu lateral (Ctrl+B)");
  assert.equal(collapsed["aria-expanded"], false);
  assert.equal(collapsed["aria-label"], "Expandir menu lateral (Ctrl+B)");
  assert.equal(expanded["aria-keyshortcuts"], "Control+B Meta+B");
  assert.equal(collapsed["aria-keyshortcuts"], "Control+B Meta+B");

  sidebar.toggleSidebarCollapse();
  assert.equal(sidebar.sidebarToggleA11y(sidebar.isSidebarCollapsed())["aria-expanded"], false);
  sidebar.toggleSidebarCollapse();
  assert.equal(sidebar.sidebarToggleA11y(sidebar.isSidebarCollapsed())["aria-expanded"], true);
});

test("Ctrl/Cmd + B works from anywhere; \"[\" only when nothing is being typed", () => {
  assert.equal(sidebar.isSidebarShortcut(key({ ctrlKey: true })), true);
  assert.equal(sidebar.isSidebarShortcut(key({ metaKey: true })), true);
  assert.equal(sidebar.isSidebarShortcut(key({ ctrlKey: true, key: "B" })), true);
  assert.equal(sidebar.isSidebarShortcut(key({ ctrlKey: true, target: { tagName: "INPUT" } })), true, "Ctrl+B even in a field");
  assert.equal(sidebar.isSidebarShortcut(key()), false, "a plain b is just a letter");
  assert.equal(sidebar.isSidebarShortcut(key({ ctrlKey: true, shiftKey: true })), false);
  assert.equal(sidebar.isSidebarShortcut(key({ ctrlKey: true, altKey: true })), false);

  assert.equal(sidebar.isSidebarShortcut(key({ key: "[" })), true);
  for (const target of [{ tagName: "INPUT" }, { tagName: "textarea" }, { tagName: "SELECT" }, { tagName: "DIV", isContentEditable: true }]) {
    assert.equal(sidebar.isSidebarShortcut(key({ key: "[", target })), false, JSON.stringify(target));
  }
  assert.equal(sidebar.isSidebarShortcut(key({ key: "[", ctrlKey: true })), false);
  assert.equal(sidebar.isSidebarShortcut(key({ key: "k", ctrlKey: true })), false);
  assert.equal(sidebar.isEditableTarget(null), false);
});
