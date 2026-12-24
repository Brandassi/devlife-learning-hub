import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createServer } from "vite";

// Administration of accounts without false promises: nothing offers to create or delete an account on Firebase, an
// account is deactivated (never oneself) and reactivated.

process.env.VITE_STORAGE_MODE = "firebase";
process.env.VITE_FIREBASE_USE_EMULATORS = "true";

const noop = () => undefined;
const element = () => ({ style: {}, setAttribute: noop, appendChild: noop, addEventListener: noop });
globalThis.document = { createElement: element, createTextNode: () => ({}), head: { appendChild: noop }, body: { appendChild: noop }, getElementsByTagName: () => [], addEventListener: noop, visibilityState: "visible" };
globalThis.window = { addEventListener: noop, setInterval: noop, localStorage: { getItem: () => null, setItem: noop, removeItem: noop }, location: { hostname: "127.0.0.1", origin: "http://127.0.0.1:5173" } };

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
const table = await vite.ssrLoadModule("/src/components/platform/UsersTable.tsx");
const form = await vite.ssrLoadModule("/src/components/platform/UserForm.tsx");
const service = await vite.ssrLoadModule("/src/platform/auth/userService.ts");
test.after(() => vite.close());

const person = (id, role, status) => ({ id, firstName: "Pessoa", lastName: id, username: id, phone: "11 99999-0000", email: `${id}@example.test`, role, status, createdBy: null, createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z", lastLoginAt: null });
const users = [person("eu", "ADMIN", "ACTIVE"), person("ativa", "STUDENT", "ACTIVE"), person("inativa", "STUDENT", "DISABLED")];
const render = () => renderToStaticMarkup(createElement(table.default, { users, currentUserId: "eu", nowMs: Date.now(), busyId: null, onEdit: noop, onDisable: noop, onActivate: noop }));
const count = (html, text) => html.split(text).length - 1;

test("the table offers Desativar to others only, Reativar to the deactivated, and no way to delete", () => {
  const html = render();

  assert.equal(count(html, ">Desativar<"), 1, "one active account that is not the admin's own");
  assert.equal(count(html, ">Reativar<"), 1);
  assert.equal(count(html, ">Editar<"), 3);
  assert.equal(count(html, "Excluir"), 0);
  assert.equal(count(html, "exclusão"), 0);
});

test("the edit form cannot create an account or set somebody else's password", () => {
  const html = renderToStaticMarkup(createElement(form.default, { editing: users[1], onDone: noop, onCancel: noop }));

  assert.equal(count(html, "Criar usuário"), 0);
  assert.equal(count(html, "Novo usuário"), 0);
  assert.equal(count(html, 'type="password"'), 0);
  assert.match(html, /Salvar alterações/);
});

test("the user service has no create or delete, and deactivates and reactivates", () => {
  assert.equal(service.createUser, undefined);
  assert.equal(service.deleteUser, undefined);
  assert.equal(typeof service.deactivateUser, "function");
  assert.equal(typeof service.reactivateUser, "function");
});

test("the Users page explains the self sign-up instead of a New user button", () => {
  const page = readFileSync(new URL("../src/pages/Users/Users.tsx", import.meta.url), "utf8");

  assert.ok(!page.includes("Novo usuário") && !page.includes("UserPlus"));
  assert.ok(page.includes("se cadastram sozinhos em"));
});
