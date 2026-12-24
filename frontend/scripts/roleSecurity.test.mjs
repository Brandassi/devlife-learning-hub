import assert from "node:assert/strict";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import net from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const repoRoot = fileURLToPath(new URL("../../", import.meta.url));

// The role rules of the real AuthService (open sign-up always a student; only an administrator hands out or touches MANAGER
// and ADMIN), run through a small Java probe so no database is needed.
test("the open sign-up always creates a student and only administrators assign MANAGER or ADMIN", (context) => {
  const compiled = join(repoRoot, "target", "classes", "com", "devlife", "auth", "AuthService.class");

  if (!existsSync(compiled)) {
    context.skip("target/classes is missing: run `mvn compile` first");
    return;
  }

  const workdir = mkdtempSync(join(tmpdir(), "devlife-roles-"));

  try {
    let classpath;

    try {
      const output = join(workdir, "classpath.txt");

      execFileSync("mvn", ["-q", "-o", "dependency:build-classpath", `-Dmdep.outputFile=${output}`], { cwd: repoRoot, stdio: "pipe" });
      classpath = readFileSync(output, "utf8").trim();
    } catch (error) {
      context.skip(`Maven could not resolve the dependencies (${String(error.message).split("\n")[0]})`);
      return;
    }

    const java = process.env.JAVA_HOME ? join(process.env.JAVA_HOME, "bin", "java") : "java";
    const result = spawnSync(java, [
      "-cp", `${join(repoRoot, "target", "classes")}:${classpath}`,
      join(repoRoot, "frontend", "scripts", "fixtures", "RoleAssignmentProbe.java"),
    ], { cwd: workdir, encoding: "utf8", timeout: 120_000 });
    const lines = result.stdout.split("\n").filter(Boolean);
    const failed = lines.filter((line) => line.startsWith("FAIL"));

    assert.deepEqual(failed, [], `${result.stderr}\n${result.stdout}`);
    assert.equal(result.status, 0, result.stderr);
    assert.ok(lines.filter((line) => line.startsWith("PASS")).length >= 30, "the probe checked the rules");
  } finally {
    rmSync(workdir, { recursive: true, force: true });
  }
});

function freePort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.on("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
}

const STUDENT = "aaaaaaaa-0000-4000-8000-000000000001";
const MANAGER = "cccccccc-0000-4000-8000-000000000003";
const ADMINISTRATORS_ONLY = "Somente administradores podem acessar este recurso.";

// The real HTTP server with the real AuthApi and AuthService; only the token -> person step is replaced (see
// fixtures/AuthAccessProbe.java). The database is unreachable on purpose: "allowed" ends in 503, "forbidden" is 403.
test("administrative endpoints answer HTTP 403 FORBIDDEN to a student or a moderator, and only to them", async (context) => {
  const compiled = join(repoRoot, "target", "classes", "com", "devlife", "auth", "AuthService.class");

  if (!existsSync(compiled)) {
    context.skip("target/classes is missing: run `mvn compile` first");
    return;
  }

  const workdir = mkdtempSync(join(tmpdir(), "devlife-auth-probe-"));
  let server;

  try {
    let classpath;

    try {
      const output = join(workdir, "classpath.txt");

      execFileSync("mvn", ["-q", "-o", "dependency:build-classpath", `-Dmdep.outputFile=${output}`], { cwd: repoRoot, stdio: "pipe" });
      classpath = readFileSync(output, "utf8").trim();
    } catch (error) {
      context.skip(`Maven could not resolve the dependencies (${String(error.message).split("\n")[0]})`);
      return;
    }

    const port = await freePort();
    const java = process.env.JAVA_HOME ? join(process.env.JAVA_HOME, "bin", "java") : "java";

    server = spawn(java, [
      "-Dstorage.mode=mysql", "-Dmysql.host=127.0.0.1", "-Dmysql.port=1", "-Dmysql.user=probe", "-Dmysql.password=probe",
      `-Dapi.port=${port}`, `-Druntime.log=${join(workdir, "runtime.log")}`,
      "-cp", `${join(repoRoot, "target", "classes")}:${classpath}`,
      join(repoRoot, "frontend", "scripts", "fixtures", "AuthAccessProbe.java"),
    ], { cwd: workdir, stdio: ["ignore", "pipe", "pipe"] });

    let stderr = "";

    server.stderr.on("data", (chunk) => { stderr += chunk; });

    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`the probe server did not start in time:\n${stderr}`)), 90_000);
      let seen = "";

      server.stdout.on("data", (chunk) => {
        seen += chunk;

        if (seen.includes("READY")) {
          clearTimeout(timer);
          resolve();
        }
      });
      server.on("exit", (code) => {
        clearTimeout(timer);
        reject(new Error(`the probe server exited (${code}):\n${stderr}`));
      });
    });

    const call = async (method, path, token, body, headers = {}) => {
      const response = await fetch(`http://127.0.0.1:${port}/api/${path}`, {
        method,
        headers: {
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...(body ? { "Content-Type": "application/json" } : {}),
          ...headers,
        },
        body: body ? JSON.stringify(body) : undefined,
      });

      return { status: response.status, body: await response.json().catch(() => null) };
    };

    // The reported case: a student listing the accounts.
    const listing = await call("GET", "users", "student");

    assert.equal(listing.status, 403);
    assert.equal(listing.body.error.code, "FORBIDDEN");
    assert.equal(listing.body.error.message, ADMINISTRATORS_ONLY);

    const adminOnly = [
      ["GET", "users"], ["GET", "users?search=a&role=ADMIN"], ["POST", "users", {}], ["PATCH", `users/${MANAGER}`, {}],
      ["DELETE", `users/${MANAGER}`], ["POST", `users/${MANAGER}/disable`], ["POST", `users/${MANAGER}/activate`],
      ["GET", "platform/summary"], ["GET", "platform/analytics"], ["GET", "platform/devices"], ["GET", "platform/roles"],
      ["GET", "platform/ownership"], ["GET", "platform/health"],
    ];
    const leadershipOnly = [
      ["GET", "manager/students"], ["GET", `users/${MANAGER}/progress`], ["GET", `manager/feedback/${MANAGER}`],
      ["GET", `manager/feedback/${MANAGER}/history`], ["POST", "manager/feedback", { studentId: MANAGER, goal: "x" }],
      ["POST", "manager/feedback/some-id/status", { status: "ARCHIVED" }],
    ];

    for (const token of ["student", "moderator"]) {
      for (const [method, path, body] of [...adminOnly, ...leadershipOnly]) {
        const refused = await call(method, path, token, body);

        assert.equal(refused.status, 403, `${token} ${method} ${path}`);
        assert.equal(refused.body.error.code, "FORBIDDEN", `${token} ${method} ${path}`);
      }

      // Their own things are theirs: past the permission check, and then the database is away.
      for (const path of [`users/${STUDENT}/progress`, `manager/feedback/${STUDENT}`, `manager/feedback/${STUDENT}/history`]) {
        const own = token === "student" ? await call("GET", path, token) : null;

        if (own) {
          assert.equal(own.status, 503, `${token} ${path}`);
        }
      }

      // Pushing or pulling by hand is for administrators; the automatic sync is not.
      const manual = await call("GET", `incidents/${STUDENT}`, token, undefined, { "X-DevLife-Sync-Intent": "manual" });

      assert.equal(manual.status, 403, `${token} manual sync`);
    }

    // A manager follows the collaborators, but does not manage accounts nor the platform.
    for (const [method, path, body] of adminOnly) {
      const refused = await call(method, path, "manager", body);

      assert.equal(refused.status, 403, `manager ${method} ${path}`);
      assert.equal(refused.body.error.code, "FORBIDDEN", `manager ${method} ${path}`);
    }

    for (const [method, path, body] of leadershipOnly.slice(0, 4)) {
      assert.equal((await call(method, path, "manager", body)).status, 503, `manager ${method} ${path}`);
    }

    // An administrator passes every one of those checks (and then meets the unreachable database).
    for (const [method, path, body] of [["GET", "users"], ["GET", "platform/analytics"], ["GET", "manager/students"]]) {
      assert.equal((await call(method, path, "admin", body)).status, 503, `admin ${method} ${path}`);
    }

    // The role matrix needs no database: what the server tells the Roles page is what it enforces.
    const matrix = await call("GET", "platform/roles", "admin");

    assert.equal(matrix.status, 200);
    assert.deepEqual(matrix.body.roles.STUDENT, ["learning:use", "system:auto-sync", "device:view-own", "device:rename-own", "audit:view-own"]);
    assert.deepEqual(matrix.body.roles.MODERATOR, matrix.body.roles.STUDENT);
    assert.deepEqual(matrix.body.roles.MANAGER, [...matrix.body.roles.STUDENT, "leadership:view"]);
    assert.ok(matrix.body.roles.ADMIN.includes("user:manage"));
    assert.ok(!matrix.body.roles.MANAGER.includes("user:manage"));

    // No session and an unknown one are refused before any permission is looked at.
    assert.equal((await call("GET", "users")).status, 401);
    assert.equal((await call("GET", "users", "nobody")).status, 401);
  } finally {
    server?.kill();
    rmSync(workdir, { recursive: true, force: true });
  }
});

// The data rules agree with the Roles page: only administrators change accounts and roles, administrators and managers
// read the team's data, and the moderator is not mentioned as a privileged role anywhere.
test("firestore.rules gives account management to administrators only and nothing privileged to the moderator", () => {
  const rules = readFileSync(join(repoRoot, "frontend", "firestore.rules"), "utf8");
  const body = (name) => new RegExp(`function ${name}\\(\\) \\{\\s*return ([^;]+);`).exec(rules)?.[1].trim();

  assert.equal(body("isAdmin"), "roleIs('ADMIN')");
  assert.equal(body("isLeader"), "roleIs('ADMIN') || roleIs('MANAGER')");
  assert.ok(!rules.includes("roleIs('MODERATOR')"), "no rule grants anything to the moderator");
  assert.ok(/allow update: if isAdmin\(\)\s*&& request\.auth\.uid != uid/.test(rules), "an administrator changes somebody else's account, never their own");
  assert.ok(/allow delete: if false;/.test(rules), "accounts are never deleted");
});
