import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { createServer } from "vite";

const vite = await createServer({
  root: new URL("..", import.meta.url).pathname,
  configFile: false,
  logLevel: "silent",
  appType: "custom",
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true, include: [] },
});
const { activateDialogFocusTrap } = await vite.ssrLoadModule("/src/hooks/useDialogFocus.ts");
test.after(() => vite.close());

class FocusTarget {
  constructor(ownerDocument) {
    this.ownerDocument = ownerDocument;
    this.isConnected = true;
  }

  matches() {
    return false;
  }

  closest() {
    return null;
  }

  getClientRects() {
    return [{}];
  }

  focus() {
    this.ownerDocument.activeElement = this;
    this.ownerDocument.dispatch("focusin", { target: this });
  }
}

class FakeDocument {
  activeElement = null;
  modals = [];
  listeners = new Map();

  addEventListener(type, listener) {
    const listeners = this.listeners.get(type) ?? new Set();
    listeners.add(listener);
    this.listeners.set(type, listeners);
  }

  removeEventListener(type, listener) {
    this.listeners.get(type)?.delete(listener);
  }

  querySelectorAll() {
    return this.modals;
  }

  dispatch(type, event) {
    for (const listener of this.listeners.get(type) ?? []) listener(event);
  }
}

class FakeDialog extends FocusTarget {
  constructor(ownerDocument, focusable) {
    super(ownerDocument);
    this.focusable = focusable;
  }

  querySelectorAll() {
    return this.focusable;
  }

  contains(target) {
    return target === this || this.focusable.includes(target);
  }
}

function keyEvent(key, { shiftKey = false } = {}) {
  return {
    key,
    shiftKey,
    defaultPrevented: false,
    propagationStopped: false,
    preventDefault() {
      this.defaultPrevented = true;
    },
    stopPropagation() {
      this.propagationStopped = true;
    },
  };
}

test("the open modal traps Tab in both directions and returns focus to its opener on close", () => {
  const ownerDocument = new FakeDocument();
  const opener = new FocusTarget(ownerDocument);
  const first = new FocusTarget(ownerDocument);
  const last = new FocusTarget(ownerDocument);
  const dialog = new FakeDialog(ownerDocument, [first, last]);
  ownerDocument.activeElement = opener;
  ownerDocument.modals = [dialog];
  let closed = false;

  const cleanup = activateDialogFocusTrap(dialog, () => {
    closed = true;
  });

  assert.equal(ownerDocument.activeElement, first, "opening moves focus to the first interactive element");

  const backwards = keyEvent("Tab", { shiftKey: true });
  ownerDocument.dispatch("keydown", backwards);
  assert.equal(ownerDocument.activeElement, last, "Shift+Tab wraps from first to last");
  assert.equal(backwards.defaultPrevented, true);

  const forwards = keyEvent("Tab");
  ownerDocument.dispatch("keydown", forwards);
  assert.equal(ownerDocument.activeElement, first, "Tab wraps from last to first");
  assert.equal(forwards.defaultPrevented, true);

  const outside = new FocusTarget(ownerDocument);
  outside.focus();
  assert.equal(ownerDocument.activeElement, first, "focus cannot escape to a background control");

  const escape = keyEvent("Escape");
  ownerDocument.dispatch("keydown", escape);
  assert.equal(closed, true, "Escape requests modal closure");
  assert.equal(escape.defaultPrevented, true);

  cleanup();
  assert.equal(ownerDocument.activeElement, opener, "closing restores focus to the opener");
});

test("the main layout exposes a keyboard-visible skip link to the focusable main region", async () => {
  const layout = await readFile(new URL("../src/layouts/MainLayout.tsx", import.meta.url), "utf8");
  const styles = await readFile(new URL("../src/index.css", import.meta.url), "utf8");

  assert.match(layout, /<a className="skip-link" href="#main-content" onClick=\{handleSkipToMain\}>Pular para o conteúdo<\/a>/);
  assert.match(layout, /event\.preventDefault\(\)/);
  assert.match(layout, /main\.focus\(\{ preventScroll: false \}\)/);
  assert.match(layout, /<main id="main-content" tabIndex=\{-1\}/);
  assert.match(styles, /\.skip-link\s*\{[\s\S]*?clip-path:\s*inset\(50%\);/);
  assert.match(styles, /\.skip-link:focus-visible\s*\{\s*top:\s*1rem;/);
});
