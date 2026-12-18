import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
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
const pageTitles = await vite.ssrLoadModule("/src/hooks/usePageTitle.ts");
test.after(() => vite.close());

test("the Home page uses one heading and leaves the only main landmark to MainLayout", async () => {
  const [home, layout] = await Promise.all([
    readFile(new URL("../src/pages/Home/Home.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/layouts/MainLayout.tsx", import.meta.url), "utf8"),
  ]);

  assert.equal((home.match(/<main\b/g) ?? []).length, 0);
  assert.equal((home.match(/<h1\b/g) ?? []).length, 1);
  assert.equal((layout.match(/<main\b/g) ?? []).length, 1);
  assert.match(layout, /<main id="main-content" tabIndex=\{-1\}/);
  assert.match(layout, /getElementById\("main-content"\)\?\.focus\(\)/);
});

test("document.title follows the current route, including the not-found route", () => {
  const documentLike = { title: "" };

  for (const [pathname, expected] of [
    ["/", "Início · DevLife"],
    ["/journey", "Jornada · DevLife"],
    ["/playbook", "Playbook Técnico · DevLife"],
    ["/incidents", "Simulador de Incidentes · DevLife"],
    ["/manager", "Visão de Gestão · DevLife"],
    ["/unknown", "Página não encontrada · DevLife"],
  ]) {
    pageTitles.updatePageTitle(pathname, documentLike);
    assert.equal(documentLike.title, expected, pathname);
  }
});

test("the access-denied screen explains the restriction and offers a safe return", async () => {
  const forbidden = await readFile(new URL("../src/components/auth/Forbidden.tsx", import.meta.url), "utf8");

  assert.match(forbidden, /Você não tem acesso a esta área/);
  assert.match(forbidden, /permissões do seu perfil/);
  assert.match(forbidden, /Voltar ao início/);
  assert.doesNotMatch(forbidden, /só para administradores/);
});

test("the not-found page has a heading, global search, and a Home action", async () => {
  const notFound = await readFile(new URL("../src/components/ui/NotFound.tsx", import.meta.url), "utf8");

  assert.match(notFound, /<h1[^>]*>Página não encontrada<\/h1>/);
  assert.match(notFound, /SearchTrigger label="Buscar no DevLife"/);
  assert.match(notFound, /Button to=\{paths\.home\}[^>]*>Voltar ao Início/);
});

test("legacy routes explain their redirect destination and reason", async () => {
  const app = await readFile(new URL("../src/App.tsx", import.meta.url), "utf8");
  const layout = await readFile(new URL("../src/layouts/MainLayout.tsx", import.meta.url), "utf8");

  assert.match(app, /visualização do mapa foi incorporada à Jornada/);
  assert.match(app, /dados agora ficam no Firebase/);
  assert.match(layout, /redirectNotice && .*role="status"/);
});
