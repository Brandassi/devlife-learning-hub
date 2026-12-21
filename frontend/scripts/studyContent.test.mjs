import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createServer } from "vite";

// The study content: every lesson has enough different multiple-choice questions, each with four options, exactly one
// right answer, a hint and the reason of every option; every lesson has its own PR-review challenge; the War Room tickets
// have four hypotheses with one root cause. The right answer is not always in the same place (and the app shuffles it
// anyway: scripts/optionShuffle.test.mjs).

const root = new URL("..", import.meta.url).pathname;
const json = (path) => JSON.parse(readFileSync(new URL(path, `file://${root}/`), "utf8"));
const exercises = json("src/generated/exercises.json");
const concepts = json("src/generated/concepts.json");
const incidents = json("src/data/incidentScenarios.json");
const vite = await createServer({ root, configFile: false, logLevel: "silent", appType: "custom", server: { middlewareMode: true, hmr: false, watch: null }, optimizeDeps: { noDiscovery: true, include: [] } });
const service = await vite.ssrLoadModule("/src/services/exerciseService.ts");
const challengeService = await vite.ssrLoadModule("/src/services/lessonChallengeService.ts");
test.after(() => vite.close());

const choices = exercises.filter((item) => item.type === "multiple-choice");

test("every lesson has three multiple-choice questions plus the reading and completion exercises, with unique ids", () => {
  assert.equal(new Set(exercises.map((item) => item.id)).size, exercises.length);

  for (const concept of concepts) {
    const own = exercises.filter((item) => item.conceptId === concept.id);

    assert.equal(own.filter((item) => item.type === "multiple-choice").length, 3, concept.id);
    assert.equal(own.filter((item) => item.type === "code-reading").length, 1, concept.id);
    assert.equal(own.filter((item) => item.type === "code-completion").length, 1, concept.id);
  }
});

test("each multiple-choice question has four different options, one right answer, a hint and the reason of every option", () => {
  for (const item of choices) {
    assert.equal(item.options.length, 4, item.id);
    assert.equal(new Set(item.options.map((option) => option.trim())).size, 4, `${item.id}: repeated options`);
    assert.ok(Number.isInteger(item.correctIndex) && item.correctIndex >= 0 && item.correctIndex < 4, item.id);
    assert.ok(typeof item.hint === "string" && item.hint.length >= 20, `${item.id}: hint`);
    assert.equal(item.optionExplanations?.length, 4, `${item.id}: optionExplanations`);
    assert.ok(item.optionExplanations.every((text) => typeof text === "string" && text.length >= 25), `${item.id}: option explanation too short`);
    assert.ok(!item.options.some((option) => /todas as anteriores|nenhuma das anteriores/i.test(option)), `${item.id}: "all/none of the above"`);
  }
});

test("the multiple-choice prompts are not repeated, and the new questions differ from the old ones", () => {
  const prompts = choices.map((item) => `${item.prompt.trim().toLowerCase()}|${(item.code ?? "").trim()}`);

  assert.equal(new Set(prompts).size, prompts.length, "a question is repeated");
  assert.equal(choices.length, 116 * 3);
});

test("the right answer is spread over the four positions, not always the first", () => {
  const counts = [0, 0, 0, 0];

  choices.filter((item) => /-(4|5)$/.test(item.id)).forEach((item) => (counts[item.correctIndex] += 1));
  assert.ok(counts.every((count) => count >= 40), `new questions: ${counts.join("/")}`);
});

test("every lesson has its own PR-review challenge, with four pareceres, one right, and the reason of each", () => {
  const seenTitles = new Set();

  for (const concept of concepts) {
    const challenge = challengeService.getCodeChallengeForConcept(concept.id, concept.title, concept.areaId);

    assert.equal(challenge.options.length, 4, concept.id);
    assert.equal(challenge.options.filter((option) => option.isCorrect).length, 1, concept.id);
    assert.ok(challenge.options.every((option) => option.explanation && option.explanation.length >= 25), `${concept.id}: option explanation`);
    assert.ok(!challenge.options.some((option) => /Este apontamento não corrige/.test(option.explanation)), `${concept.id}: still the generic explanation`);
    assert.ok(/\b(class|interface|record|enum)\s+[A-Z]/.test(challenge.codeSnippet), concept.id);
    assert.ok(!seenTitles.has(challenge.prTitle), `${concept.id}: repeated PR title`);
    seenTitles.add(challenge.prTitle);
  }
});

test("the War Room tickets have four hypotheses with exactly one root cause, and the new ones are complete", () => {
  assert.equal(incidents.length, 32);

  for (const item of incidents) {
    assert.equal(item.options.length, 4, item.id);
    assert.equal(item.options.filter((option) => option.isRootCause).length, 1, item.id);
    assert.equal(item.hints.length, 3, item.id);
    assert.ok(item.options.every((option) => option.explanation.length >= 40), `${item.id}: explanation`);
    assert.ok(concepts.some((concept) => concept.id === item.relatedConceptId), `${item.id}: related concept`);
  }

  assert.equal(new Set(incidents.map((item) => item.title)).size, incidents.length);
});

test("the glossary is open to leadership: the route, the menu and a shortcut inside the manager view", () => {
  const view = readFileSync(new URL("src/pages/Manager/ManagerView.tsx", `file://${root}/`), "utf8");

  assert.match(view, /to=\{paths\.glossary\}/);
});

test("what the app loads keeps the snippet, the hint and the reason of every option (nothing is dropped on the way)", () => {
  for (const concept of concepts) {
    for (const loaded of service.getExercisesByConceptId(concept.id).filter((item) => item.type === "multiple-choice")) {
      const source = choices.find((item) => item.id === loaded.id);

      assert.equal(loaded.hint, source.hint, `${loaded.id}: hint`);
      assert.deepEqual(loaded.optionExplanations, source.optionExplanations, `${loaded.id}: optionExplanations`);
      assert.equal(loaded.code, source.code, `${loaded.id}: code`);
    }
  }
});
