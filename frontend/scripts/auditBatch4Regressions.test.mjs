import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { createServer } from "vite";

process.env.VITE_STORAGE_MODE = "local";

const root = new URL("..", import.meta.url).pathname;

globalThis.window = {
  localStorage: {
    getItem: () => null,
    setItem() {},
    removeItem() {},
  },
  addEventListener() {},
  removeEventListener() {},
};
globalThis.document = {
  addEventListener() {},
  removeEventListener() {},
  visibilityState: "visible",
};

const vite = await createServer({
  root,
  configFile: false,
  logLevel: "silent",
  appType: "custom",
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true, include: [] },
});

const exerciseService = await vite.ssrLoadModule("/src/services/exerciseService.ts");
const contentService = await vite.ssrLoadModule("/src/services/contentService.ts");
const backupValidation = await vite.ssrLoadModule("/src/persistence/backupValidation.ts");

test.after(() => vite.close());

test("[#31] Assertion JVM flag exercise is case-sensitive: accepts -ea and -enableassertions, rejects -EA", () => {
  const assertionExercises = exerciseService.getExercisesByConceptId("assertion");
  const flagExercise = assertionExercises.find((item) => item.type === "code-reading");
  assert.ok(flagExercise, "assertion code-reading exercise exists");

  assert.equal(exerciseService.gradeExercise(flagExercise, "-ea").correct, true);
  assert.equal(exerciseService.gradeExercise(flagExercise, "  -ea  ").correct, true);
  assert.equal(exerciseService.gradeExercise(flagExercise, "-enableassertions").correct, true);
  assert.equal(exerciseService.gradeExercise(flagExercise, "-EA").correct, false, "-EA is invalid in OpenJDK");
  assert.equal(exerciseService.gradeExercise(flagExercise, "-ENABLEASSERTIONS").correct, false);
  assert.equal(exerciseService.gradeExercise(flagExercise, "-EnableAssertions").correct, false);
  assert.equal(exerciseService.gradeExercise(flagExercise, "ea").correct, false);
});

test("[#32] Pell odd-increment completion (impar += ___;) accepts equivalent valid Java int expressions", () => {
  const pellExercises = exerciseService.getExercisesByConceptId("desafio-raiz-quadra-com-equacao-pell");
  const completionExercise = pellExercises.find((item) => item.type === "code-completion");
  assert.ok(completionExercise, "Pell code-completion exercise exists");
  assert.match(completionExercise.code, /impar\s*\+=\s*___;/);

  for (const validExpr of ["2", " 2 ", "1 + 1", "1+1", "(2)", "((1 + 1))", "4 - 2", "2 * 1"]) {
    assert.equal(
      exerciseService.gradeExercise(completionExercise, validExpr).correct,
      true,
      `expected "${validExpr}" to be accepted as equivalent to 2`,
    );
  }

  for (const invalidExpr of ["1", "3", "2.0", "2;", "impar", "1 +", "2 / 0", ""]) {
    assert.equal(
      exerciseService.gradeExercise(completionExercise, invalidExpr).correct,
      false,
      `expected "${invalidExpr}" to be rejected`,
    );
  }
});

test("[#45] Instalação e Configuração PATH subfolder exercise uses appropriate placeholder instead of 'O que ele imprime?'", async () => {
  const [exerciseCardSrc, reviewQuestionSrc] = await Promise.all([
    readFile(new URL("../src/components/practice/ExerciseCard.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/components/review/ReviewQuestion.tsx", import.meta.url), "utf8"),
  ]);

  assert.match(exerciseCardSrc, /placeholder=\{getCodeReadingPlaceholder\(exercise\)\}/);
  assert.match(reviewQuestionSrc, /placeholder=\{getCodeReadingPlaceholder\(exercise\)\}/);

  const installExercise = exerciseService
    .getExercisesByConceptId("instalacao-e-configuracao")
    .find((item) => item.type === "code-reading");
  assert.ok(installExercise);
  const installPlaceholder = exerciseService.getCodeReadingPlaceholder(installExercise);
  assert.equal(installPlaceholder, "Nome da subpasta");
  assert.notEqual(installPlaceholder, "O que ele imprime?");

  const introPrintExercise = exerciseService
    .getExercisesByConceptId("introducao")
    .find((item) => item.type === "code-reading");
  assert.ok(introPrintExercise);
  assert.equal(exerciseService.getCodeReadingPlaceholder(introPrintExercise), "O que ele imprime?");
});

test("[#46, #33] Lesson #38 updates title/description to 'Raiz Quadrada' keeping stable slug and fixes Pell stop condition", () => {
  const concepts = JSON.parse(readFileSync(new URL("../src/generated/concepts.json", import.meta.url), "utf8"));
  const graph = JSON.parse(readFileSync(new URL("../src/generated/graph.json", import.meta.url), "utf8"));
  const videoMap = JSON.parse(readFileSync(new URL("../src/data/youtubeVideoMap.json", import.meta.url), "utf8"));
  const resources = JSON.parse(readFileSync(new URL("../src/generated/CourseResources.json", import.meta.url), "utf8"));
  const sourceStructure = JSON.parse(readFileSync(new URL("../../data/knowledge-structure.json", import.meta.url), "utf8"));

  const slugId = "desafio-raiz-quadra-com-equacao-pell";
  const concept = concepts.find((item) => item.id === slugId);
  assert.ok(concept, "stable route/progress slug is preserved");
  assert.equal(concept.title, "Desafio Raiz Quadrada com Equação Pell");
  assert.match(concept.description, /raiz quadrada/i);
  assert.doesNotMatch(concept.description, /raiz quadra(?!da)/i);

  const graphNode = graph.nodes.find((node) => node.id === slugId);
  assert.equal(graphNode?.label, "Desafio Raiz Quadrada com Equação Pell");
  assert.equal(videoMap[slugId]?.titulo, "Desafio Raiz Quadrada com Equação Pell");

  const lesson38Resource = resources.find((item) => item.lessonNumber === 38);
  assert.match(lesson38Resource?.videoTitle ?? "", /Desafio Raiz Quadrada com Equação Pell/);

  const sourceConcept = sourceStructure.find((item) => item.id === slugId);
  assert.ok(sourceConcept, "source knowledge-structure.json preserves explicit stable id");
  assert.equal(sourceConcept.concept, "Desafio Raiz Quadrada com Equação Pell");

  // #33: Study guide explains stopping when remainder < next odd without negative results, never "até zerar"
  const guide = contentService.getConceptContent(slugId);
  assert.ok(guide);
  const fullGuideText = [guide.summary, ...guide.topics, ...guide.objectives, ...guide.takeaways].join(" ");
  assert.doesNotMatch(fullGuideText, /at[eé] zerar/i);
  assert.match(fullGuideText, /menor que o próximo ímpar/i);
  assert.match(fullGuideText, /sem resultado negativo/i);
});

test("[#35, #41] PT-BR pluralization uses singular for count 1 in Backup summary and Home modules counter", async () => {
  const [accountMenuSrc, homeSrc] = await Promise.all([
    readFile(new URL("../src/components/navigation/AccountMenu.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/pages/Home/Home.tsx", import.meta.url), "utf8"),
  ]);

  assert.equal(
    backupValidation.formatBackupSummary({
      conceptsCompleted: 1,
      reviewRecords: 1,
      exerciseRecords: 1,
      timelineEntries: 1,
      masteryRecords: 1,
      notes: 1,
    }),
    "1 aula concluída, 1 revisão, 1 exercício, 1 anotação",
  );

  assert.equal(
    backupValidation.formatBackupSummary({
      conceptsCompleted: 0,
      reviewRecords: 0,
      exerciseRecords: 0,
      timelineEntries: 0,
      masteryRecords: 0,
      notes: 0,
    }),
    "0 aulas concluídas, 0 revisões, 0 exercícios, 0 anotações",
  );

  assert.equal(
    backupValidation.formatBackupSummary({
      conceptsCompleted: 2,
      reviewRecords: 3,
      exerciseRecords: 4,
      timelineEntries: 2,
      masteryRecords: 2,
      notes: 5,
    }),
    "2 aulas concluídas, 3 revisões, 4 exercícios, 5 anotações",
  );

  assert.match(accountMenuSrc, /return formatBackupSummary\(summary\);/);
  assert.match(
    homeSrc,
    /\{knowledgeAreas\.length\} \{knowledgeAreas\.length === 1 \? "módulo" : "módulos"\}/,
  );
});
