import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const frontendRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sourceRoot = path.join(frontendRoot, "src");

async function findTsxFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(entries.map(async (entry) => {
    const entryPath = path.join(directory, entry.name);
    if (entry.isDirectory()) return findTsxFiles(entryPath);
    return entry.isFile() && entry.name.endsWith(".tsx") ? [entryPath] : [];
  }));
  return nested.flat();
}

test("shared code block supports accessible copy and line wrapping", async () => {
  const component = await readFile(
    path.join(sourceRoot, "components/code/AccessibleCodeBlock.tsx"),
    "utf8",
  );
  const styles = await readFile(path.join(sourceRoot, "index.css"), "utf8");

  assert.match(component, /await navigator\.clipboard\.writeText\(codeText\)/);
  assert.match(component, /role="status"[\s\S]*Copiado!/);
  assert.match(component, /role="alert"/);
  assert.match(component, /aria-pressed=\{wrap\}/);
  assert.match(component, /data-wrap=\{wrap\}/);
  assert.match(styles, /\.accessible-code-block\s+:focus-visible\s*\{[^}]*outline:/);
  assert.match(styles, /\.accessible-code-block\[data-wrap="true"\]\s+pre/);
  assert.match(styles, /\.accessible-code-block\[data-wrap="true"\]\s+\.openapi-yaml__line code/);
});

test("preformatted content is keyboard-focusable and named", async () => {
  const files = await findTsxFiles(sourceRoot);
  const missingAccessibility = [];

  for (const file of files) {
    const source = await readFile(file, "utf8");
    for (const match of source.matchAll(/<pre\b[^>]*>/g)) {
      if (!/tabIndex=\{0\}/.test(match[0]) || !/aria-label=/.test(match[0])) {
        missingAccessibility.push(`${path.relative(sourceRoot, file)}: ${match[0]}`);
      }
    }
  }

  assert.deepEqual(missingAccessibility, []);
});

test("code examples use the shared copy and wrap controls", async () => {
  const integratedFiles = [
    "components/knowledge/LessonChallengeCard.tsx",
    "components/practice/CodeCompletionField.tsx",
    "components/practice/ExerciseCard.tsx",
    "components/review/ReviewQuestion.tsx",
    "pages/ApiGovernance/ApiGuideTopics.tsx",
    "pages/ApiGovernance/ApiInterpretationGuide.tsx",
    "pages/ApiGovernance/OpenApiAuditLab.tsx",
    "pages/DrillCards/DrillCardsView.tsx",
    "pages/Glossary/GlossaryDetailCard.tsx",
    "pages/IncidentLab/components/IncidentHttpInspector.tsx",
    "pages/IncidentLab/components/IncidentLogViewer.tsx",
    "pages/IncidentLab/components/IncidentPostMortem.tsx",
    "pages/Playbook/PlaybookView.tsx",
  ];

  for (const relativePath of integratedFiles) {
    const source = await readFile(path.join(sourceRoot, relativePath), "utf8");
    assert.match(source, /<AccessibleCodeBlock\b/, `${relativePath} must use shared code controls`);
  }
});
