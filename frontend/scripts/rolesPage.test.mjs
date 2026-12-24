import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "vite";

// The Roles page: the four roles, the corrected descriptions and no feature the app does not have.

const noop = () => undefined;
const element = () => ({ style: {}, setAttribute: noop, appendChild: noop, addEventListener: noop });
globalThis.document = { createElement: element, createTextNode: () => ({}), head: { appendChild: noop }, body: { appendChild: noop }, getElementsByTagName: () => [], addEventListener: noop, visibilityState: "visible" };
globalThis.window = { addEventListener: noop, removeEventListener: noop, setInterval: noop, clearInterval: noop, localStorage: { getItem: () => null, setItem: noop, removeItem: noop }, location: { hostname: "127.0.0.1", origin: "http://127.0.0.1:5173" } };

const vite = await createServer({
  root: new URL("..", import.meta.url).pathname,
  configFile: false,
  logLevel: "silent",
  appType: "custom",
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true, include: [] },
});
const { createElement } = await import("react");
const { renderToStaticMarkup } = await import("react-dom/server");
const { StaticRouter } = await import("react-router-dom");
const Roles = (await vite.ssrLoadModule("/src/pages/Roles/Roles.tsx")).default;
test.after(() => vite.close());

const html = renderToStaticMarkup(createElement(StaticRouter, { location: "/roles" }, createElement(Roles)));
const text = html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

test("the page shows the four roles as cards and as columns of the matrix", () => {
  for (const label of ["Colaborador", "Moderador", "Gestora / Liderança", "Administrador"]) {
    assert.ok(text.includes(label), label);
  }

  assert.equal((html.match(/<th scope="col">/g) ?? []).length, 1 + 4, "the area column and one column per role");
  assert.equal((html.match(/role-card__title/g) ?? []).length, 4);
});

test("the moderator is described as moderation without account administration, and the manager as team follow-up", () => {
  assert.match(text, /Moderador.*moderação de conteúdo/);
  assert.match(text, /Não administra contas nem altera papéis/);
  assert.match(text, /métricas da equipe/);
  assert.match(text, /1:1/);
  assert.ok(!/Moderador[^.]*(Cadastrar|gerencia contas)/.test(text));
});

test("the page does not mention features the app does not have", () => {
  for (const ghost of [/sincroniza/i, /backup/i, /dispositivo/i, /recupera[cç]ão/i]) {
    assert.ok(!ghost.test(text), String(ghost));
  }
});
