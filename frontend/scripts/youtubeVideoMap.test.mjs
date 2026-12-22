import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { createServer } from "vite";

// The map of the 116 Java SE lessons to their YouTube videos (src/data/youtubeVideoMap.json): complete, consistent with the
// catalog, and kept apart from the MP4 files. It never depends on the position of a playlist at run time.

const root = new URL("..", import.meta.url).pathname;
const vite = await createServer({ root, configFile: false, logLevel: "silent", appType: "custom", server: { middlewareMode: true, hmr: false, watch: null }, optimizeDeps: { noDiscovery: true, include: [] } });
const videos = await vite.ssrLoadModule("/src/services/youtubeVideos.ts");
const videoService = await vite.ssrLoadModule("/src/services/videoService.ts");
const iframeApi = await vite.ssrLoadModule("/src/services/youtubeIframeApi.ts");
test.after(() => vite.close());

const json = (path) => JSON.parse(readFileSync(new URL(path, `file://${root}/`), "utf8"));
const map = json("src/data/youtubeVideoMap.json");
const concepts = json("src/generated/concepts.json");
const manifest = json("src/generated/videoManifest.json");
const normalize = (text) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

test("the map has the 116 lessons, numbered 001 to 116 with no gap or repetition", () => {
  const entries = Object.entries(map);

  assert.equal(entries.length, 116);
  assert.deepEqual(entries.map(([, entry]) => entry.aula).sort(), Array.from({ length: 116 }, (_, index) => String(index + 1).padStart(3, "0")));
});

test("every video id is a valid, unique YouTube id", () => {
  const ids = Object.values(map).map((entry) => entry.videoId);

  assert.ok(ids.every((id) => /^[A-Za-z0-9_-]{11}$/.test(id)), "an id is not 11 characters of [A-Za-z0-9_-]");
  assert.equal(new Set(ids).size, ids.length, "two lessons share a video");
});

test("every concept exists in the catalog, in lesson order, with the same title", () => {
  const byId = new Map(concepts.map((concept) => [concept.id, concept]));
  const listed = videos.listYouTubeVideos();

  for (const [conceptId, entry] of Object.entries(map)) {
    const concept = byId.get(conceptId);

    assert.ok(concept, `${entry.aula}: ${conceptId} is not in the catalog`);
    assert.equal(normalize(concept.title), normalize(entry.titulo), `${entry.aula}: title`);
    assert.equal(concepts.indexOf(concept) + 1, Number(entry.aula), `${entry.aula}: position in the catalog`);
    assert.equal(videos.getYouTubeVideoId(conceptId), entry.videoId, `${entry.aula}: playback service mapping`);
  }

  assert.deepEqual(listed.map(({ conceptId }) => conceptId), concepts.map(({ id }) => id));
  assert.deepEqual(listed.map(({ aula }) => aula), Array.from({ length: 116 }, (_, index) => String(index + 1).padStart(3, "0")));
  assert.deepEqual(concepts.map((concept) => concept.id).filter((id) => !(id in map)), [], "a lesson of the catalog has no video");
});

test("the first and the last lessons are the ones expected", () => {
  assert.deepEqual(map.introducao, { aula: "001", titulo: "Introdução", videoId: "NZDzuve7kho" });
  assert.deepEqual(map.conclusao, { aula: "116", titulo: "Conclusão", videoId: "j7V2JfNfZTs" });
  assert.equal(videos.getYouTubeVideoId("introducao"), "NZDzuve7kho");
  assert.equal(videos.getYouTubeVideoId("nao-existe"), null);
  assert.equal(videos.getYouTubeVideoId("__proto__"), null);
  assert.equal(videos.youtubeWatchUrl("NZDzuve7kho"), "https://www.youtube.com/watch?v=NZDzuve7kho");
  assert.equal(videos.youtubeEmbedUrl("NZDzuve7kho"), "https://www.youtube-nocookie.com/embed/NZDzuve7kho?playsinline=1&rel=0");
  assert.equal(videos.listYouTubeVideos().length, 116);
});

test("YouTube links never enter the MP4 manifest or the videos host", () => {
  assert.ok(!JSON.stringify(manifest).match(/youtu/i), "the MP4 manifest holds a YouTube link");
  assert.ok(Object.values(manifest).every((entry) => /\.mp4$/.test(entry.file)));

  for (const file of [".env.example", ".env.firebase", ".env.production", ".env.firebase.example"]) {
    // Only what a build reads: a commented example is not a setting.
    const text = readFileSync(new URL(file, `file://${root}/`), "utf8").split("\n").filter((line) => !line.trim().startsWith("#")).join("\n");

    assert.ok(!/VITE_VIDEOS_BASE_URL\s*=.*youtu/i.test(text), `${file}: VITE_VIDEOS_BASE_URL points to YouTube`);
    assert.ok(!/VITE_YOUTUBE_PROGRESS_TRACKING\s*=\s*true/i.test(text), `${file}: the tracking flag is on`);
  }
});

test("the embed is chosen in the Firebase mode and the MP4 file everywhere else; what the author attached wins", () => {
  const pick = videoService.pickLessonVideo;
  const sources = { custom: null, youtubeId: "NZDzuve7kho", fileUrl: "/videos/introducao.mp4", embed: true };

  assert.deepEqual(pick(sources), { kind: "youtube", videoId: "NZDzuve7kho" });
  assert.deepEqual(pick({ ...sources, embed: false }), { kind: "file", url: "/videos/introducao.mp4" }, "local mode keeps the MP4");
  assert.deepEqual(pick({ ...sources, custom: "https://example.test/v.mp4" }), { kind: "file", url: "https://example.test/v.mp4" });
  assert.deepEqual(pick({ ...sources, youtubeId: null }), { kind: "file", url: "/videos/introducao.mp4" }, "no video id: the file");
  assert.equal(pick({ custom: null, youtubeId: null, fileUrl: null, embed: true }), null);
});

test("progress tracking of YouTube videos is off unless the flag says otherwise, and never outside the Firebase mode", () => {
  // In the tests the build is not in Firebase mode and the flag is absent: both say off.
  assert.equal(videos.youtubeEmbedEnabled(), false);
  assert.equal(videos.youtubeTrackingEnabled(), false);
});

test("progress UI mode follows the actual coverage capability of each player", () => {
  const mode = videoService.lessonProgressMode;

  assert.equal(mode({ kind: "youtube", videoId: "NZDzuve7kho" }, false), "manual");
  assert.equal(mode({ kind: "youtube", videoId: "NZDzuve7kho" }, true), "coverage");
  assert.equal(mode({ kind: "file", url: "/videos/introducao.mp4" }, false), "position");
  assert.equal(mode({ kind: "file", url: "https://youtube.com/embed/NZDzuve7kho" }, true), "manual");
  assert.equal(mode(null, true), "manual");
});

test("an embed that cannot play says why and never reads as watched", () => {
  assert.match(iframeApi.describePlayerError(101), /não permite/);
  assert.match(iframeApi.describePlayerError(150), /não permite/);
  assert.match(iframeApi.describePlayerError(100), /removido ou está privado/);
  assert.match(iframeApi.describePlayerError(2), /não é válido/);
  assert.match(iframeApi.describePlayerError(5), /não conseguiu reproduzir/);
  assert.match(iframeApi.describePlayerError(999), /não pôde ser exibido/);
  // The player's states that are not PLAYING never add to the coverage: see youtubeCoverage.test.mjs.
  assert.deepEqual(iframeApi.PlayerState, { UNSTARTED: -1, ENDED: 0, PLAYING: 1, PAUSED: 2, BUFFERING: 3, CUED: 5 });
});

test("the YouTube player offers an accessible fallback on errors/timeouts without blocking lesson content", async () => {
  const [player, resourceCard, conceptPage] = await Promise.all([
    readFile(new URL("../src/components/knowledge/YouTubeLesson.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/components/knowledge/LearningResourceCard.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/pages/Concept/Concept.tsx", import.meta.url), "utf8"),
  ]);

  assert.match(player, /onError:\s*\(\{\s*data\s*\}\)\s*=>[\s\S]*?showFailure\(describePlayerError\(data\)\)/);
  assert.match(player, /if \(!tracking\) \{\s*return undefined;/);
  assert.match(player, /src=\{youtubeEmbedUrl\(videoId\)\}/);
  assert.match(player, /playerReady \? player\.getCurrentTime\(\)/);
  assert.match(player, /PLAYER_READY_TIMEOUT_MS/);
  assert.match(player, /O player do YouTube demorou para carregar/);
  assert.match(player, /role="alert"/);
  assert.match(player, /Abrir no YouTube/);
  assert.match(player, /target="_blank" rel="noopener noreferrer"/);
  const fallbackAnchor = player.match(/<a className="learning-video__fallback"[\s\S]*?<\/a>/)?.[0];
  assert.ok(fallbackAnchor, "the failed-player fallback link exists");
  assert.doesNotMatch(fallbackAnchor, /onClick|recordYouTubeCheckpoint/);
  assert.match(player, /learning-video__youtube[\s\S]*?learning-video__alternative[\s\S]*?Abrir no YouTube/);
  assert.match(resourceCard, /<YouTubeLesson[\s\S]*?showDetails && resource/);
  assert.match(conceptPage, /<StudyGuide/);
  assert.match(conceptPage, /<StudyWorkspace/);
  assert.match(conceptPage, /<PracticeSection/);
  assert.match(conceptPage, /Concluir aula/);
});
