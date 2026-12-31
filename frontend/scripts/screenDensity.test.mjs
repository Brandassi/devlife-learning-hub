import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const source = (path) => readFile(new URL(`../src/${path}`, import.meta.url), "utf8");

test("the glossary renders all matching cards and preserves search, category, and term in the URL", async () => {
  const glossary = await source("pages/Glossary/GlossaryView.tsx");
  const detail = await source("pages/Glossary/GlossaryDetailCard.tsx");
  const styles = await source("index.css");

  assert.match(glossary, /searchParams\.get\("q"\)/);
  assert.match(glossary, /searchParams\.get\("categoria"\)/);
  assert.match(glossary, /searchParams\.get\("termo"\)/);
  assert.match(glossary, /terms\.map\(\(item, index\)/);
  assert.match(glossary, /aria-haspopup="dialog"/);
  assert.match(glossary, /aria-controls="glossary-detail-card"/);
  assert.match(glossary, /searchInputRef\.current\?\.focus\(\)/);
  assert.match(glossary, /className="glossary-controls glossary-controls-container"/);
  assert.match(glossary, /function clearSearch\(\)/);
  assert.match(glossary, /className="glossary-search__clear"/);
  assert.match(glossary, /htmlFor="glossary-search-input"/);
  assert.doesNotMatch(glossary, /GLOSSARY_PAGE_SIZE|visibleTerms|glossary-show-more|glossary-card__toggle|aria-expanded=\{expanded\}/);
  assert.match(detail, /role="dialog"/);
  assert.match(detail, /aria-modal="true"/);
  assert.match(detail, /ArrowLeft/);
  assert.match(detail, /ArrowRight/);
  assert.match(detail, /Copiar resumo/);
  assert.match(detail, /onTagSelect\(tag\)/);
  assert.match(styles, /\.glossary-controls \{\s+position: sticky;/);
  assert.match(styles, /\.glossary-toolbar \{\s+display: grid;[\s\S]*?grid-template-columns: minmax\(0, 600px\) auto;/);
  assert.match(styles, /\.glossary-controls__filters-row \{\s+display: flex;/);
  assert.match(styles, /flex-wrap: nowrap;[\s\S]*?overflow-x: auto;[\s\S]*?scrollbar-width: none;/);
  assert.match(styles, /\.glossary-card \{[\s\S]*?height: 152px;/);
  assert.match(styles, /\.glossary-drawer__backdrop \{[\s\S]*?backdrop-filter: blur\(4px\);/);
  assert.match(styles, /\.glossary-detail \{[\s\S]*?width: min\(480px[\s\S]*?transition: transform 0\.3s ease-out;/);
  assert.match(styles, /@media \(prefers-reduced-motion: reduce\) \{[\s\S]*?\.glossary-card,/);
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

test("the Playbook has a searchable pill index, collapsed chapters, and URL-restored selection", async () => {
  const playbook = await source("pages/Playbook/PlaybookView.tsx");
  const styles = await source("index.css");

  assert.match(playbook, /searchParams\.get\("q"\)/);
  assert.match(playbook, /searchParams\.get\("modulo"\)/);
  assert.match(playbook, /<section className="playbook-index"/);
  assert.match(playbook, /playbook-index__pill/);
  assert.match(playbook, /filteredChapters\.map\(\(chapter\)/);
  assert.match(playbook, /const isExpanded = selectedModuleId === chapter\.moduleId/);
  assert.match(playbook, /aria-expanded=\{isExpanded\}/);
  assert.match(playbook, /\{isExpanded && \(/);
  assert.match(playbook, /⚠️ Evitar/);
  assert.match(playbook, /🛡️ Recomendado/);
  assert.match(playbook, /Nenhum capítulo corresponde à busca/);
  assert.doesNotMatch(playbook, /PLAYBOOK_PAGE_SIZE|Mostrar mais capítulos/);
  assert.match(styles, /\.playbook-index__pill \{[\s\S]*?background: rgba\(255, 255, 255, 0\.04\);/);
  assert.match(styles, /\.playbook-diff-pane--bad \{[\s\S]*?background: rgba\(239, 68, 68, 0\.05\);/);
  assert.match(styles, /\.playbook-diff-pane--good \{[\s\S]*?background: rgba\(16, 185, 129, 0\.05\);/);
});
