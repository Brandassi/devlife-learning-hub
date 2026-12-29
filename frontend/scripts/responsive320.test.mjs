import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("..", import.meta.url);
const css = await readFile(new URL("src/index.css", root), "utf8");
const playbook = await readFile(new URL("src/pages/Playbook/PlaybookView.tsx", root), "utf8");
const incidents = (
  await Promise.all([
    readFile(new URL("src/pages/IncidentLab/IncidentLabView.tsx", root), "utf8"),
    readFile(new URL("src/pages/IncidentLab/components/IncidentLogViewer.tsx", root), "utf8"),
    readFile(new URL("src/pages/IncidentLab/components/IncidentPostMortem.tsx", root), "utf8"),
  ])
).join("\n");
const users = await readFile(new URL("src/components/platform/UsersTable.tsx", root), "utf8");
const roles = await readFile(new URL("src/pages/Roles/Roles.tsx", root), "utf8");
const sessionStep = await readFile(new URL("src/components/session/CurrentStepCard.tsx", root), "utf8");

test("320px layouts constrain Playbook, incident, role cards, and scrollable tables", () => {
  assert.match(css, /\.playbook-diff-grid\s*\{[^}]*minmax\(min\(100%,\s*280px\),\s*1fr\)/s);
  assert.match(css, /\.playbook-hero__counter\s*\{[^}]*min-width:\s*0/s);
  assert.match(css, /\.incident-tickets-grid\s*\{[^}]*minmax\(min\(100%,\s*290px\),\s*1fr\)/s);
  assert.match(css, /\.roles-cards\s*\{[^}]*minmax\(min\(100%,\s*260px\),\s*1fr\)/s);
  assert.match(css, /\.users-scroll\s*\{[^}]*max-width:\s*100%[^}]*overflow-x:\s*auto/s);
  assert.match(users, /className="users-scroll"[^>]*role="region"[^>]*tabIndex=\{0\}/);
  assert.match(roles, /className="users-scroll"[^>]*role="region"[^>]*tabIndex=\{0\}/);
});

test("long code blocks remain keyboard-scrollable and incident log lines can wrap or scroll", () => {
  assert.match(css, /\.playbook-diff-pane__code\s*\{[^}]*max-width:\s*100%[^}]*overflow-x:\s*auto/s);
  assert.match(playbook, /className="playbook-diff-pane__code" tabIndex=\{0\}/);
  assert.match(playbook, /className="lesson-challenge__code-body"[^>]*tabIndex=\{0\}/);
  assert.match(incidents, /className="incident-log-lines"[^>]*tabIndex=\{0\}/);
  assert.match(incidents, /className="playbook-diff-pane__code incident-hotfix-box__code" tabIndex=\{0\}/);
});

test("the guided-session skip action stays present and expands to a full-width mobile control", () => {
  assert.match(sessionStep, /<Button variant="neutral" subtle onClick=\{onSkip\}>\s*Pular etapa\s*<\/Button>/);
  assert.match(css, /\.session-step__actions \.btn,\s*\.session-finish \.btn\s*\{\s*flex:\s*1 1 100%/);
});
