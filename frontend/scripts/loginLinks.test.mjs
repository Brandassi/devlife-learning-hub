import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "vite";

// The login page always offers "Esqueci minha senha" (by the password) and "Criar conta", in every storage mode, and
// the three views (signin, create, forgot) reach each other.

const noop = () => undefined;
const element = () => ({ style: {}, setAttribute: noop, appendChild: noop, addEventListener: noop });
globalThis.document = { createElement: element, createTextNode: () => ({}), head: { appendChild: noop }, body: { appendChild: noop }, getElementsByTagName: () => [], addEventListener: noop, visibilityState: "visible" };
globalThis.window = { addEventListener: noop, removeEventListener: noop, setInterval: noop, clearInterval: noop, localStorage: { getItem: () => null, setItem: noop, removeItem: noop }, location: { hostname: "127.0.0.1", origin: "http://127.0.0.1:5173" } };

const { createElement } = await import("react");
const { renderToStaticMarkup } = await import("react-dom/server");
const { StaticRouter } = await import("react-router-dom");

async function loadIn(mode) {
  process.env.VITE_STORAGE_MODE = mode;
  process.env.VITE_FIREBASE_USE_EMULATORS = "true";

  const vite = await createServer({
    root: new URL("..", import.meta.url).pathname,
    configFile: false,
    logLevel: "silent",
    appType: "custom",
    cacheDir: `node_modules/.vite-login-${mode}`,
    resolve: { alias: [{ find: /^.*\/hooks\/useRuntimeHealth$/, replacement: new URL("./fixtures/useRuntimeHealthStub.mjs", import.meta.url).pathname }] },
    server: { middlewareMode: true, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true, include: [] },
  });

  return { vite, login: (await vite.ssrLoadModule("/src/pages/Login/Login.tsx")).default, links: (await vite.ssrLoadModule("/src/components/auth/AuthViewLinks.tsx")).default };
}

const page = (login, url = "/login") => renderToStaticMarkup(createElement(StaticRouter, { location: url }, createElement(login)));
const count = (html, text) => html.split(text).length - 1;

for (const mode of ["firebase", "local", "hybrid"]) {
  test(`login in ${mode} mode shows Esqueci minha senha and Criar conta`, async () => {
    const { vite, login } = await loadIn(mode);

    try {
      const html = page(login);

      assert.equal(count(html, "Esqueci minha senha"), 1);
      assert.equal(count(html, ">Criar conta<"), 1);
      assert.ok(html.indexOf('type="password"') < html.indexOf("Esqueci minha senha"), "the link is after the password field");
      assert.equal(count(html, "Voltar para o login"), 0);
    } finally {
      await vite.close();
    }
  });
}

test("the recovery view of the old /recovery address has one way back, and the links component switches views", async () => {
  const { vite, login, links } = await loadIn("firebase");

  try {
    const html = page(login, "/login?view=forgot");

    assert.match(html, /Recuperar senha/);
    assert.equal(count(html, "Voltar para o login"), 1);
    assert.equal(count(html, "Esqueci minha senha"), 0);

    const chosen = [];
    const tree = links({ view: "signin", onChange: (view) => chosen.push(view) });
    const button = tree.props.children.props.children[2];

    button.props.onClick();
    assert.deepEqual(chosen, ["create"]);

    const back = links({ view: "create", onChange: (view) => chosen.push(view) });

    back.props.children.props.onClick();
    assert.deepEqual(chosen, ["create", "signin"]);
  } finally {
    await vite.close();
  }
});
