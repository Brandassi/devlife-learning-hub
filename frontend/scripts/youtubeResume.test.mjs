import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { createServer } from "vite";

process.env.VITE_STORAGE_MODE = "local";

const storage = new Map([
  ["devlife.progress.v2", JSON.stringify({ version: 2, concepts: {}, lastConceptId: null })],
]);
globalThis.window = {
  localStorage: {
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
  },
  addEventListener() {},
};
globalThis.document = {
  addEventListener() {},
  visibilityState: "visible",
};

function createTestServer() {
  return createServer({
    root: new URL("..", import.meta.url).pathname,
    configFile: false,
    logLevel: "silent",
    appType: "custom",
    server: { middlewareMode: true, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true, include: [] },
  });
}

const vite = await createTestServer();
const progress = await vite.ssrLoadModule("/src/services/progressService.ts");
const platformSession = await vite.ssrLoadModule("/src/platform/identity/session.ts");
platformSession.setSessionProvider({
  current: () => ({ userId: "local" }),
  subscribe: () => () => {},
});
const generated = await vite.ssrLoadModule("/src/services/generatedData.ts");
test.after(() => vite.close());

test("YouTube position is persisted per concept and video without counting watched progress", async () => {
  const conceptId = generated.concepts[0].id;
  const videoId = "NZDzuve7kho";

  progress.recordYouTubePosition(conceptId, videoId, 312.75, 1000);

  assert.equal(progress.getYouTubeResume(conceptId, videoId), 312);
  assert.equal(progress.getYouTubeResume(conceptId, "OTHERVIDEO1"), 0);
  assert.equal(progress.getVideoProgress(conceptId), null, "saving a resume point does not mark the lesson watched");

  const resumeKey = "devlife.youtubeResume.v1:local:java-se-completo";
  const saved = JSON.parse(storage.get(resumeKey));
  assert.deepEqual(saved.concepts[conceptId], { videoId, position: 312.75, duration: 1000 });

  const reloadedVite = await createTestServer();

  try {
    const reloadedProgress = await reloadedVite.ssrLoadModule("/src/services/progressService.ts");
    const reloadedSession = await reloadedVite.ssrLoadModule("/src/platform/identity/session.ts");
    reloadedSession.setSessionProvider({
      current: () => ({ userId: "local" }),
      subscribe: () => () => {},
    });
    assert.equal(reloadedProgress.getYouTubeResume(conceptId, videoId), 312, "the saved position survives a module reload");
  } finally {
    await reloadedVite.close();
  }
});

test("invalid concepts, video IDs, and times are not persisted", () => {
  const conceptId = generated.concepts[0].id;
  const savedBefore = storage.get("devlife.youtubeResume.v1:local:java-se-completo");

  progress.recordYouTubePosition("unknown-concept", "NZDzuve7kho", 12, 100);
  progress.recordYouTubePosition(conceptId, "bad-id", 12, 100);
  progress.recordYouTubePosition(conceptId, "NZDzuve7kho", Number.NaN, 100);

  assert.equal(storage.get("devlife.youtubeResume.v1:local:java-se-completo"), savedBefore);
});

test("the YouTube player saves periodic checkpoints and uses the saved start position", async () => {
  const player = await readFile(new URL("../src/components/knowledge/YouTubeLesson.tsx", import.meta.url), "utf8");

  assert.match(player, /recordYouTubePosition\(conceptId, videoId, currentPosition, duration\)/);
  assert.match(player, /tracker === null \? CHECKPOINT_EVERY_MS : POLL_MS/);
  assert.match(player, /player\?\.getPlayerState\(\) === PlayerState\.PLAYING/);
  assert.match(player, /const resume = getYouTubeResume\(conceptId, videoId\)/);
  assert.match(player, /\.\.\.\(resume > 0 \? \{ start: resume \} : \{\}\)/);
});
