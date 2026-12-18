import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createServer } from "vite";

const root = new URL("..", import.meta.url).pathname;
const concepts = JSON.parse(readFileSync(new URL("../src/generated/concepts.json", import.meta.url), "utf8"));
const materials = JSON.parse(readFileSync(new URL("../src/generated/conceptResources.json", import.meta.url), "utf8"));
const conceptPage = readFileSync(new URL("../src/pages/Concept/Concept.tsx", import.meta.url), "utf8");
const resourcesComponent = readFileSync(new URL("../src/components/knowledge/ConceptResources.tsx", import.meta.url), "utf8");
const challengeComponent = readFileSync(new URL("../src/components/knowledge/LessonChallengeCard.tsx", import.meta.url), "utf8");

const vite = await createServer({
  root,
  configFile: false,
  logLevel: "silent",
  appType: "custom",
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true, include: [] },
});
const challengeCatalog = await vite.ssrLoadModule("/src/services/lessonChallengesCatalog.ts");
test.after(() => vite.close());

test("all 116 concepts have at least one current HTTPS reference", () => {
  assert.equal(concepts.length, 116);
  assert.equal(Object.keys(materials).length, concepts.length);

  for (const concept of concepts) {
    const references = materials[concept.id]?.references;

    assert.ok(Array.isArray(references) && references.length > 0, `${concept.id} has a reference`);

    for (const reference of references) {
      assert.ok(reference.title.trim(), `${concept.id} reference has a title`);
      assert.equal(new URL(reference.url).protocol, "https:", `${concept.id} reference uses HTTPS`);
      assert.ok(["oracle", "dev-java", "javadoc", "junit"].includes(reference.type));
      assert.equal(reference.language, "en", `${concept.id} reference language is explicit`);
    }

    assert.match(concept.origin, /XTI/i, `${concept.id} retains the XTI source attribution`);
  }
});

test("every linked external resource is labeled with its language in the UI", () => {
  const linkedResources = Object.values(materials)
    .flatMap((material) => material.resources)
    .filter((resource) => resource.url !== null);

  assert.ok(linkedResources.length > 0);
  assert.ok(linkedResources.every((resource) => resource.language === "en"));
  assert.match(resourcesComponent, /language === "en" \? "\(em inglês\)"/);
  assert.match(resourcesComponent, /language === "en" \? ", em inglês"/);
});

test("each code review has beginner-friendly wording, context, and an opt-in hint", () => {
  for (const concept of concepts) {
    const challenge = challengeCatalog.resolveChallengeForConcept(
      concept.id,
      concept.title,
      concept.areaId,
    );

    assert.doesNotMatch(challenge.question, /Tech Lead/i, `${concept.id} does not assume leadership experience`);
  }

  assert.match(challengeComponent, /Contexto: este trecho faz parte de uma mudança proposta/);
  assert.match(challengeComponent, /Ver dica/);
  assert.match(challengeComponent, /aria-expanded=\{showHint\}/);
  assert.match(challengeComponent, /Siga os valores do começo ao fim/);
  assert.ok(
    challengeComponent.indexOf("Ver dica") < challengeComponent.indexOf('className="lesson-challenge__options"'),
    "the hint is offered before the answer options",
  );
});

test("the lesson page explains and renders the learning steps in the same order", () => {
  assert.match(conceptPage, /Siga estas etapas/);
  assert.match(conceptPage, /Assistir ao vídeo/);
  assert.match(conceptPage, /Revisar o guia/);
  assert.match(conceptPage, /Praticar e anotar/);
  assert.match(conceptPage, /<SourceBlock origin=\{concept\.origin\} \/>/);

  const order = [
    "<LearningResourceCard",
    "<StudyGuide",
    "<LessonChallengeCard",
    "<PracticeSection",
    "<StudyWorkspace",
  ].map((marker) => conceptPage.indexOf(marker));

  assert.ok(order.every((index) => index >= 0));
  assert.deepEqual(order, [...order].sort((a, b) => a - b));
});
