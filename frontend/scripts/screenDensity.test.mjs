import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const source = (path) => readFile(new URL(`../src/${path}`, import.meta.url), "utf8");

test("the glossary starts with a compact index and preserves search, category, and term in the URL", async () => {
  const glossary = await source("pages/Glossary/GlossaryView.tsx");

  assert.match(glossary, /const GLOSSARY_PAGE_SIZE = 6/);
  assert.match(glossary, /searchParams\.get\("q"\)/);
  assert.match(glossary, /searchParams\.get\("categoria"\)/);
  assert.match(glossary, /searchParams\.get\("termo"\)/);
  assert.match(glossary, /const visibleTerms = terms\.slice\(0, visibleCount\)/);
  assert.match(glossary, /aria-expanded=\{expanded\}/);
  assert.match(glossary, /hidden={!expanded}/);
  assert.match(glossary, /expanded && <>\s*<div className="glossary-card__section">/);
  assert.match(glossary, /glossary-index/);
  assert.match(glossary, /Mostrar mais \{Math\.min\(GLOSSARY_PAGE_SIZE/);
});

test("the OpenAPI audit starts with a searchable, limited contract index and URL state", async () => {
  const audit = await source("pages/ApiGovernance/OpenApiAuditLab.tsx");
  const governance = await source("pages/ApiGovernance/ApiGovernanceView.tsx");

  assert.match(audit, /const CONTRACT_PAGE_SIZE = 4/);
  assert.match(audit, /normalize\("NFD"\)/);
  assert.match(audit, /searchParams\.get\("q"\)/);
  assert.match(audit, /searchParams\.get\("contrato"\)/);
  assert.match(audit, /searchParams\.get\("limite"\)/);
  assert.match(audit, /visibleContracts = matchingContracts\.slice\(0, visibleCount\)/);
  assert.match(audit, /className="openapi-detail"/);
  assert.match(audit, /openYamlFor === contract\.id && \(/);
  assert.match(audit, /<summary>Checklist de Governança \(5 regras\)<\/summary>/);
  assert.match(audit, /Nenhum contrato corresponde à busca/);
  assert.match(governance, /searchParams\.get\("secao"\)/);
});

test("the Playbook has a searchable index, collapsed chapters, and URL-restored selection", async () => {
  const playbook = await source("pages/Playbook/PlaybookView.tsx");

  assert.match(playbook, /const PLAYBOOK_PAGE_SIZE = 4/);
  assert.match(playbook, /searchParams\.get\("q"\)/);
  assert.match(playbook, /searchParams\.get\("modulo"\)/);
  assert.match(playbook, /searchParams\.get\("limite"\)/);
  assert.match(playbook, /visibleChapters = filteredChapters\.slice\(0, visibleCount\)/);
  assert.match(playbook, /<section className="playbook-index"/);
  assert.match(playbook, /const isExpanded = selectedModuleId === chapter\.moduleId/);
  assert.match(playbook, /aria-expanded=\{isExpanded\}/);
  assert.match(playbook, /\{isExpanded && \(/);
  assert.match(playbook, /Nenhum capítulo corresponde à busca/);
  assert.match(playbook, /Mostrar mais capítulos/);
});
