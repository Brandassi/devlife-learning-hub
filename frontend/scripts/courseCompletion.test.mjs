import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { createServer } from "vite";

process.env.VITE_STORAGE_MODE = "local";

const storage = new Map([["devlife.owner.v1", "local"]]);
globalThis.window = {
  localStorage: {
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, String(value)),
    removeItem: (key) => storage.delete(key),
  },
  addEventListener() {},
};
globalThis.document = { addEventListener() {}, visibilityState: "visible" };

const root = new URL("..", import.meta.url).pathname;
const vite = await createServer({
  root,
  configFile: false,
  logLevel: "silent",
  appType: "custom",
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true, include: [] },
});
const progress = await vite.ssrLoadModule("/src/services/progressService.ts");
const session = await vite.ssrLoadModule("/src/platform/identity/session.ts");
const generated = await vite.ssrLoadModule("/src/services/generatedData.ts");
const celebration = await vite.ssrLoadModule("/src/services/celebrationService.ts");
session.setSessionProvider({
  current: () => ({ userId: "local" }),
  subscribe: () => () => {},
});

test.after(() => vite.close());

const source = (path) => readFile(new URL(`../src/${path}`, import.meta.url), "utf8");

test("final completion opens the modal once and remains closed after dismissal", () => {
  const lessons = generated.concepts;
  assert.ok(lessons.length > 1, "the Java learning path includes multiple lessons");
  assert.equal(celebration.isCourseCompletedModalOpen(), false);

  for (const lesson of lessons.slice(0, -1)) {
    assert.equal(progress.completeLesson(lesson.id), "lesson-completed");
  }

  assert.equal(celebration.isCourseCompletedModalOpen(), false);
  let modalChanges = 0;
  const unsubscribe = celebration.subscribeCourseCompletedModal(() => {
    modalChanges += 1;
  });
  assert.equal(progress.completeLesson(lessons.at(-1).id), "course-completed");
  assert.equal(celebration.isCourseCompletedModalOpen(), true);
  celebration.openCourseCompletedModal();
  assert.equal(modalChanges, 1, "duplicate open requests do not dispatch a second event");

  celebration.closeCourseCompletedModal();
  assert.equal(celebration.isCourseCompletedModalOpen(), false);
  assert.equal(progress.completeLesson(lessons.at(-1).id), "unchanged");
  assert.equal(celebration.isCourseCompletedModalOpen(), false);
  assert.equal(modalChanges, 2, "closing only notifies once and completion does not reopen it");
  unsubscribe();

  session.setSessionProvider({
    current: () => ({ userId: "student-b" }),
    subscribe: () => () => {},
  });
  for (const lesson of lessons.slice(0, -1)) {
    progress.completeLesson(lesson.id);
  }
  assert.equal(progress.completeLesson(lessons.at(-1).id), "course-completed", "another user's completion is independent");
});

test("completion callers leave course celebration to the modal instead of a competing lesson toast", async () => {
  const resourceCard = await source("components/knowledge/LearningResourceCard.tsx");
  const progressBlock = await source("components/knowledge/StudyProgressBlock.tsx");
  const conceptPage = await source("pages/Concept/Concept.tsx");

  for (const component of [resourceCard, progressBlock, conceptPage]) {
    assert.match(component, /const completion = completeLesson\(/);
    assert.match(component, /completion === "lesson-completed"[\s\S]*?notify\.lessonCompleted/);
    assert.doesNotMatch(component, /notify\.courseCompleted\(/);
  }
});

test("completion dialog is fixed, centered, accessible, scrollable and usable at narrow widths", async () => {
  const modal = await source("components/courses/CourseCompletedModal.tsx");
  const styles = await source("index.css");

  assert.match(modal, /className="course-completed-modal-overlay"/);
  assert.match(modal, /role="dialog"/);
  assert.match(modal, /aria-modal="true"/);
  assert.match(modal, /aria-labelledby="course-completed-modal-title"/);
  assert.match(modal, /useDialogFocus\(dialogRef, handleClose, isOpen\)/);
  assert.match(modal, /createPortal\([\s\S]*document\.body/);
  assert.match(modal, /courseTitle = course\.title/);
  assert.match(modal, /const courseModules = course\.modules \?\? knowledgeAreas/);
  assert.match(modal, /courseModules\.map/);
  assert.match(modal, /courseModules\.length/);
  assert.match(modal, /<h2[^>]*>[\s\S]*?Parabéns! Trilha concluída/);
  assert.match(modal, /to=\{paths\.analytics\}[^>]*onClick=\{handleClose\}/);
  assert.match(modal, /to=\{paths\.courses\}[^>]*onClick=\{handleClose\}/);
  assert.match(modal, /to=\{paths\.home\}[^>]*onClick=\{handleClose\}/);
  assert.match(modal, /to=\{paths\.analytics\}/);
  assert.match(modal, /to=\{paths\.courses\}/);
  assert.match(modal, /to=\{paths\.home\}/);
  assert.match(styles, /\.course-completed-modal-overlay\s*\{[^}]*position:\s*fixed[^}]*inset:\s*0[^}]*display:\s*grid[^}]*place-items:\s*center/);
  assert.match(styles, /padding:\s*max\(16px,\s*env\(safe-area-inset-top,\s*0px\)\)/);
  assert.match(styles, /\.course-completed-modal\s*\{[^}]*max-height:[^;]+;[^}]*overflow-y:\s*auto/);
  assert.match(styles, /\.course-completed-modal \.course-modal__close\s*\{[^}]*min-width:\s*44px[^}]*min-height:\s*44px/);
  assert.match(styles, /\.course-completed-modal__actions[^}]*min-height:\s*44px/s);
  assert.match(styles, /@media \(max-width:\s*480px\)[\s\S]*?\.course-completed-modal__actions/);

  const corporateTheme = await source("theme/bahiaCorporate.css");
  const ratio = (foreground, background) => {
    const luminance = (hex) => {
      const channels = hex.match(/[\da-f]{2}/gi).map((part) => parseInt(part, 16) / 255);
      const [red, green, blue] = channels.map((channel) =>
        channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4,
      );
      return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
    };
    const [light, dark] = [luminance(foreground), luminance(background)].sort((a, b) => b - a);
    return (light + 0.05) / (dark + 0.05);
  };
  assert.match(styles, /\.course-completed-modal__lead\s*\{[^}]*color:\s*var\(--text-secondary\)/s);
  assert.match(styles, /\.course-completed-modal__lead strong\s*\{[^}]*color:\s*var\(--text-primary\)/s);
  assert.match(corporateTheme, /html\[data-theme-preview="bahia-corporate"\] \.course-completed-modal-overlay/);
  assert.match(corporateTheme, /--text-secondary:\s*#475569/i);
  assert.match(corporateTheme, /--bg-surface:\s*#FFFFFF/i);
  assert.ok(ratio("#B4B4BC", "#131316") >= 4.5, "dark-theme summary text meets WCAG AA");
  assert.ok(ratio("#475569", "#FFFFFF") >= 4.5, "Bahia Corporate summary text meets WCAG AA");
});

test("global and bridge toasts stay within the viewport and wrap long messages", async () => {
  const styles = await source("index.css");
  const toastHost = await source("components/ui/Toaster.tsx");
  const bridgeHost = await source("components/mentorship/BridgeToastHost.tsx");
  const notifications = await source("platform/notifications/notify.ts");

  assert.match(toastHost, /classNames:\s*\{\s*toast:\s*"devlife-toast"/);
  assert.match(toastHost, /style=\{\{\s*zIndex:\s*1300\s*\}\}/);
  assert.match(toastHost, /mobileOffset=\{\{\s*left:\s*12,\s*right:\s*12,\s*bottom:\s*12\s*\}\}/);
  assert.doesNotMatch(notifications, /courseCompleted\(/);
  assert.match(styles, /\.devlife-toast\[data-sonner-toast\][^{]*\{[^}]*max-width:\s*calc\(100vw\s*-\s*24px\)/s);
  assert.match(styles, /\.devlife-toast\[data-sonner-toast\][^{]*\{[^}]*overflow-wrap:\s*anywhere/s);
  assert.match(styles, /\.devlife-toast \[data-title\][^{]*\{[^}]*overflow-wrap:\s*anywhere/s);
  assert.match(styles, /\.devlife-toast \[data-description\][^{]*\{[^}]*overflow-wrap:\s*anywhere/s);
  assert.match(styles, /\.bridge-toast-region\s*\{[^}]*z-index:\s*1300/);
  assert.match(styles, /\.bridge-toast\s*\{[^}]*max-width:\s*min\(520px,\s*calc\(100vw\s*-\s*24px\)\)[^}]*overflow-wrap:\s*anywhere/s);
  assert.match(bridgeHost, /className="bridge-toast__text"/);
});
