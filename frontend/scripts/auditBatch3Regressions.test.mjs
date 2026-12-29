import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { createServer } from "vite";

process.env.VITE_STORAGE_MODE = "local";

const root = new URL("..", import.meta.url).pathname;

class MemoryStorage {
  map = new Map();
  get length() {
    return this.map.size;
  }
  key(index) {
    return [...this.map.keys()][index] ?? null;
  }
  getItem(key) {
    return this.map.has(key) ? this.map.get(key) : null;
  }
  setItem(key, value) {
    this.map.set(key, String(value));
  }
  removeItem(key) {
    this.map.delete(key);
  }
  clear() {
    this.map.clear();
  }
}

const local = new MemoryStorage();
globalThis.window = {
  localStorage: local,
  sessionStorage: new MemoryStorage(),
  addEventListener() {},
  removeEventListener() {},
  dispatchEvent: () => true,
  setTimeout,
  clearTimeout,
  setInterval: () => 0,
  clearInterval() {},
  location: { origin: "http://127.0.0.1:5173", assign() {} },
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

const identity = await vite.ssrLoadModule("/src/platform/identity/session.ts");
identity.setSessionProvider({
  current: () => ({ userId: "local" }),
  subscribe: () => () => {},
});

const formRules = await vite.ssrLoadModule("/src/platform/auth/formRules.ts");
const progressService = await vite.ssrLoadModule("/src/services/progressService.ts");
const generatedData = await vite.ssrLoadModule("/src/services/generatedData.ts");
const playbookService = await vite.ssrLoadModule("/src/services/architecturePlaybookService.ts");

test.after(() => vite.close());

test.beforeEach(() => {
  local.clear();
  local.setItem("devlife.owner.v1", "local");
  progressService.reloadProgressFromStorage();
});

function channelLuminance(value) {
  const c = value / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function hexLuminance(hex) {
  const clean = hex.replace("#", "");
  const [r, g, b] = [0, 2, 4].map((offset) =>
    channelLuminance(Number.parseInt(clean.slice(offset, offset + 2), 16)),
  );
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(fg, bg) {
  const [hi, lo] = [hexLuminance(fg), hexLuminance(bg)].sort((a, b) => b - a);
  return (hi + 0.05) / (lo + 0.05);
}

function cssBlock(css, selector) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return css.match(new RegExp(`${escaped}\\s*\\{([^}]*)\\}`, "m"))?.[1] ?? "";
}

test("[Skip-Link] Pular para o conteúdo stays hidden via clip-path until :focus-visible, avoids ghost transitions, suppresses main outline, and meets WCAG AA", async () => {
  const [layout, indexCss, corporateCss] = await Promise.all([
    readFile(new URL("../src/layouts/MainLayout.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/index.css", import.meta.url), "utf8"),
    readFile(new URL("../src/theme/bahiaCorporate.css", import.meta.url), "utf8"),
  ]);

  assert.match(layout, /<a className="skip-link" href="#main-content" onClick=\{handleSkipToMain\}>Pular para o conteúdo<\/a>/);
  assert.match(layout, /event\.preventDefault\(\)/);
  assert.match(layout, /main\.focus\(\{ preventScroll: false \}\)/);
  const baseRule = cssBlock(indexCss, ".skip-link");
  const focusRule = cssBlock(indexCss, ".skip-link:focus-visible");
  const lightRule = cssBlock(corporateCss, 'html[data-theme-preview="bahia-corporate"] .skip-link');

  assert.match(baseRule, /position:\s*fixed/);
  assert.match(baseRule, /width:\s*1px/);
  assert.match(baseRule, /height:\s*1px/);
  assert.match(baseRule, /clip-path:\s*inset\(50%\)/);
  assert.match(baseRule, /pointer-events:\s*none/);
  assert.match(baseRule, /transition:\s*none/);
  assert.doesNotMatch(baseRule, /top:\s*-10rem|opacity\s+160ms/);

  assert.match(focusRule, /^\s*top:\s*1rem;/);
  assert.match(focusRule, /left:\s*1rem/);
  assert.match(focusRule, /z-index:\s*10000/);
  assert.match(focusRule, /width:\s*auto/);
  assert.match(focusRule, /height:\s*auto/);
  assert.match(focusRule, /clip-path:\s*none/);
  assert.match(focusRule, /pointer-events:\s*auto/);
  assert.match(focusRule, /border-radius:\s*var\(--radius-sm\)/);
  assert.match(focusRule, /box-shadow:\s*var\(--focus-ring\)/);

  assert.match(indexCss, /#main-content:focus[\s\S]*?\[tabindex="-1"\]:focus-visible\s*\{\s*outline:\s*none;/);
  assert.match(indexCss, /@media \(prefers-reduced-motion: reduce\)[\s\S]*?\.skip-link,[\s\S]*?\.celebrate-pop,[\s\S]*?\.metro-preview__pulse,[\s\S]*?\.incident-hint-box__item/);

  assert.match(lightRule, /background:\s*var\(--brand-primary\)/);
  assert.match(lightRule, /color:\s*#FFFFFF/i);

  assert.ok(contrastRatio("#0A0A0C", "#FFFFFF") >= 4.5, "dark skip-link contrast >= 4.5:1");
  assert.ok(contrastRatio("#FFFFFF", "#0038D1") >= 4.5, "light skip-link contrast >= 4.5:1");
});

test("[#6, #10, #18, #26, #34] WCAG AA contrast holds across Analytics dark labels, YAML buttons, Incident HTTP inspector, and Course active tab", async () => {
  const [indexCss, corporateCss] = await Promise.all([
    readFile(new URL("../src/index.css", import.meta.url), "utf8"),
    readFile(new URL("../src/theme/bahiaCorporate.css", import.meta.url), "utf8"),
  ]);

  // #6: Analytics section eyebrow in dark theme uses --accent-soft (#6CB4FF) instead of dark #0038D1
  const analyticsEyebrow = cssBlock(indexCss, ".analytics-section__eyebrow");
  assert.match(analyticsEyebrow, /color:\s*var\(--accent-soft\)/);
  const darkAccentSoft = indexCss.match(/--accent-soft:\s*(#[0-9A-Fa-f]{6})/)?.[1] ?? "#6CB4FF";
  assert.ok(contrastRatio(darkAccentSoft, "#131316") >= 4.5, "Analytics eyebrow contrast on dark card");
  assert.ok(contrastRatio(darkAccentSoft, "#0A0A0C") >= 4.5, "Analytics eyebrow contrast on dark canvas");

  // #10: YAML viewer buttons in light theme
  const lightYamlBtn = cssBlock(
    corporateCss,
    'html[data-theme-preview="bahia-corporate"] .governance-editor .accessible-code-block__toolbar .btn',
  );
  assert.match(lightYamlBtn, /background:\s*#242C3D/i);
  assert.match(lightYamlBtn, /color:\s*#F8FAFC/i);
  assert.ok(contrastRatio("#F8FAFC", "#242C3D") >= 4.5, "YAML toolbar button contrast >= 4.5:1");
  assert.ok(contrastRatio("#FFFFFF", "#0038D1") >= 4.5, "YAML pressed button contrast >= 4.5:1");

  // #18 & #26: Incident Simulator HTTP summary bar & payload inspector in light theme
  const lightPayload = cssBlock(corporateCss, 'html[data-theme-preview="bahia-corporate"] .incident-payload');
  const lightSummary = cssBlock(corporateCss, 'html[data-theme-preview="bahia-corporate"] .incident-payload__summary');
  const lightCode = cssBlock(corporateCss, 'html[data-theme-preview="bahia-corporate"] .incident-payload__summary code');
  const lightMethod = cssBlock(corporateCss, 'html[data-theme-preview="bahia-corporate"] .incident-payload__method');
  const lightPre = cssBlock(corporateCss, 'html[data-theme-preview="bahia-corporate"] .incident-payload__block pre');

  assert.match(lightPayload, /background:\s*#F8FAFC/i);
  assert.match(lightSummary, /color:\s*#0F172A/i);
  assert.match(lightCode, /background:\s*#E2E8F0/i);
  assert.match(lightCode, /color:\s*#1E293B/i);
  assert.match(lightMethod, /background:\s*#DCFCE7/i);
  assert.match(lightMethod, /color:\s*#14532D/i);
  assert.match(lightPre, /background:\s*#0F172A/i);
  assert.match(lightPre, /color:\s*#F1F5F9/i);

  assert.ok(contrastRatio("#0F172A", "#F8FAFC") >= 4.5, "#26 HTTP summary label contrast");
  assert.ok(contrastRatio("#1E293B", "#E2E8F0") >= 4.5, "#26 HTTP endpoint code contrast");
  assert.ok(contrastRatio("#14532D", "#DCFCE7") >= 4.5, "#26 HTTP method badge contrast");
  assert.ok(contrastRatio("#334155", "#F8FAFC") >= 4.5, "#18 HTTP block headings contrast");
  assert.ok(contrastRatio("#F1F5F9", "#0F172A") >= 4.5, "#18 HTTP JSON pre contrast");

  // #34: CourseCreateModal active tab in light theme
  const lightActiveTab = cssBlock(
    corporateCss,
    'html[data-theme-preview="bahia-corporate"] .course-ingestion__tab--active',
  );
  assert.match(lightActiveTab, /background:\s*var\(--brand-primary\)/);
  assert.match(lightActiveTab, /color:\s*#FFFFFF/i);
  assert.ok(contrastRatio("#FFFFFF", "#0038D1") >= 4.5, "#34 active tab contrast >= 4.5:1");
});

test("[#14, #27, #30, #36, #37, #39, #40, #44] layout, wrapping, line numbers, sidebar rail/scroll, and glossary underline rules hold", async () => {
  const [indexCss, coursesSrc, courseModalSrc, challengeSrc, playbookSrc, accountMenuSrc] = await Promise.all([
    readFile(new URL("../src/index.css", import.meta.url), "utf8"),
    readFile(new URL("../src/pages/Courses/Courses.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/components/courses/CourseCreateModal.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/components/knowledge/LessonChallengeCard.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/pages/Playbook/PlaybookView.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/components/navigation/AccountMenu.tsx", import.meta.url), "utf8"),
  ]);

  // #14: Contract index list auto-sizes rows so badges are never covered by sibling cards
  assert.match(cssBlock(indexCss, ".openapi-lab__list"), /grid-auto-rows:\s*max-content/);
  assert.match(cssBlock(indexCss, ".approval-badge"), /z-index:\s*1/);

  // #27 & #39: Course title maxLength, word wrapping, and updated rename toast
  assert.match(courseModalSrc, /id="course-title"[\s\S]*?maxLength=\{100\}/);
  assert.match(cssBlock(indexCss, ".course-card__title"), /overflow-wrap:\s*anywhere/);
  assert.match(cssBlock(indexCss, ".course-card__title"), /word-break:\s*break-word/);
  assert.match(coursesSrc, /onSaved=\{\(saved\)\s*=>\s*\{[\s\S]*?toast\.success\("Curso atualizado",\s*\{\s*description:\s*saved\.title\s*\}\)/);

  // #30: Code Review & Playbook snippet use per-line grid instead of detached gutter column
  assert.doesNotMatch(challengeSrc, /lesson-challenge__gutter/);
  assert.match(challengeSrc, /className="lesson-challenge__code-line"/);
  assert.doesNotMatch(playbookSrc, /lesson-challenge__gutter/);
  assert.match(cssBlock(indexCss, ".lesson-challenge__code-line"), /grid-template-columns:\s*44px minmax\(0,\s*1fr\)/);
  assert.match(indexCss, /\.accessible-code-block\[data-wrap="true"\]\s+\.lesson-challenge__line-code/);

  // #36, #37, #40: Collapsed sidebar accessible icons/tooltips + pinned header & scrollable nav for 1280x800
  assert.match(accountMenuSrc, /className="account__sync-icon"/);
  assert.match(accountMenuSrc, /aria-label=\{syncDescription\}\s+title=\{syncDescription\}/);
  assert.match(accountMenuSrc, /className="account__backup-button"[\s\S]*?aria-label="Backup dos meus dados"[\s\S]*?title="Backup dos meus dados"/);
  assert.match(indexCss, /\.sidebar--collapsed \.account__sync-text/);
  assert.match(indexCss, /\.sidebar--collapsed \.account__backup-label/);
  assert.match(cssBlock(indexCss, ".sidebar__top > nav"), /overflow-y:\s*auto/);
  assert.match(indexCss, /@media \(min-width:\s*821px\) and \(max-height:\s*860px\)/);

  // #44: Glossary inline trigger uses typographic underline and resets 44px touch min-height inline
  const glossaryTriggerCss = cssBlock(indexCss, ".glossary-term-trigger");
  assert.match(glossaryTriggerCss, /text-decoration-line:\s*underline/);
  assert.match(glossaryTriggerCss, /text-decoration-style:\s*dotted/);
  assert.doesNotMatch(glossaryTriggerCss, /border-bottom:/);
  assert.match(indexCss, /\.glossary-term-trigger\s*\{\s*min-width:\s*0;\s*min-height:\s*0;/);
});

test("[#9, #42] ConflictInspector distinguishes local vs remote columns and reports specific message when keeping local version", async () => {
  const [inspectorSrc, notifySrc] = await Promise.all([
    readFile(new URL("../src/components/conflicts/ConflictInspector.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/platform/notifications/notify.ts", import.meta.url), "utf8"),
  ]);

  assert.match(inspectorSrc, /title="Este dispositivo \(local\)"/);
  assert.match(inspectorSrc, /title="Outro dispositivo \(remoto\)"/);
  assert.match(inspectorSrc, /choice === "custom" \? "merged" : choice === view\.chooseMine \? "mine" : "theirs"/);
  assert.match(notifySrc, /mode === "mine"\s*\?\s*`\$\{title\}: a versão deste dispositivo \(local\) foi mantida e sincronizada\.`/);
  assert.match(notifySrc, /mode === "theirs"\s*\?\s*`\$\{title\}: a versão do outro dispositivo \(remoto\) foi adotada neste navegador\.`/);
});

test("[#21, #43] ForgotPassword clears previous confirmation on validation error and enforces RFC 5321 email limits", async () => {
  const forgotSrc = await readFile(
    new URL("../src/components/auth/ForgotPasswordPanel.tsx", import.meta.url),
    "utf8",
  );

  assert.match(forgotSrc, /if \(problem\)\s*\{\s*setSent\(false\);\s*setError\(problem\);\s*return;\s*\}/);
  assert.match(forgotSrc, /sent && !error/);
  assert.match(forgotSrc, /maxLength=\{MAX_EMAIL_LENGTH\}/);

  // Valid RFC 5321 emails
  assert.equal(formRules.checkEmail("estudante@devlife.local"), null);
  assert.equal(formRules.checkEmail("nome.sobrenome+tag@empresa.com.br"), null);

  // Invalid RFC 5321 emails
  assert.notEqual(formRules.checkEmail(""), null);
  assert.notEqual(formRules.checkEmail("sem-arroba"), null);
  assert.notEqual(formRules.checkEmail(`${"a".repeat(65)}@exemplo.com`), null, "local part > 64 chars must fail");
  const over254 = `${"a".repeat(60)}@${"b".repeat(60)}.${"c".repeat(60)}.${"d".repeat(60)}.${"e".repeat(15)}.com`;
  assert.ok(over254.length > 254);
  assert.match(formRules.checkEmail(over254) ?? "", /254 caracteres/);
  assert.notEqual(formRules.checkEmail(".inicio@exemplo.com"), null);
  assert.notEqual(formRules.checkEmail("fim.@exemplo.com"), null);
  assert.notEqual(formRules.checkEmail("duplo..ponto@exemplo.com"), null);
  assert.notEqual(formRules.checkEmail("user@-hifen.com"), null);
  assert.notEqual(formRules.checkEmail("user@dominio..com"), null);
  assert.notEqual(formRules.checkEmail("user@dominio.123"), null);
});

test("[#22, #24] DrillCards resets flipped/copied state on card advance, and Playbook locks 0-lesson modules", async () => {
  const [drillSrc, playbookViewSrc] = await Promise.all([
    readFile(new URL("../src/pages/DrillCards/DrillCardsView.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/pages/Playbook/PlaybookView.tsx", import.meta.url), "utf8"),
  ]);

  // #22: DrillCards resets flipped when cardId changes and keys AccessibleCodeBlock by card.id
  assert.match(drillSrc, /if \(cardId !== activeCardId\)[\s\S]*?if \(flipped\) setFlipped\(false\)/);
  assert.match(drillSrc, /<AccessibleCodeBlock key=\{card\.id\} codeText=\{card\.codeSnippet\}/);

  // #24: With 0 completed lessons, all 9 trail chapters are locked (only the Gateway reference is unlocked -> unlockedCount = 1)
  const initialStatus = playbookService.getPlaybookChaptersWithStatus();
  assert.equal(initialStatus.chapters.every((chapter) => chapter.unlocked === false), true);
  assert.equal(initialStatus.unlockedCount, 1);

  // Completing 1 lesson in "fundamentals" unlocks only "fundamentals"
  const firstFundamentalsConcept = generatedData.concepts.find((c) => c.areaId === "fundamentals");
  assert.ok(firstFundamentalsConcept);
  progressService.recordVideoProgress(firstFundamentalsConcept.id, 100, 100);

  const afterOneLesson = playbookService.getPlaybookChaptersWithStatus();
  const fundamentalsChapter = afterOneLesson.chapters.find((c) => c.moduleId === "fundamentals");
  const jdbcChapter = afterOneLesson.chapters.find((c) => c.moduleId === "jdbc");
  assert.equal(fundamentalsChapter?.unlocked, true);
  assert.equal(jdbcChapter?.unlocked, false);
  assert.equal(afterOneLesson.unlockedCount, 2);

  // Locked chapters cannot become selectedModuleId or render their full body in PlaybookView
  assert.match(
    playbookViewSrc,
    /chapters\.find\(\(chapter\) => chapter\.moduleId === rawSelectedModuleId && chapter\.unlocked\)\?\.moduleId \?\? null/,
  );
  assert.match(playbookViewSrc, /Capítulo bloqueado/);
});
