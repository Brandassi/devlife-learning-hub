import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createServer } from "vite";

const root = new URL("..", import.meta.url).pathname;
const maps = { local: new Map(), session: new Map() };
const store = (map) => ({
  getItem: (key) => map.get(key) ?? null,
  setItem: (key, value) => map.set(key, String(value)),
  removeItem: (key) => map.delete(key),
  key: (index) => [...map.keys()][index] ?? null,
  get length() {
    return map.size;
  },
});
const noop = () => undefined;
globalThis.window = {
  localStorage: store(maps.local),
  sessionStorage: store(maps.session),
  location: { hostname: "127.0.0.1", origin: "http://127.0.0.1:5173", reload: noop, assign: noop },
  addEventListener: noop,
  removeEventListener: noop,
  dispatchEvent: () => true,
  setTimeout,
  clearTimeout,
  setInterval: () => 0,
};
globalThis.document = {
  addEventListener: noop,
  visibilityState: "visible",
  createElement: () => ({ style: {}, setAttribute: noop, appendChild: noop }),
  createTextNode: () => ({}),
  head: { appendChild: noop },
  body: { appendChild: noop },
  getElementsByTagName: () => [],
};

function createTestServer() {
  return createServer({
    root,
    configFile: false,
    logLevel: "silent",
    appType: "custom",
    server: { middlewareMode: true, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true, include: [] },
  });
}

let vite = await createTestServer();
const exercises = await vite.ssrLoadModule("/src/services/exerciseService.ts");
const challenges = await vite.ssrLoadModule("/src/services/lessonChallengeService.ts");
const practice = await vite.ssrLoadModule("/src/services/practiceService.ts");
test.after(async () => vite?.close());

test("all exercise graders work, including normalized text, completion, and safe code requirements", () => {
  const all = exercises.getAllExercises();
  const byType = new Map(all.map((exercise) => [exercise.type, exercise]));
  const multipleChoice = byType.get("multiple-choice");
  const codeReading = byType.get("code-reading");
  const completion = byType.get("code-completion");

  assert.ok(multipleChoice && codeReading && completion);
  assert.equal(exercises.gradeExercise(multipleChoice, String(multipleChoice.correctIndex)).correct, true);
  assert.equal(exercises.gradeExercise(multipleChoice, "not-an-option").correct, false);
  assert.equal(
    exercises.gradeExercise(codeReading, `  ${codeReading.acceptedAnswers[0].toUpperCase().replace(/\s+/g, "   ")}  `).correct,
    true,
  );
  assert.equal(exercises.gradeExercise(completion, `  ${completion.expectedCompletion}  `).correct, true);

  const extension = {
    ...completion,
    prompt: "Qual é a extensão do arquivo gerado?",
    expectedCompletion: "class",
    acceptedAnswers: ["class"],
  };
  assert.equal(exercises.gradeExercise(extension, ".class").correct, true);

  const codeChallenge = {
    id: "synthetic-code",
    conceptId: "introducao",
    type: "code-challenge",
    prompt: "Escreva um método que use return.",
    language: "java",
    starterCode: "",
    requirements: [{ pattern: "\\breturn\\b", message: "Inclua return." }],
    solution: "return 1;",
    points: 20,
  };
  assert.equal(exercises.gradeExercise(codeChallenge, "// return não conta").correct, false);
  assert.equal(exercises.gradeExercise(codeChallenge, "return 1;").correct, true);
});

test("practice attempts persist, support wrong then correct resubmission, and restore after module reload", async () => {
  const multipleChoice = exercises.getAllExercises().find((exercise) => exercise.type === "multiple-choice");
  const codeReading = exercises.getAllExercises().find((exercise) => exercise.type === "code-reading");
  const completion = exercises.getAllExercises().find((exercise) => exercise.type === "code-completion");

  assert.ok(multipleChoice && codeReading && completion);
  const wrongAnswer = String((multipleChoice.correctIndex + 1) % multipleChoice.options.length);
  assert.equal(practice.submitAnswer(multipleChoice, wrongAnswer).correct, false);
  assert.equal(practice.getExerciseResult(multipleChoice.id)?.attempts, 1);
  assert.equal(practice.submitAnswer(multipleChoice, String(multipleChoice.correctIndex)).correct, true);
  assert.equal(practice.getExerciseResult(multipleChoice.id)?.attempts, 2);

  assert.equal(
    practice.submitAnswer(codeReading, codeReading.acceptedAnswers[0].toUpperCase()).correct,
    true,
  );
  assert.equal(
    practice.submitAnswer(completion, ` ${completion.expectedCompletion} `).correct,
    true,
  );

  const challenge = challenges.getCodeChallengeForConcept("tipos-primitivos");
  const wrongOption = challenge.options.find((option) => !option.isCorrect);
  const wrongReview = challenges.recordCodeChallengeAttempt(challenge, wrongOption.id);
  assert.equal(wrongReview.result.correct, false);
  assert.equal(wrongReview.result.attempts, 1);

  await vite.close();
  vite = await createTestServer();
  const afterWrongReload = await vite.ssrLoadModule("/src/services/lessonChallengeService.ts");
  assert.deepEqual(afterWrongReload.getConceptChallengeResult("tipos-primitivos"), wrongReview.result);

  const correctOption = challenge.options.find((option) => option.isCorrect);
  const correctReview = afterWrongReload.recordCodeChallengeAttempt(challenge, correctOption.id);
  assert.equal(correctReview.result.correct, true);
  assert.equal(correctReview.result.attempts, 2);

  await vite.close();
  vite = await createTestServer();
  const reloadedPractice = await vite.ssrLoadModule("/src/services/practiceService.ts");
  const reloadedChallenges = await vite.ssrLoadModule("/src/services/lessonChallengeService.ts");

  assert.equal(reloadedPractice.getExerciseResult(multipleChoice.id)?.attempts, 2);
  assert.equal(reloadedPractice.getExerciseResult(multipleChoice.id)?.correct, true);
  assert.equal(reloadedPractice.getExerciseResult(codeReading.id)?.correct, true);
  assert.equal(reloadedPractice.getExerciseResult(completion.id)?.correct, true);

  const restoredChallenge = reloadedChallenges.getConceptChallengeResult("tipos-primitivos");
  assert.deepEqual(restoredChallenge, correctReview.result);
  assert.equal(restoredChallenge.attempts, 2);
  assert.equal(restoredChallenge.correct, true);
});

test("practice feedback is animated in place without programmatic page scrolling, and review completion stays separate", () => {
  const exerciseCard = readFileSync(new URL("../src/components/practice/ExerciseCard.tsx", import.meta.url), "utf8");
  const challengeCard = readFileSync(new URL("../src/components/knowledge/LessonChallengeCard.tsx", import.meta.url), "utf8");
  const styles = readFileSync(new URL("../src/index.css", import.meta.url), "utf8");

  assert.match(exerciseCard, /exercise__feedback-frame/);
  assert.match(exerciseCard, /aria-live="polite"/);
  assert.doesNotMatch(exerciseCard, /scrollIntoView|scrollTo\(|\.focus\(/);
  assert.match(styles, /\.exercise__feedback-frame\s*\{[\s\S]*?grid-template-rows:\s*0fr/);
  assert.match(styles, /\.exercise__feedback-frame--open\s*\{[\s\S]*?grid-template-rows:\s*1fr/);
  assert.match(challengeCard, /Acertar este Code Review não conclui a aula/);
  assert.match(challengeCard, /getConceptChallengeResult\(conceptId\)/);
  assert.match(challengeCard, /storedResult[\s\S]*?selectedOptionId/);
  assert.doesNotMatch(challengeCard, /completeLesson|triggerLessonConfetti|notify\.lessonCompleted/);
});
