import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { createServer } from "vite";

const storage = new Map();
const eventListeners = new Map();
let failWrites = false;
let failRemovals = false;
let failReads = false;

function contrastRatio(foreground, background) {
  const luminance = (hex) => {
    const channels = hex.match(/[0-9a-f]{2}/gi).map((value) => Number.parseInt(value, 16) / 255);
    const [red, green, blue] = channels.map((channel) =>
      channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4,
    );
    return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
  };
  const values = [luminance(foreground), luminance(background)].sort((a, b) => b - a);
  return (values[0] + 0.05) / (values[1] + 0.05);
}

const localStorage = {
  getItem: (key) => {
    if (failReads) throw new Error("storage unavailable");
    return storage.get(key) ?? null;
  },
  setItem: (key, value) => {
    if (failWrites) throw new Error("storage unavailable");
    storage.set(key, value);
  },
  removeItem: (key) => {
    if (failRemovals) throw new Error("storage unavailable");
    storage.delete(key);
  },
  key: (index) => [...storage.keys()][index] ?? null,
  get length() {
    return storage.size;
  },
};

globalThis.window = {
  localStorage,
  addEventListener: (name, listener) => {
    const listeners = eventListeners.get(name) ?? new Set();
    listeners.add(listener);
    eventListeners.set(name, listeners);
  },
  removeEventListener: (name, listener) => eventListeners.get(name)?.delete(listener),
  clearTimeout,
  setTimeout,
};

const vite = await createServer({
  root: new URL("..", import.meta.url).pathname,
  configFile: false,
  logLevel: "silent",
  appType: "custom",
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true, include: [] },
});
const conceptNotes = await vite.ssrLoadModule("/src/services/conceptNotesService.ts");
const studyNotes = await vite.ssrLoadModule("/src/services/studyNotesService.ts");
test.after(() => vite.close());
test.beforeEach(() => {
  storage.clear();
  failWrites = false;
  failRemovals = false;
  failReads = false;
});

test("concept-note writes report real storage failures and cross-tab updates are observable", async () => {
  const updates = [];
  const unsubscribe = conceptNotes.subscribeToNoteChanges("gc", (id, value) => updates.push([id, value]));

  assert.equal(conceptNotes.saveNotes("gc", "Minha anotação"), true);
  assert.equal(conceptNotes.loadNotes("gc"), "Minha anotação");

  storage.set("notes:gc", "alterada em outra aba");
  for (const listener of eventListeners.get("storage") ?? []) {
    listener({ key: "notes:gc", newValue: "alterada em outra aba" });
  }
  assert.deepEqual(updates, [["gc", "alterada em outra aba"]]);

  failWrites = true;
  assert.equal(conceptNotes.saveNotes("gc", "não persistida"), false);
  failWrites = false;
  failReads = true;
  assert.throws(() => conceptNotes.loadNotes("gc"), /Não foi possível ler/);
  await assert.rejects(() => studyNotes.getNote(), /Não foi possível ler/);
  await assert.rejects(() => studyNotes.getDraftNote(), /Não foi possível ler/);
  failReads = false;
  failWrites = true;
  assert.equal(conceptNotes.saveNotes("gc", "não persistida"), false);
  failWrites = false;
  failRemovals = true;
  assert.equal(conceptNotes.clearNotes("gc"), false);
  unsubscribe();
});

test("conflict drafts survive reload storage but are excluded from search and sync snapshots", async () => {
  conceptNotes.saveNotes("gc", "versão remota");
  assert.equal(conceptNotes.saveDraftNotes("gc", "rascunho local"), true);
  assert.equal(conceptNotes.loadDraftNotes("gc"), "rascunho local");
  assert.deepEqual(conceptNotes.listNotes(), [{ conceptId: "gc", notes: "versão remota" }]);

  const { LocalStorageProvider } = await vite.ssrLoadModule("/src/persistence/LocalStorageProvider.ts");
  const snapshot = await new LocalStorageProvider().loadNotes();
  assert.deepEqual(snapshot?.concepts, { gc: "versão remota" });

  assert.equal(conceptNotes.clearDraftNotes("gc"), true);
  assert.equal(conceptNotes.loadDraftNotes("gc"), null);
});

test("the Diary exposes failed writes and retains an isolated local conflict draft", async () => {
  const draftKey = "devlife.study_notes.draft.v1";
  await studyNotes.saveDraftNote("rascunho ainda não sincronizado");
  assert.equal(await studyNotes.getDraftNote(), "rascunho ainda não sincronizado");

  failWrites = true;
  await assert.rejects(() => studyNotes.saveNote("não gravado"), /Não foi possível salvar/);
  await assert.rejects(() => studyNotes.saveDraftNote("falha"), /preservar o rascunho/);
  failWrites = false;

  await studyNotes.clearDraftNote();
  assert.equal(storage.has(draftKey), false);
});

test("note and Diary components guard deletion, late loads, unloads, conflicts and honest save states", async () => {
  const concept = await readFile(new URL("../src/components/knowledge/ConceptNotes.tsx", import.meta.url), "utf8");
  const diary = await readFile(new URL("../src/pages/StudyNotes/StudyNotesView.tsx", import.meta.url), "utf8");

  assert.match(concept, /Confirmar limpeza/);
  assert.match(concept, /Cancelar/);
  assert.match(concept, /Salvo neste navegador/);
  assert.match(concept, /Sincronização pendente/);
  assert.match(concept, /subscribeToNoteChanges/);
  assert.match(concept, /dirty\.current[\s\S]*remoteVersionRef\.current = changedNotes/);
  assert.match(concept, /addEventListener\("pagehide"/);
  assert.match(concept, /addEventListener\("beforeunload"/);
  assert.match(concept, /Manter esta versão/);
  assert.match(concept, /Usar a versão da outra aba/);

  assert.match(diary, /editVersion\.current === startingEditVersion/);
  assert.match(diary, /addEventListener\("storage", onStorage\)/);
  assert.match(diary, /addEventListener\("pagehide"/);
  assert.match(diary, /addEventListener\("beforeunload"/);
  assert.match(diary, /Confirmar exclusão/);
  assert.match(diary, /não são sincronizadas com sua conta/);
  assert.match(diary, /saveState === "error"/);
  assert.match(diary, /getDraftNote/);
  assert.match(diary, /remoteContentRef\.current !== null/);
});

test("Glossary cards stay compact and details use an accessible floating panel in both themes", async () => {
  const view = await readFile(new URL("../src/pages/Glossary/GlossaryView.tsx", import.meta.url), "utf8");
  const detail = await readFile(new URL("../src/pages/Glossary/GlossaryDetailCard.tsx", import.meta.url), "utf8");
  const baseCss = await readFile(new URL("../src/index.css", import.meta.url), "utf8");
  const themeCss = await readFile(new URL("../src/theme/bahiaCorporate.css", import.meta.url), "utf8");

  assert.match(view, /className="glossary-card"/);
  assert.match(view, /aria-haspopup="dialog"/);
  assert.match(view, /terms\.map\(\(item, index\)/);
  assert.doesNotMatch(view, /GLOSSARY_PAGE_SIZE|glossary-show-more|glossary-card__toggle|aria-expanded=\{expanded\}/);
  assert.match(detail, /<AccessibleCodeBlock\b/);
  assert.match(detail, /Copiar resumo/);
  assert.match(baseCss, /\.glossary-card\s*\{[^}]*background: var\(--bg-surface/);
  assert.match(baseCss, /\.glossary-card\s*\{[^}]*height: 152px;/);
  assert.match(baseCss, /\.glossary-card__trigger:focus-visible/);
  assert.match(baseCss, /\.glossary-filter\s*\{\s*min-height: 44px/);
  assert.match(baseCss, /\.glossary-card__delete-btn\s*\{[^}]*width: 44px;\s*height: 44px;/);
  assert.match(baseCss, /\.glossary-drawer\s*\{[^}]*position: fixed;/);
  assert.match(baseCss, /\.glossary-detail\s*\{[^}]*width: min\(480px[^}]*transition: transform 0\.3s ease-out;/);
  assert.match(baseCss, /\.glossary-controls-container\s*\{[^}]*padding: 14px 16px/);
  assert.match(baseCss, /\.glossary-search__clear:focus-visible/);
  assert.match(baseCss, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(themeCss, /html\[data-theme-preview="bahia-corporate"\] \.glossary-card\s*\{[^}]*background: var\(--bg-surface\)/);
  assert.match(themeCss, /glossary-badge--custom[\s\S]*color: #146c43/);
  assert.match(themeCss, /glossary-controls-container/);
  assert.match(themeCss, /glossary-filter:hover:not\(\.glossary-filter--active\)/);
  assert.match(baseCss, /--accent-soft:\s*#6CB4FF/);
  assert.match(baseCss, /--surface-chip:\s*#1B1B20/);
  assert.match(view, /categoryAccent\(item\.category\)/);
  assert.doesNotMatch(themeCss, /glossary-card__category/);
  assert.ok(contrastRatio("#6cb4ff", "#1b1b20") >= 4.5, "dark category badge meets WCAG AA");
  assert.ok(contrastRatio("#146c43", "#e8f6ee") >= 4.5, "light custom-term badge meets WCAG AA");
  assert.ok(contrastRatio("#0033b8", "#eaf0fd") >= 4.5, "light category badge meets WCAG AA");
});
