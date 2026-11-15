import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";

// noteDiff.ts and noteConflicts.ts have no value imports, so the project's own TypeScript turns them into JavaScript.
const load = async (file) => {
  const source = readFileSync(new URL(`../src/platform/sync/${file}`, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } });

  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString("base64")}`);
};
const { diffNotes, sideOf, diffStats, suggestMerge } = await load("noteDiff.ts");
const { viewOf, byNewest } = await load("noteConflicts.ts");

const text = (segments) => segments.map((segment) => segment.text).join("");

test("identical texts are one shared segment; two empty texts are none", () => {
  assert.deepEqual(diffNotes("abc def", "abc def"), [{ kind: "same", text: "abc def" }]);
  assert.deepEqual(diffNotes("", ""), []);
});

test("added and removed words are marked on the side that has them, and each side rebuilds its own text exactly", () => {
  const mine = "Java é uma linguagem compilada e orientada a objetos";
  const theirs = "Java é uma linguagem interpretada e orientada a objetos com JVM";
  const segments = diffNotes(mine, theirs);

  assert.equal(text(sideOf(segments, "mine")), mine);
  assert.equal(text(sideOf(segments, "theirs")), theirs);
  assert.deepEqual(segments.filter((segment) => segment.kind === "mine").map((segment) => segment.text.trim()), ["compilada"]);
  assert.ok(segments.filter((segment) => segment.kind === "theirs").map((segment) => segment.text.trim()).join(" ").includes("interpretada"));

  const stats = diffStats(segments);

  assert.equal(stats.onlyMine, 1);
  assert.ok(stats.onlyTheirs >= 3);
});

test("changed words separated only by spaces are one highlight, and the text is unchanged", () => {
  const mine = "A subclasse herda atributos e métodos. Construtores não são herdados.";
  const theirs = "A subclasse herda métodos públicos. Usar super() para chamar.";
  const marks = sideOf(diffNotes(mine, theirs), "mine").filter((segment) => segment.kind === "mine");

  assert.ok(marks.length <= 3, `expected few highlights, got ${marks.length}: ${JSON.stringify(marks.map((m) => m.text))}`);
  assert.equal(text(sideOf(diffNotes(mine, theirs), "mine")), mine);
});

test("the round trip holds for any pair of texts (whitespace, accents, multi-line, empty side)", () => {
  const pairs = [["", "só deles"], ["só meu", ""], ["a\nb\nc", "a\nx\nc\nd"], ["  espaços  ", "espaços"], ["ação coração", "coração ação"]];

  for (const [mine, theirs] of pairs) {
    const segments = diffNotes(mine, theirs);

    assert.equal(text(sideOf(segments, "mine")), mine, JSON.stringify([mine, theirs]));
    assert.equal(text(sideOf(segments, "theirs")), theirs, JSON.stringify([mine, theirs]));
  }
});

test("a very large pair falls back to lines and then to 'different' instead of freezing the page", () => {
  const big = (word) => Array.from({ length: 3_000 }, (_, index) => `${word}${index} ${word}${index + 1}\n`).join("");
  const began = Date.now();
  const segments = diffNotes(big("a"), big("b"));

  assert.ok(Date.now() - began < 3_000, "fast");
  assert.equal(text(sideOf(segments, "mine")), big("a"));
  assert.equal(text(sideOf(segments, "theirs")), big("b"));
});

test("suggestMerge: the other text, then only the lines of mine it does not have; never loses a line", () => {
  assert.equal(suggestMerge("só meu", null), "só meu");
  assert.equal(suggestMerge(null, "só deles"), "só deles");
  assert.equal(suggestMerge("igual", "igual"), "igual");
  assert.equal(suggestMerge("a\nb", "a\nc"), "a\nc\n\nb");
  assert.equal(suggestMerge("a", "a\nb"), "a\nb", "mine is contained in theirs: nothing to add");

  const merged = suggestMerge("x\ny\nz", "y\nw");

  for (const line of ["x", "y", "z", "w"]) {
    assert.ok(merged.split("\n").includes(line), line);
  }
});

const conflict = { id: 1, section: "notes", key: "k", rule: "MANUAL", state: "DETECTED", createdAt: "2026-11-14T10:00:00.000Z", deviceId: "B", remoteDeviceId: "A", baseVersion: 1, serverVersion: 2, localValue: "text B", remoteValue: "text A", resolvedValue: null, resolution: null, resolvedAt: null };

test("viewOf: from the device that lost, mine is the server's local_value and 'keep mine' is `local`", () => {
  const view = viewOf(conflict, "B");

  assert.deepEqual([view.mine, view.theirs, view.chooseMine, view.chooseTheirs, view.mineDeviceId, view.theirsDeviceId], ["text B", "text A", "local", "remote", "B", "A"]);
});

test("viewOf: from the OTHER device the sides swap, so 'keep mine' is `remote` and never erases the person's own text", () => {
  const view = viewOf(conflict, "A");

  assert.deepEqual([view.mine, view.theirs, view.chooseMine, view.chooseTheirs, view.mineDeviceId, view.theirsDeviceId], ["text A", "text B", "remote", "local", "A", "B"]);
  assert.deepEqual([viewOf(conflict, "C").chooseMine, viewOf(conflict, null).chooseMine], ["remote", "remote"], "a third device or an unknown one is not the loser");
});

test("byNewest orders by detection time", () => {
  const later = { ...conflict, id: 2, createdAt: "2026-11-14T11:00:00.000Z" };

  assert.deepEqual(byNewest([conflict, later]).map((item) => item.id), [2, 1]);
});
