import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const css = await readFile(new URL("../src/index.css", import.meta.url), "utf8");
const touchStart = css.indexOf("/* Touch controls meet WCAG 2.2");
assert.notEqual(touchStart, -1, "touch target rules are present");
const touchStyles = css.slice(touchStart);
const rules = [...touchStyles.matchAll(/([^{}]+)\{([^{}]*)\}/g)];

function ruleFor(selector) {
  const rule = rules.find(([, selectors]) =>
    selectors.split(",").some((item) => item.trim() === selector),
  );
  assert.ok(rule, `missing CSS rule for ${selector}`);
  return rule[2];
}

function assertTouchTarget(selector) {
  const declarations = ruleFor(selector);
  assert.match(declarations, /min-width:\s*44px/);
  assert.match(declarations, /min-height:\s*44px/);
}

function assertTouchHeight(selector) {
  assert.match(ruleFor(selector), /min-height:\s*44px/);
}

test("mobile and touch actions, including menu, search, theme, and Playbook controls, meet 44px", () => {
  assert.match(touchStyles, /@media \(max-width: 820px\), \(pointer: coarse\)/);
  assertTouchTarget("button");
  assertTouchTarget('[role="button"]');
  assertTouchTarget(".btn");
  assertTouchTarget(".mobile-topbar__menu-btn");
  assertTouchTarget(".mobile-topbar__search");
  assertTouchTarget(".search-trigger");
  assertTouchTarget(".theme-toggle");
  assertTouchTarget(".playbook-chapter__area-link");
  assertTouchTarget(".incident-filter__button");
  assertTouchTarget(".incident-filter__clear");
  assertTouchTarget(".openapi-lab__contract");

  for (const selector of [
    ".plan-length__option",
    ".journey-exec__focus .btn--primary",
    ".metro-filter",
    ".analytics-lesson__action",
    ".glossary-filter",
    ".drill-cards-button",
    ".drill-cards-chip",
    ".java-console__button",
    ".bridge-1on1-btn",
    ".bridge-1on1-form__cancel",
    ".bridge-1on1-form__submit",
  ]) {
    assertTouchTarget(selector);
  }

  for (const selector of [
    ".course-ingestion__inline-input",
    ".course-ingestion__inline-select",
    ".gateway-editor__input",
    ".journey-exec__module-pill",
    ".sidebar__link",
    ".governance-rule__choices label",
    ".gateway-chip-option",
  ]) {
    assertTouchHeight(selector);
  }
});

test("modal close icons and adjacent touch controls have target size and spacing", () => {
  for (const selector of [
    ".course-modal__close",
    ".glossary-modal__close",
    ".bridge-1on1-modal__close",
    ".conflict-drawer__close",
    ".concept-inspection__close",
    ".bridge-toast__close",
    ".btn--icon",
  ]) {
    assertTouchTarget(selector);
  }

  for (const selector of [
    ".mobile-topbar",
    ".playbook-chapter__header-actions",
    ".users-table__buttons",
    ".incident-filter__controls",
    ".openapi-lab__list",
    ".gateway-chip-options",
  ]) {
    assert.match(ruleFor(selector), /gap:\s*8px/);
  }
});
