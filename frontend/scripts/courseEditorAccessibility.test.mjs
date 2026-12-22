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

test("playlist imports populate a new or empty course structure before save", () => {
  const importHandler = editor.split("async function handleImportPlaylist()")[1]?.split("function handlePlaylistLessonTitle")[0];
  const submitHandler = editor.split("function handleSubmit(event: FormEvent)")[1]?.split("const detectedPlaylistId")[0];
  const applyHandler = editor.split("function applyPlaylistItems(")[1]?.split("function applyPlaylistPreview")[0];

  assert.ok(importHandler, "playlist import handler exists");
  assert.ok(submitHandler, "course submit handler exists");
  assert.ok(applyHandler, "playlist application handler exists");
  assert.match(importHandler, /!initialCourse\s*\|\|\s*lessonsRef\.current\.length\s*===\s*0/);
  assert.match(importHandler, /applyPlaylistItems\(importedLessons,\s*false\)/);
  assert.match(importHandler, /setPlaylistLessons\(importedLessons\)/, "existing populated courses keep the editable pending preview");
  assert.doesNotMatch(submitHandler, /Revise e adicione a prévia importada à estrutura antes de salvar/);
  assert.match(applyHandler, /const retained = replace \? \[\] : currentLessons/);
  assert.match(applyHandler, /Substituir as aulas atuais\?/);
});

test("pending playlist reimports expose apply and discard actions and receive focus on save", () => {
  assert.match(editor, /ref=\{pendingPlaylistNoticeRef\}[^>]*tabIndex=\{-1\}[^>]*aria-labelledby="course-playlist-pending-title"/);
  assert.match(editor, /<p id="course-playlist-pending-title" role="alert">/);
  assert.match(editor, /Adicionar apenas aulas novas/);
  assert.match(editor, /Substituir aulas…/);
  assert.match(editor, /Descartar prévia/);
  assert.match(editor, /scrollIntoView\(\{\s*behavior:\s*"smooth",\s*block:\s*"center"\s*\}\)/);
  assert.match(editor, /pendingPlaylistNoticeRef\.current\?\.focus\(\{\s*preventScroll:\s*true\s*\}\)/);
});
