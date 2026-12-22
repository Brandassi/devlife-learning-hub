import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const styles = await readFile(new URL("../src/index.css", import.meta.url), "utf8");
const editor = await readFile(new URL("../src/components/courses/CourseCreateModal.tsx", import.meta.url), "utf8");

test("course editor controls keep 44px touch targets and the dialog scrolls internally", () => {
  assert.match(styles, /\.course-modal \.field__input,\s*\.course-modal \.btn\s*\{[^}]*min-height:\s*44px/s);
  assert.match(styles, /\.course-modal__close\s*\{[^}]*width:\s*44px[^}]*height:\s*44px/s);
  assert.match(styles, /\.course-modal\s*\{[^}]*max-height:[^;]+;[^}]*overflow-y:\s*auto/s);
  assert.match(styles, /\.course-modal-overlay\s*\{[^}]*position:\s*fixed[^}]*inset:\s*0/s);
  assert.match(editor, /<ol className="course-ingestion__mobile-list" aria-label="Aulas importadas da playlist">/);
  assert.match(styles, /@media \(max-width:\s*560px\)[\s\S]*?\.course-ingestion__table-wrap\s*\{\s*display:\s*none/);
  assert.match(styles, /\.course-ingestion__mobile-list\s*\{[^}]*display:\s*grid/s);
});
