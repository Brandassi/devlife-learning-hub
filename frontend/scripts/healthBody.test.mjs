import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";

// healthBody.ts has no imports, so the project's own TypeScript can turn it into JavaScript here
// and the test needs no extra tooling.
const source = readFileSync(new URL("../src/persistence/healthBody.ts", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } });
const { storageState } = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString("base64")}`);

// The contract between the bridge's /api/health and the browser's storage health.
// A regression here (Sprint 21.5 changed "ok" to "UP") made every healthy MySQL read as an error.

test("the Sprint 21.5 body: sync UP is a working storage", () => {
  assert.equal(storageState({ status: "UP", sync: "UP" }), "ok");
});

test("the learner's storage is what 'sync' says, not the overall status", () => {
  assert.equal(storageState({ status: "DOWN", sync: "UP" }), "ok");
  assert.equal(storageState({ status: "UP", sync: "DOWN" }), "error");
});

test("MySQL down is an error", () => {
  assert.equal(storageState({ status: "DOWN", sync: "DOWN" }), "error");
});

test("storage.mode=local is disabled, not an error", () => {
  assert.equal(storageState({ status: "UP", sync: "DISABLED" }), "disabled");
});

test("the body before Sprint 21.5 is still understood", () => {
  assert.equal(storageState({ status: "ok" }), "ok");
  assert.equal(storageState({ status: "disabled" }), "disabled");
  assert.equal(storageState({ status: "error" }), "error");
});

test("anything unknown is an error, never a silent ok", () => {
  assert.equal(storageState({}), "error");
  assert.equal(storageState({ status: 42, sync: null }), "error");
  assert.equal(storageState({ sync: "UNKNOWN" }), "error");
});
