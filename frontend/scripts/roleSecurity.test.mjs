import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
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
    assert.ok(lines.filter((line) => line.startsWith("PASS")).length >= 20, "the probe checked the rules");
  } finally {
    rmSync(workdir, { recursive: true, force: true });
  }
});
