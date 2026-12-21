import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createServer } from "vite";

// Getting the lesson challenge (the PR review) right never finishes the lesson: only the lesson's own "Concluir aula"
// button does. The practice exercises never did.

const maps = { local: new Map(), session: new Map() };
const store = (map) => ({ getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, String(v)), removeItem: (k) => map.delete(k), key: (i) => [...map.keys()][i] ?? null, get length() { return map.size; } });
const noop = () => undefined;
globalThis.window = { localStorage: store(maps.local), sessionStorage: store(maps.session), location: { hostname: "127.0.0.1", origin: "http://127.0.0.1:5173", reload: noop, assign: noop }, addEventListener: noop, removeEventListener: noop, dispatchEvent: () => true, setTimeout, clearTimeout, setInterval: () => 0 };
globalThis.document = { addEventListener: noop, visibilityState: "visible", createElement: () => ({ style: {}, setAttribute: noop, appendChild: noop }), createTextNode: () => ({}), head: { appendChild: noop }, body: { appendChild: noop }, getElementsByTagName: () => [] };

const root = new URL("..", import.meta.url).pathname;
const vite = await createServer({ root, configFile: false, logLevel: "silent", appType: "custom", server: { middlewareMode: true, hmr: false, watch: null }, optimizeDeps: { noDiscovery: true, include: [] } });
const challenges = await vite.ssrLoadModule("/src/services/lessonChallengeService.ts");
const progress = await vite.ssrLoadModule("/src/services/progressService.ts");
test.after(() => vite.close());

test("a correct answer to the lesson challenge leaves the lesson exactly as it was", () => {
  const conceptId = "tipos-primitivos";
  const before = progress.getConceptStatus(conceptId);
  const challenge = challenges.getCodeChallengeForConcept(conceptId);
  const right = challenge.options.find((option) => option.isCorrect);
  const outcome = challenges.recordCodeChallengeAttempt(challenge, right.id);

  assert.equal(outcome.option.isCorrect, true);
  assert.equal(outcome.result.correct, true);
  assert.equal(progress.getConceptStatus(conceptId), before, "the lesson status did not change");
  assert.notEqual(progress.getConceptStatus(conceptId), "COMPLETED");
  assert.equal(progress.getVideoProgress(conceptId)?.status ?? "NOT_STARTED", before === "COMPLETED" ? "COMPLETED" : "NOT_STARTED");
});

test("the lesson is finished only by its own button: completing it still works", () => {
  progress.completeLesson("hello-world");
  assert.equal(progress.getConceptStatus("hello-world"), "COMPLETED");
});

test("the challenge card does not finish lessons: no completion call, no confetti, no celebration", () => {
  const source = readFileSync(new URL("src/components/knowledge/LessonChallengeCard.tsx", `file://${root}/`), "utf8");

  assert.ok(!/completeLesson|triggerLessonConfetti|notify\.lessonCompleted|flushProgress/.test(source), "LessonChallengeCard must not complete the lesson");
  assert.match(source, /Concluir aula/, "it tells the person to use the lesson's own button");
});
