import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "vite";

// The answers of every multiple-choice question are shown in a random order, and what is stored and graded keeps
// pointing at the original option, so results saved before stay valid.

const vite = await createServer({ root: new URL("..", import.meta.url).pathname, configFile: false, logLevel: "silent", appType: "custom", server: { middlewareMode: true, hmr: false, watch: null }, optimizeDeps: { noDiscovery: true, include: [] } });
const shuffle = await vite.ssrLoadModule("/src/utils/shuffle.ts");
const exercises = await vite.ssrLoadModule("/src/services/exerciseService.ts");
test.after(() => vite.close());

const { shuffled, shuffledOptions, seededRandom } = shuffle;

test("a shuffle is a permutation of the same items and never changes its input", () => {
  const input = ["a", "b", "c", "d"];
  const out = shuffled(input, seededRandom(7));

  assert.deepEqual([...out].sort(), input);
  assert.deepEqual(input, ["a", "b", "c", "d"]);
  assert.deepEqual(shuffled([], seededRandom(1)), []);
  assert.deepEqual(shuffled(["x"], seededRandom(1)), ["x"]);
});

test("the same seed gives the same order, another seed another one", () => {
  const items = Array.from({ length: 8 }, (_, index) => index);

  assert.deepEqual(shuffled(items, seededRandom(42)), shuffled(items, seededRandom(42)));
  assert.notDeepEqual(shuffled(items, seededRandom(42)), shuffled(items, seededRandom(43)));
});

test("each option keeps its original index, and the order is never the original one", () => {
  const options = ["certa", "errada 1", "errada 2", "errada 3"];

  for (let seed = 1; seed <= 200; seed += 1) {
    const placed = shuffledOptions(options, seededRandom(seed));

    assert.ok(placed.every(({ value, index }) => options[index] === value), "the index of each option is the original one");
    assert.deepEqual(placed.map((item) => item.index).sort(), [0, 1, 2, 3]);
    assert.notDeepEqual(placed.map((item) => item.index), [0, 1, 2, 3], `seed ${seed} left the original order`);
  }

  assert.deepEqual(shuffledOptions(["só uma"], seededRandom(1)).map((item) => item.index), [0]);
});

test("the right answer lands in every position, roughly as often as in any other (no favourite place)", () => {
  const counts = [0, 0, 0, 0];
  const random = seededRandom(2026);

  for (let run = 0; run < 4000; run += 1) {
    const position = shuffledOptions(["certa", "b", "c", "d"], random).findIndex((item) => item.index === 0);

    counts[position] += 1;
  }

  // The original order is excluded, so the right answer is slightly less likely to stay first; every place stays well represented.
  assert.ok(counts.every((count) => count > 700 && count < 1300), `positions ${counts.join("/")}`);
  assert.ok(counts[0] < counts[1] + 200, "the original first place is not favoured");
});

test("a retry can avoid the layout that was just shown", () => {
  const options = ["a", "b", "c", "d"];
  const first = shuffledOptions(options, seededRandom(5));

  for (let seed = 1; seed <= 100; seed += 1) {
    const again = shuffledOptions(options, seededRandom(seed), first.map((item) => item.index));

    assert.notDeepEqual(again.map((item) => item.index), first.map((item) => item.index));
  }
});

test("grading by the original index is not affected by how the options are displayed", () => {
  const exercise = { id: "t-1", conceptId: "introducao", type: "multiple-choice", prompt: "p", options: ["certa", "x", "y", "z"], correctIndex: 0, points: 10 };
  const placed = shuffledOptions(exercise.options, seededRandom(9));
  const shownRight = placed.find((item) => item.value === "certa");

  assert.equal(exercises.gradeExercise(exercise, String(shownRight.index)).correct, true);
  assert.equal(exercises.gradeExercise(exercise, String(placed.find((item) => item.value === "x").index)).correct, false);
});
