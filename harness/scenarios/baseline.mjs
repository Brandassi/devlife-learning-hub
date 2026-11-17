import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { ROOT } from "../../runtime/lib/config.mjs";
import { javaArgs } from "../../runtime/lib/java.mjs";
import { call, login, registerStudent } from "../lib/api.mjs";
import { API_PORT, MYSQL_PORT, harnessPaths, sql } from "../lib/stack.mjs";

// Regression baseline of what Sprint 21, 21.5, 22 and 22.1 guarantee. Sprint 23 must keep every one of these
// passing: it is the "no regressions" half of the audit. Pure API, no browser.

const LEARNING_TABLES = ["progress", "timeline_events", "exercise_attempts", "review_schedule", "review_history", "mastery", "notes"];
const progressBody = (ids) => ({ lastConceptId: ids[0] ?? null, concepts: Object.fromEntries(ids.map((id) => [id, { currentTime: 10, duration: 100, watchedPercent: 10, status: "IN_PROGRESS" }])) });

export const scenarios = [
  {
    name: "health contract: status/database/authentication/sync/deviceRegistry/platformServices are UP",
    area: "Runtime Health",
    async run() {
      const { status, body } = await call("GET", "/api/health");

      assert.equal(status, 200);

      for (const field of ["status", "database", "authentication", "sync", "deviceRegistry", "platformServices"]) {
        assert.equal(body[field], "UP", field);
      }

      assert.ok(body.timestamp);
    },
  },
  {
    name: "bootstrap: the first administrator is created once; a second attempt is refused",
    area: "Bootstrap Administrator",
    async run({ admin }) {
      assert.equal((await call("GET", "/api/auth/bootstrap")).body.available, false);

      const again = await call("POST", "/api/auth/bootstrap", { body: { ...admin, username: "second_admin", email: "second@example.com" } });

      assert.ok(again.status >= 400, `a second bootstrap answered ${again.status}`);
      assert.equal(sql("SELECT COUNT(*) FROM users WHERE role='ADMIN'")[0][0], "1");
    },
  },
  {
    name: "registration always creates a student, whatever role is requested",
    area: "Authentication",
    async run() {
      const response = await call("POST", "/api/auth/register", {
        body: { firstName: "Role", lastName: "Try", username: `role_try_${Date.now()}`, email: `role_${Date.now()}@example.com`, phone: "(11) 91234-5678", password: "Harness-pass-1!", role: "ADMIN" },
        deviceId: "harness-role",
      });

      assert.equal(response.status, 201);
      assert.equal(response.body.user.role, "STUDENT");
    },
  },
  {
    name: "wrong password is refused and the session endpoint needs a token",
    area: "Authentication",
    async run({ student }) {
      assert.equal((await call("POST", "/api/auth/login", { body: { identifier: student.username, password: "nope" } })).status, 401);
      assert.equal((await call("GET", "/api/auth/session")).status, 401);

      const session = await call("GET", "/api/auth/session", { token: student.token });

      assert.equal(session.status, 200);
      assert.equal(session.body.user.id, student.id);
    },
  },
  {
    name: "every section needs a session",
    area: "Route Protection",
    async run() {
      for (const section of ["progress", "timeline", "reviews", "notes", "practice", "mastery"]) {
        assert.equal((await call("GET", `/api/${section}`)).status, 401, section);
      }
    },
  },
  {
    name: "legacy gamification fields are ignored and never returned",
    area: "Backup Compatibility",
    async run({ admin }) {
      const legacy = await registerStudent("legacy");
      const conceptId = "legacy-backup-concept";
      const snapshot = {
        version: 1,
        createdAt: "2026-11-14T00:00:00.000Z",
        progress: { lastConceptId: null, concepts: {} },
        timeline: { lessons: [] },
        reviews: { history: {}, schedule: {} },
        practice: { results: {} },
        mastery: {
          snapshotAt: "2026-11-14T00:00:00.000Z",
          concepts: {
            [conceptId]: {
              percentage: 0,
              status: "NOT_STARTED",
              videoCompleted: false,
              practiceCorrect: 0,
              practiceTotal: 0,
              reviewPassed: 0,
              reviewTotal: 0,
              xpEarned: 90,
              xpAvailable: 100,
            },
          },
        },
        xp: { awards: { "legacy-exercise": { points: 90 } } },
        notes: { concepts: {} },
      };

      const restored = await call("PUT", "/api/snapshot", {
        token: legacy.token,
        deviceId: "legacy-backup",
        body: snapshot,
      });

      assert.equal(restored.status, 200, restored.text);

      const response = await call("GET", "/api/snapshot", { token: legacy.token });

      assert.equal(response.status, 200);
      assert.equal(Object.hasOwn(response.body, "xp"), false);
      assert.equal(Object.hasOwn(response.body.mastery.concepts[conceptId], "xpEarned"), false);
      assert.equal(Object.hasOwn(response.body.mastery.concepts[conceptId], "xpAvailable"), false);
      assert.equal((await call("GET", "/api/xp", { token: legacy.token })).status, 404);

      const analytics = await call("GET", "/api/platform/analytics", { token: admin.token });

      assert.equal(analytics.status, 200);
      assert.equal(Object.hasOwn(analytics.body, "xp"), false);
      assert.equal(Object.hasOwn(analytics.body.rows, "xp_history"), false);
    },
  },
  {
    name: "a user only ever sees their own rows (isolation across two students)",
    area: "User Ownership",
    async run({ student, other, concepts }) {
      const put = await call("PUT", "/api/progress", { token: student.token, deviceId: "iso-a", body: progressBody([concepts[0]]) });

      assert.equal(put.status, 200, put.text);

      const mine = await call("GET", "/api/progress", { token: student.token });
      const theirs = await call("GET", "/api/progress", { token: other.token });

      assert.ok(mine.body.concepts[concepts[0]], "own data comes back");
      assert.equal(Object.keys(theirs.body.concepts ?? {}).length, 0, "the other student sees nothing");
    },
  },
  {
    name: "the same browser (device id) used by two users is two devices, one per owner",
    area: "Device Ownership",
    async run({ student, other }) {
      await login(student, "shared-browser");
      await login(other, "shared-browser");

      const owners = sql("SELECT owner_user_id FROM devices WHERE id='shared-browser'").map((row) => row[0]);

      assert.deepEqual(owners.sort(), [student.id, other.id].sort());
    },
  },
  {
    name: "a session is bound to a device its own user owns (composite foreign key)",
    area: "Session Ownership",
    async run() {
      const keys = sql(`SELECT COUNT(*) FROM information_schema.key_column_usage WHERE table_schema='devlife_harness' AND table_name='auth_sessions' AND constraint_name='fk_sessions_device'`);

      assert.ok(Number(keys[0][0]) >= 2, "fk_sessions_device spans (user_id, device_id)");
    },
  },
  {
    name: "platform health and ownership: ADMIN only",
    area: "Admin / Student Permissions",
    async run({ admin, student }) {
      for (const path of ["/api/platform/health", "/api/platform/ownership"]) {
        assert.equal((await call("GET", path)).status, 401, `${path} anonymous`);
        assert.equal((await call("GET", path, { token: student.token })).status, 403, `${path} student`);
        assert.equal((await call("GET", path, { token: admin.token })).status, 200, `${path} admin`);
      }

      assert.equal((await call("GET", "/api/users", { token: student.token })).status, 403);

      // Sprint 29.1: MODERATOR governance & privilege escalation protection.
      const modUsername = `mod_${Date.now()}`;
      const createdMod = await call("POST", "/api/users", {
        token: admin.token,
        body: {
          firstName: "Mod",
          lastName: "Team",
          username: modUsername,
          email: `${modUsername}@example.com`,
          phone: "(11) 91234-5678",
          password: "Harness-pass-1!",
          role: "MODERATOR",
        },
      });
      assert.equal(createdMod.status, 201, createdMod.text);
      assert.equal(createdMod.body.user.role, "MODERATOR");

      const modSession = await login({ username: modUsername, password: "Harness-pass-1!" }, "mod-dev");

      // Moderator can access /api/platform/summary and /api/users, and create a STUDENT.
      assert.equal((await call("GET", "/api/platform/summary", { token: modSession.token })).status, 200);
      assert.equal((await call("GET", "/api/users", { token: modSession.token })).status, 200);

      const modCreatedStudent = await call("POST", "/api/users", {
        token: modSession.token,
        body: {
          firstName: "Colab",
          lastName: "One",
          username: `colab_${Date.now()}`,
          email: `colab_${Date.now()}@example.com`,
          phone: "(11) 91234-5678",
          password: "Harness-pass-1!",
          role: "STUDENT",
        },
      });
      assert.equal(modCreatedStudent.status, 201, modCreatedStudent.text);
      assert.equal(modCreatedStudent.body.user.role, "STUDENT");

      // Moderator cannot create MODERATOR or ADMIN via /api/users or /api/auth/register, nor promote a user.
      for (const escalatedRole of ["MODERATOR", "ADMIN"]) {
        const viaUsers = await call("POST", "/api/users", {
          token: modSession.token,
          body: {
            firstName: "Esc",
            lastName: "Try",
            username: `esc_u_${escalatedRole.toLowerCase()}_${Date.now()}`,
            email: `esc_u_${escalatedRole.toLowerCase()}_${Date.now()}@example.com`,
            phone: "(11) 91234-5678",
            password: "Harness-pass-1!",
            role: escalatedRole,
          },
        });
        assert.equal(viaUsers.status, 403, `POST /api/users as MODERATOR with role=${escalatedRole}`);
        assert.match(viaUsers.body?.error?.message ?? "", /Moderadores só têm permissão para cadastrar colaboradores\./);

        const viaRegister = await call("POST", "/api/auth/register", {
          token: modSession.token,
          body: {
            firstName: "Esc",
            lastName: "Reg",
            username: `esc_r_${escalatedRole.toLowerCase()}_${Date.now()}`,
            email: `esc_r_${escalatedRole.toLowerCase()}_${Date.now()}@example.com`,
            phone: "(11) 91234-5678",
            password: "Harness-pass-1!",
            role: escalatedRole,
          },
        });
        assert.equal(viaRegister.status, 403, `POST /api/auth/register as MODERATOR with role=${escalatedRole}`);
        assert.match(viaRegister.body?.error?.message ?? "", /Moderadores só têm permissão para cadastrar colaboradores\./);

        const viaPatch = await call("PATCH", `/api/users/${modCreatedStudent.body.user.id}`, {
          token: modSession.token,
          body: { role: escalatedRole },
        });
        assert.equal(viaPatch.status, 403, `PATCH /api/users as MODERATOR with role=${escalatedRole}`);
      }

      // Moderator is blocked from technical / admin-only endpoints.
      for (const adminPath of ["/api/platform/ownership", "/api/platform/devices", "/api/platform/roles", "/api/platform/analytics"]) {
        assert.equal((await call("GET", adminPath, { token: modSession.token })).status, 403, `${adminPath} moderator`);
      }
    },
  },
  {
    name: "user_id is NOT NULL and a foreign key to users on every learning table",
    area: "Database ownership",
    async run() {
      for (const table of LEARNING_TABLES) {
        const nullable = sql(`SELECT is_nullable FROM information_schema.columns WHERE table_schema='devlife_harness' AND table_name='${table}' AND column_name='user_id'`)[0]?.[0];
        const fk = sql(`SELECT COUNT(*) FROM information_schema.key_column_usage WHERE table_schema='devlife_harness' AND table_name='${table}' AND column_name='user_id' AND referenced_table_name='users'`)[0][0];

        assert.equal(nullable, "NO", `${table}.user_id is NOT NULL`);
        assert.ok(Number(fk) >= 1, `${table}.user_id references users`);
      }
    },
  },
  {
    name: "the migration can run again without changing anything",
    area: "Migration Idempotency",
    async run() {
      const count = () => LEARNING_TABLES.map((table) => `${table}=${sql(`SELECT COUNT(*) FROM ${table}`)[0][0]}`).join(",");
      const before = count();
      const run = () => spawnSync("java", javaArgs("com.devlife.persistence.StorageServerRunner", "--init-schema"), {
        cwd: ROOT,
        encoding: "utf8",
        env: { ...process.env, DEVLIFE_MYSQL_HOST: "127.0.0.1", DEVLIFE_MYSQL_PORT: String(MYSQL_PORT), DEVLIFE_MYSQL_DATABASE: "devlife_harness", DEVLIFE_MYSQL_USER: "devlife", DEVLIFE_MYSQL_PASSWORD: "harness-pw", DEVLIFE_API_PORT: String(API_PORT), DEVLIFE_STORAGE_MODE: "hybrid", DEVLIFE_RUNTIME_LOG: harnessPaths.runtimeLog },
      });

      assert.equal(run().status, 0);
      assert.equal(run().status, 0);
      assert.equal(count(), before);
    },
  },
  {
    name: "a push is audited with user and device; a student's manual pull is refused, an administrator's is audited",
    area: "Sync Events",
    async run({ student, admin, concepts }) {
      const { token } = await login(student, "audit-dev");
      const put = await call("PUT", "/api/notes", { token, deviceId: "audit-dev", body: { concepts: { [concepts[0]]: "audit" } } });

      assert.equal(put.status, 200, put.text);

      const rows = sql(`SELECT operation, status FROM sync_events WHERE user_id='${student.id}' AND device_id='audit-dev' ORDER BY id`);

      assert.ok(rows.some((row) => row[0] === "push" && row[1] === "success"), "push audited");

      const manual = { "X-DevLife-Sync-Intent": "manual" };

      assert.equal((await call("GET", "/api/notes", { token, headers: manual })).status, 403, "a student cannot pull on purpose");

      const adminSession = await login(admin, "audit-admin");

      assert.equal((await call("GET", "/api/notes", { token: adminSession.token, headers: manual })).status, 200);
      assert.ok(sql(`SELECT operation FROM sync_events WHERE user_id='${admin.id}' AND device_id='audit-admin'`).some((row) => row[0] === "pull"), "manual pull audited");
    },
  },
  {
    name: "concurrent requests never swap bodies: 12 users logging in and saving at the same moment each get only their own",
    area: "Request isolation (Sprint 22.3 regression found in Sprint 24)",
    async run({ concepts }) {
      const users = [];

      for (let index = 0; index < 12; index += 1) {
        users.push(await registerStudent(`conc${index}`));
      }

      // every login at once, each with its own credentials: each must come back as that very user
      const logins = await Promise.all(users.map((user) => call("POST", "/api/auth/login", { body: { identifier: user.username, password: user.password, remember: false }, deviceId: `conc-${user.username}` })));

      logins.forEach((reply, index) => {
        assert.equal(reply.status, 200, reply.text);
        assert.equal(reply.body.user.id, users[index].id, `login ${index} returned somebody else's session`);
      });

      // every save at once, each with its own text and its own token: each user must read back only their own
      const saves = await Promise.all(users.map((user, index) => call("PUT", "/api/notes", { token: logins[index].body.token, deviceId: `conc-${user.username}`, body: { concepts: { [concepts[0]]: `note of ${user.username}` } } })));

      saves.forEach((reply) => assert.equal(reply.status, 200, reply.text));

      for (const [index, user] of users.entries()) {
        const mine = await call("GET", "/api/notes", { token: logins[index].body.token });

        assert.equal(mine.body.concepts[concepts[0]], `note of ${user.username}`, `${user.username} read back somebody else's note`);
      }
    },
  },
  {
    name: "no conflict is recorded by ordinary activity: only two devices changing the SAME record from the same version create one",
    area: "Conflict Records",
    async run() {
      assert.equal(sql("SELECT COUNT(*) FROM conflict_records")[0][0], "0");
    },
  },
  {
    name: "a freshly registered account cannot read an existing user's data",
    area: "Ownership isolation",
    async run({ student }) {
      const fresh = await registerStudent("fresh");
      const notes = await call("GET", "/api/notes", { token: fresh.token });

      assert.equal(Object.keys(notes.body.concepts ?? {}).length, 0);
      assert.notEqual(fresh.id, student.id);
    },
  },
];
