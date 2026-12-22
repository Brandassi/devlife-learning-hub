import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "vite";

const vite = await createServer({
  root: new URL("..", import.meta.url).pathname,
  configFile: false,
  logLevel: "silent",
  appType: "custom",
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true, include: [] },
});
const service = await vite.ssrLoadModule("/src/services/youtubePlaylistService.ts");
test.after(() => vite.close());

const item = (id, title, privacyStatus = "public") => ({
  snippet: { title, channelTitle: "Canal de teste", resourceId: { videoId: id } },
  contentDetails: { videoId: id },
  status: { privacyStatus },
});

test("validates playlist and video links without accepting unrelated hosts", () => {
  assert.equal(service.extractYouTubePlaylistId("https://www.youtube.com/playlist?list=PLabcde12345"), "PLabcde12345");
  assert.equal(service.extractYouTubePlaylistId("https://youtu.be/abcdefghijk?list=PLabcde12345"), "PLabcde12345");
  assert.equal(service.extractYouTubePlaylistId("https://evil.example/playlist?list=PLabcde12345"), null);
  assert.equal(service.extractYouTubePlaylistId("not a playlist"), null);
  assert.equal(service.extractYouTubeVideoId("https://youtu.be/abcdefghijk"), "abcdefghijk");
  assert.equal(service.extractYouTubeVideoId("https://www.youtube-nocookie.com/embed/abcdefghijk"), "abcdefghijk");
  assert.equal(service.extractYouTubeVideoId("https://evil.example/embed/abcdefghijk"), null);
});

test("Data API pagination preserves order and ignores removed/private playlist entries", async () => {
  const requests = [];
  const fetchImpl = async (input) => {
    const url = new URL(input);
    requests.push(url);
    if (url.searchParams.get("pageToken") === "next") {
      return Response.json({
        items: [item("mnopqrstu12", "Aula quatro"), item("vwxyzABCDE1", "Aula cinco")],
        pageInfo: { totalResults: 5 },
      });
    }
    return Response.json({
      items: [
        item("abcdefghijk", "Aula um"),
        item("lmnopqrstuv", "Private video", "private"),
        item("12345678901", "Deleted video"),
      ],
      nextPageToken: "next",
      pageInfo: { totalResults: 5 },
    });
  };

  const imported = await service.importYouTubePlaylist(
    "https://www.youtube.com/watch?v=abcdefghijk&list=PLabcde12345",
    { apiKey: "test-key-not-a-secret", fetchImpl, maxItems: 10 },
  );

  assert.equal(requests.length, 2);
  assert.equal(requests[1].searchParams.get("pageToken"), "next");
  assert.ok(requests.every((url) => url.searchParams.get("maxResults") === "50"));
  assert.deepEqual(imported.lessons.map((lesson) => lesson.videoId), [
    "abcdefghijk",
    "mnopqrstu12",
    "vwxyzABCDE1",
  ]);
  assert.deepEqual(imported.lessons.map((lesson) => lesson.title), ["Aula um", "Aula quatro", "Aula cinco"]);
  assert.equal(imported.ignoredCount, 2);
  assert.equal(imported.totalResults, 5);
  assert.equal(imported.source, "data-api");
  assert.equal(imported.titleFallbackCount, 0);
});

test("Iframe ID fallback resolves editable titles with bounded concurrency and fallback labels", async () => {
  const ids = ["abcdefghijk", "lmnopqrstuv", "12345678901", "mnopqrstu12", "vwxyzABCDE1", "A1B2C3D4E5F"];
  let active = 0;
  let peak = 0;
  const imported = await service.importYouTubePlaylist("PLabcde12345", {
    maxItems: 6,
    loadIframePlaylist: async () => ids,
    titleForVideo: async (id) => {
      active += 1;
      peak = Math.max(peak, active);
      await new Promise((resolve) => setTimeout(resolve, 2));
      active -= 1;
      return id === "lmnopqrstuv" ? null : `Título ${id}`;
    },
  });

  assert.equal(imported.source, "iframe");
  assert.equal(imported.totalResults, ids.length);
  assert.equal(peak, 4);
  assert.equal(imported.titleFallbackCount, 1);
  assert.equal(imported.lessons[1].title, "Aula 02 · Vídeo lmnopqrstuv");
  assert.equal(imported.lessons[0].order, 1);
  assert.equal(imported.lessons[0].videoUrl, "https://www.youtube-nocookie.com/embed/abcdefghijk?playsinline=1&rel=0");
});

test("oEmbed timeout falls back to an editable title without a network dependency", async () => {
  let aborted = false;
  const fetchImpl = (_input, { signal }) =>
    new Promise((_resolve, reject) => {
      signal.addEventListener("abort", () => {
        aborted = true;
        reject(new Error("timed out"));
      }, { once: true });
    });

  const imported = await service.importYouTubePlaylist("PLabcde12345", {
    loadIframePlaylist: async () => ["abcdefghijk"],
    fetchImpl,
    oembedTimeoutMs: 2,
  });

  assert.equal(aborted, true);
  assert.equal(imported.titleFallbackCount, 1);
  assert.match(imported.lessons[0].title, /Vídeo abcdefghijk/);
});

test("invalid, unavailable and empty playlists return explicit errors", async () => {
  await assert.rejects(
    service.importYouTubePlaylist("https://example.com/playlist?list=PLabcde12345", {
      loadIframePlaylist: async () => [],
    }),
    (error) => error.code === "invalid-url",
  );
  await assert.rejects(
    service.importYouTubePlaylist("PLabcde12345", {
      loadIframePlaylist: async () => [],
    }),
    (error) => error.code === "empty",
  );
});
