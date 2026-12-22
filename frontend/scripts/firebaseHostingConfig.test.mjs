import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const hosting = JSON.parse(readFileSync(new URL("../firebase.json", import.meta.url), "utf8")).hosting;

function headersFor(source) {
  return Object.fromEntries(
    hosting.headers
      .filter((rule) => rule.source === source)
      .flatMap((rule) => rule.headers.map(({ key, value }) => [key.toLowerCase(), value])),
  );
}

function environmentKeys(file) {
  return readFileSync(new URL(file, import.meta.url), "utf8")
    .split(/\r?\n/)
    .map((line) => line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=/)?.[1])
    .filter((key) => key !== undefined)
    .sort();
}

test("Firebase Hosting keeps SPA routes and caches only fingerprinted assets immutably", () => {
  assert.equal(hosting.public, "dist");
  assert.deepEqual(hosting.rewrites, [{ source: "**", destination: "/index.html" }]);
  assert.equal(headersFor("/assets/**")["cache-control"], "public, max-age=31536000, immutable");
  assert.equal(headersFor("/index.html")["cache-control"], "no-cache");
});

test("Firebase Hosting applies transport, framing, MIME and referrer protections", () => {
  const headers = headersFor("**");

  assert.equal(headers["strict-transport-security"], "max-age=31536000");
  assert.equal(headers["x-content-type-options"], "nosniff");
  assert.equal(headers["x-frame-options"], "DENY");
  assert.equal(headers["referrer-policy"], "strict-origin-when-cross-origin");
});

test("versioned browser environment files contain only the documented public settings", () => {
  const allowed = {
    "../.env.example": ["VITE_STORAGE_API_URL", "VITE_STORAGE_MODE"],
    "../.env.firebase.example": [
      "VITE_FIREBASE_API_KEY",
      "VITE_FIREBASE_APP_ID",
      "VITE_FIREBASE_AUTH_DOMAIN",
      "VITE_FIREBASE_PROJECT_ID",
      "VITE_STORAGE_MODE",
    ],
    "../.env.firebase": [
      "VITE_FIREBASE_API_KEY",
      "VITE_FIREBASE_APP_ID",
      "VITE_FIREBASE_AUTH_DOMAIN",
      "VITE_FIREBASE_PROJECT_ID",
      "VITE_STORAGE_MODE",
    ],
    "../.env.production": [
      "VITE_FIREBASE_API_KEY",
      "VITE_FIREBASE_APP_ID",
      "VITE_FIREBASE_AUTH_DOMAIN",
      "VITE_FIREBASE_PROJECT_ID",
      "VITE_STORAGE_MODE",
    ],
  };

  for (const [file, expectedKeys] of Object.entries(allowed)) {
    assert.deepEqual(environmentKeys(file), [...expectedKeys].sort(), `${file} must not gain unreviewed browser settings`);
  }
});

test("the documented bridge URL stays on loopback", () => {
  const line = readFileSync(new URL("../.env.example", import.meta.url), "utf8")
    .split(/\r?\n/)
    .find((entry) => /^\s*VITE_STORAGE_API_URL\s*=/.test(entry));
  const value = line?.slice(line.indexOf("=") + 1).trim().replace(/^["']|["']$/g, "");

  assert.ok(value, "the example must document the bridge URL");
  assert.ok(["localhost", "127.0.0.1", "::1"].includes(new URL(value).hostname));
});
