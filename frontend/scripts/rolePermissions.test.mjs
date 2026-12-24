import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "vite";

// What the browser needs of the DOM just to import the session module (a toast library writes its stylesheet on load).
const storage = new Map();
const element = () => ({ style: {}, setAttribute() {}, appendChild() {}, addEventListener() {} });
globalThis.document = {
  createElement: element,
  createTextNode: () => ({}),
  head: { appendChild() {} },
  body: { appendChild() {} },
  getElementsByTagName: () => [],
  addEventListener() {},
  visibilityState: "visible",
};
globalThis.window = {
  addEventListener() {},
  setInterval() {},
  localStorage: {
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
    removeItem: (key) => storage.delete(key),
  },
  location: { hostname: "127.0.0.1", origin: "http://127.0.0.1:5173" },
};

const vite = await createServer({
  root: new URL("..", import.meta.url).pathname,
  configFile: false,
  logLevel: "silent",
  appType: "custom",
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true, include: [] },
});
const permissions = await vite.ssrLoadModule("/src/platform/identity/permissions.ts");
const navigation = await vite.ssrLoadModule("/src/platform/experience/navigation.ts");
const experience = await vite.ssrLoadModule("/src/platform/experience/experienceMode.ts");
const sessionService = await vite.ssrLoadModule("/src/platform/auth/sessionService.ts");
const platformSession = await vite.ssrLoadModule("/src/platform/identity/session.ts");
const roleMatrix = await vite.ssrLoadModule("/src/platform/identity/roleMatrix.ts");
test.after(() => vite.close());

// The server today grants every permission to every role; the browser must not take that at face value.
const EVERYTHING = [...permissions.PERMISSIONS];
const ADMIN_ONLY = [
  "admin:manual-sync", "audit:view-all", "platform:view", "analytics:view-all",
  "user:manage", "user:create-administrator",
];

function sessionOf(role, granted = EVERYTHING) {
  return { role, permissions: permissions.permissionsFor(role, granted) };
}

function userBody(role, granted = EVERYTHING) {
  return {
    token: "token",
    sessionId: `session-${role}`,
    expiresAt: "2030-01-01T00:00:00.000Z",
    user: {
      id: `user-${role}`, firstName: "Teste", lastName: role, username: role.toLowerCase(), phone: "", email: `${role}@example.test`,
      role, status: "ACTIVE", createdBy: null, createdAt: "", updatedAt: "", lastLoginAt: null,
    },
    permissions: granted,
  };
}

test("each role has its own explicit check and no role is taken for another", () => {
  for (const role of ["STUDENT", "MANAGER", "ADMIN", "MODERATOR", "nonsense", undefined]) {
    assert.equal(permissions.isStudent({ role }), role === "STUDENT", `isStudent ${role}`);
    assert.equal(permissions.isManager({ role }), role === "MANAGER", `isManager ${role}`);
    assert.equal(permissions.isAdmin({ role }), role === "ADMIN", `isAdmin ${role}`);
  }
});

test("a student is never granted an administrator permission, even when the server lists them", () => {
  const student = sessionOf("STUDENT");

  for (const permission of [...ADMIN_ONLY, "leadership:view"]) {
    assert.equal(permissions.can(student, permission), false, permission);
  }

  assert.equal(permissions.can(student, "learning:use"), true);
  assert.equal(permissions.can(student, "device:rename-own"), true);
  assert.deepEqual(sessionOf("MODERATOR").permissions, student.permissions, "a moderator has no administrative power either");
});

test("an administrator holds every permission, a manager only the learning ones plus the executive view", () => {
  const admin = sessionOf("ADMIN");

  for (const permission of EVERYTHING) {
    assert.equal(permissions.can(admin, permission), true, permission);
  }

  const manager = sessionOf("MANAGER");

  assert.equal(permissions.can(manager, "leadership:view"), true);

  for (const permission of ADMIN_ONLY) {
    assert.equal(permissions.can(manager, permission), false, permission);
  }
});

test("the session keeps only what the server also granted, and nobody signed in holds anything", () => {
  const restricted = permissions.permissionsFor("ADMIN", ["learning:use"]);

  assert.deepEqual([...restricted], ["learning:use"]);
  assert.equal(permissions.permissionsFor("ADMIN", []).size, 0);
});

test("the platform session carries the real role of the user: a student stays a student", () => {
  for (const role of ["STUDENT", "MODERATOR", "MANAGER", "ADMIN"]) {
    sessionService.adoptSession(userBody(role), false);

    const session = platformSession.getPlatformSession();

    assert.equal(session.role, role);
    assert.equal(session.user.role, role);
    assert.equal(permissions.can(session, "user:manage"), role === "ADMIN", `${role} user:manage`);
    assert.equal(permissions.can(session, "learning:use"), true);
  }
});

test("a student cannot open any administrative route and keeps every learning one", () => {
  const student = sessionOf("STUDENT");

  for (const path of ["/platform", "/platform/analytics", "/users", "/roles", "/manager", "/manager/x"]) {
    assert.equal(permissions.canAccessRoute(student, path), false, path);
  }

  for (const path of ["/", "/courses", "/journey", "/playbook", "/incidents", "/api-governance", "/analytics", "/concept/abc", "/knowledge-area/x"]) {
    assert.equal(permissions.canAccessRoute(student, path), true, path);
  }
});

test("the manager is kept on /manager and the administrator reaches everything", () => {
  const manager = sessionOf("MANAGER");
  const admin = sessionOf("ADMIN");

  assert.equal(permissions.canAccessRoute(manager, "/manager"), true);
  assert.equal(permissions.canAccessRoute(manager, "/users"), false);
  assert.equal(permissions.canAccessRoute(manager, "/playbook"), false);
  assert.equal(permissions.canAccessRoute(manager, "/glossary"), true);

  for (const path of ["/platform", "/users", "/manager", "/playbook", "/sync"]) {
    assert.equal(permissions.canAccessRoute(admin, path), true, path);
  }
});

test("the sidebar shows a student only the learning pages and no Platform group", () => {
  const groups = navigation.navigationFor("STUDENT", sessionOf("STUDENT"));

  assert.deepEqual(groups.map((group) => group.id), ["learning"]);
  assert.deepEqual(
    groups[0].items.map((item) => item.to),
    ["/", "/courses", "/journey", "/playbook", "/glossary", "/drill-cards", "/incidents", "/api-governance", "/analytics", "/study-notes"],
  );

  for (const group of [navigation.navigationFor("MODERATOR", sessionOf("MODERATOR")), navigation.navigationFor(undefined, sessionOf("STUDENT"))]) {
    assert.deepEqual(group.map((item) => item.id), ["learning"]);
  }
});

test("the sidebar of the manager is the executive view and the administrator's has the Platform group", () => {
  const manager = navigation.navigationFor("MANAGER", sessionOf("MANAGER"));

  assert.deepEqual(manager.flatMap((group) => group.items.map((item) => item.to)), ["/manager", "/glossary"]);

  const admin = navigation.navigationFor("ADMIN", sessionOf("ADMIN"));
  const links = admin.flatMap((group) => group.items.map((item) => item.to));

  assert.deepEqual(admin.map((group) => group.id), ["learning", "platform"]);

  for (const path of ["/platform", "/users", "/manager", "/playbook", "/glossary"]) {
    assert.ok(links.includes(path), path);
  }
});

test("every role gets its own experience and starting point, and a student is not sent to an administrative page", () => {
  assert.deepEqual(
    ["ADMIN", "MANAGER", "MODERATOR", "STUDENT"].map((role) => experience.experienceModeFor(role)),
    ["ADMIN", "MANAGER", "MODERATOR", "STUDENT"],
  );
  assert.equal(experience.experienceModeFor(undefined), "STUDENT");
  assert.equal(experience.startingPointFor("STUDENT"), "/");
  assert.equal(experience.startingPointFor("MANAGER"), "/manager");
  assert.equal(experience.startingPointFor("ADMIN"), "/platform");

  const student = sessionOf("STUDENT");

  assert.equal(experience.destinationAfterSignIn(student, "/users"), "/");
  assert.equal(experience.destinationAfterSignIn(student, "/playbook"), "/playbook");
  assert.equal(experience.destinationAfterSignIn(sessionOf("ADMIN"), "/users"), "/users");
});

test("Minha conta → Segurança is open to every signed-in role, the manager included", () => {
  for (const role of ["STUDENT", "MODERATOR", "MANAGER", "ADMIN"]) {
    assert.equal(permissions.canAccessRoute(sessionOf(role), "/account/security"), true, role);
  }
});

// The Roles page reads this table; it must say exactly what the route guard and the permissions do.
const EXPECTED_ACCESS = {
  learning: { STUDENT: true, MODERATOR: true, MANAGER: false, ADMIN: true },
  practice: { STUDENT: true, MODERATOR: true, MANAGER: false, ADMIN: true },
  glossary: { STUDENT: true, MODERATOR: true, MANAGER: true, ADMIN: true },
  account: { STUDENT: true, MODERATOR: true, MANAGER: true, ADMIN: true },
  leadership: { STUDENT: false, MODERATOR: false, MANAGER: true, ADMIN: true },
  platform: { STUDENT: false, MODERATOR: false, MANAGER: false, ADMIN: true },
  users: { STUDENT: false, MODERATOR: false, MANAGER: false, ADMIN: true },
  roles: { STUDENT: false, MODERATOR: false, MANAGER: false, ADMIN: true },
};

test("the Roles matrix lists the four roles and the access of each, exactly as the route guard decides", () => {
  assert.deepEqual([...roleMatrix.MATRIX_ROLES], ["STUDENT", "MODERATOR", "MANAGER", "ADMIN"]);

  const rows = roleMatrix.accessMatrix();

  assert.deepEqual(rows.map((row) => row.area.id), Object.keys(EXPECTED_ACCESS));

  for (const { area, allowed } of rows) {
    assert.deepEqual(allowed, EXPECTED_ACCESS[area.id], area.id);
  }
});

test("the moderator administers nothing: no accounts, no roles, no platform, and the same permissions as a student", () => {
  const moderator = sessionOf("MODERATOR");

  assert.deepEqual([...moderator.permissions].sort(), [...sessionOf("STUDENT").permissions].sort());
  assert.equal(permissions.can(moderator, "user:manage"), false);
  assert.equal(permissions.can(moderator, "user:create-administrator"), false);
  assert.equal(permissions.can(moderator, "leadership:view"), false);

  for (const path of ["/users", "/roles", "/platform", "/platform/analytics", "/manager"]) {
    assert.equal(permissions.canAccessRoute(moderator, path), false, path);
  }
});

test("only the administrator manages accounts; the manager sees the team (leadership) and nothing administrative", () => {
  for (const role of ["STUDENT", "MODERATOR", "MANAGER", "ADMIN"]) {
    const session = sessionOf(role);

    assert.equal(permissions.can(session, "user:manage"), role === "ADMIN", `${role} user:manage`);
    assert.equal(permissions.can(session, "leadership:view"), role === "MANAGER" || role === "ADMIN", `${role} leadership:view`);
    assert.equal(permissions.canAccessRoute(session, "/users"), permissions.can(session, "user:manage"), `${role} /users`);
    assert.equal(permissions.canAccessRoute(session, "/manager"), permissions.can(session, "leadership:view"), `${role} /manager`);
    assert.equal(permissions.canAccessRoute(session, "/account/security"), true, `${role} /account/security`);
  }
});
