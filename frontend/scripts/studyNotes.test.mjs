import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "vite";

const storage = new Map();
globalThis.window = {
  localStorage: {
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
    removeItem: (key) => storage.delete(key),
  },
};

const vite = await createServer({
  root: new URL("..", import.meta.url).pathname,
  configFile: false,
  logLevel: "silent",
  appType: "custom",
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true, include: [] },
});
const notes = await vite.ssrLoadModule("/src/services/studyNotesService.ts");
test.after(() => vite.close());
test.beforeEach(() => storage.clear());

test("a new question is PENDING, has a unique id and is persisted", async () => {
  const first = await notes.addQuestion("  Retry no Gateway  ", "Travei no backoff");
  const second = await notes.addQuestion("Outra dúvida", "");

  assert.equal(first.status, "PENDING");
  assert.equal(first.title, "Retry no Gateway");
  assert.notEqual(first.id, second.id);
  assert.equal((await notes.getQuestions()).length, 2);
  assert.ok(storage.has("devlife.study_notes.v1"));
  await assert.rejects(() => notes.addQuestion("   ", "sem título"));
});

test("toggleQuestionStatus flips PENDING and RESOLVED, and deleteQuestion removes", async () => {
  const question = await notes.addQuestion("Dúvida", "ctx");

  assert.equal((await notes.toggleQuestionStatus(question.id)).status, "RESOLVED");
  assert.equal((await notes.toggleQuestionStatus(question.id)).status, "PENDING");
  assert.equal(await notes.toggleQuestionStatus("inexistente"), null);

  await notes.deleteQuestion(question.id);
  assert.equal((await notes.getQuestions()).length, 0);
});

test("saveNote overwrites the previous content and updates lastUpdated, keeping questions", async () => {
  await notes.addQuestion("Mantida", "");
  const first = await notes.saveNote("kubectl get pods");
  const second = await notes.saveNote("mvn -q compile");
  const stored = await notes.getNote();

  assert.equal(stored.content, "mvn -q compile");
  assert.ok(Date.parse(second.lastUpdated) >= Date.parse(first.lastUpdated));
  assert.equal((await notes.getQuestions()).length, 1);
});
