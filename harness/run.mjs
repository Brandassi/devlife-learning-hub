#!/usr/bin/env node
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { bootstrapAdmin, registerStudent } from "./lib/api.mjs";
import { API_PORT, HARNESS_DIR, MYSQL_PORT, harnessPaths, startBridge, startMysql } from "./lib/stack.mjs";

// The multi-device harness (Sprint 23, S0). It starts its OWN MySQL (port 3399) and bridge (port 8795), runs
// scenarios against them, and stops both. It never touches the real platform.
//
//   node harness/run.mjs                    every scenario
//   node harness/run.mjs baseline           the regression baseline only (Sprint 21 - 22.3 guarantees)
//   node harness/run.mjs protocol           the sync protocol (sync model v3) spoken directly to the bridge
//   node harness/run.mjs conflicts          conflict detection, resolution, diagnostics and history (Sprint 25)
//   node harness/run.mjs events             the learning event store: schema, ingest, idempotency, isolation, summary (Sprint 26)
//   node harness/run.mjs multidevice        the multi-device user story with the real browser engine
//   node harness/run.mjs --only "text"      scenarios whose name contains the text
//
// Result per scenario: PASS, FAIL (a regression: exit code 1), TODO (fails today, as expected, because Sprint 23
// has not built it yet) or TODO-NOW-PASSING (the feature works: remove its `todo` flag).

const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const only = args.includes("--only") ? args[args.indexOf("--only") + 1] : null;
const groups = args.filter((arg) => ["baseline", "protocol", "conflicts", "events", "multidevice"].includes(arg));
const wanted = groups.length > 0 ? groups : ["baseline", "protocol", "conflicts", "events", "multidevice"];
const colour = process.stdout.isTTY && !process.env.NO_COLOR;
const paint = (code) => (text) => (colour ? `\u001b[${code}m${text}\u001b[0m` : text);
const green = paint("32");
const red = paint("31");
const yellow = paint("33");
const dim = paint("2");

// Lessons the baseline does not already count as studied ("estudado" lessons are seeded as COMPLETED on every
// fresh device), so studying one of these is a real change.
const concepts = JSON.parse(readFileSync(path.join(here, "..", "frontend", "src", "generated", "concepts.json"), "utf8"))
  .filter((concept) => concept.status === "proximo")
  .map((concept) => concept.id);

let mysql = null;
let bridge = null;
const open = new Set();
const stack = { get bridge() { return bridge; }, set bridge(value) { bridge = value; } };

async function cleanup() {
  for (const device of open) {
    await device.close().catch(() => undefined);
  }

  open.clear();
  await bridge?.stop().catch(() => undefined);
  await mysql?.stop().catch(() => undefined);
}

process.on("SIGINT", () => void cleanup().finally(() => process.exit(130)));
process.on("SIGTERM", () => void cleanup().finally(() => process.exit(143)));

const results = [];

try {
  console.log(dim(`Scratch MySQL :${MYSQL_PORT}, bridge :${API_PORT}, data in ${HARNESS_DIR}`));
  mysql = await startMysql({ fresh: true });
  bridge = await startBridge();
  console.log(dim(`Stack up (MySQL pid ${mysql.pid}, bridge pid ${bridge.pid}).\n`));

  const admin = await bootstrapAdmin();

  for (const group of wanted) {
    const { scenarios } = await import(`./scenarios/${group}.mjs`);

    console.log(`${group}\n`);

    for (const scenario of scenarios) {
      if (only && !scenario.name.includes(only)) {
        continue;
      }

      const context = {
        admin,
        student: await registerStudent("student"),
        other: await registerStudent("other"),
        concepts,
        stack,
        track: (value) => { open.add(value.device ?? value); return value; },
      };
      const began = Date.now();
      let outcome = "PASS";
      let error = null;

      try {
        await scenario.run(context);
      } catch (failure) {
        outcome = "FAIL";
        error = failure;
      }

      for (const device of open) {
        await device.close().catch(() => undefined);
      }

      open.clear();

      if (scenario.todo) {
        outcome = outcome === "FAIL" ? "TODO" : "TODO-NOW-PASSING";
      }

      const seconds = ((Date.now() - began) / 1000).toFixed(1);
      const label = outcome === "PASS" ? green("PASS") : outcome === "FAIL" ? red("FAIL") : outcome === "TODO" ? yellow("TODO") : green("TODO-NOW-PASSING");

      console.log(`  ${label}  ${scenario.name} ${dim(`(${seconds}s)`)}`);

      if (outcome === "FAIL") {
        console.log(red(`        ${String(error?.message ?? error).split("\n").filter(Boolean).slice(0, 4).join(" | ")}`));
      } else if (outcome === "TODO") {
        console.log(dim(`        expected today: ${scenario.todo}`));
        console.log(dim(`        observed: ${String(error?.message ?? error).split("\n").filter(Boolean).slice(0, 4).join(" | ")}`));
      }

      results.push({ group, name: scenario.name, area: scenario.area, outcome, seconds: Number(seconds), todo: scenario.todo ?? null, detail: error ? String(error.message).split("\n")[0] : null });
    }

    console.log("");
  }
} catch (error) {
  console.error(red(`The harness itself failed: ${error?.stack ?? error}`));
  results.push({ outcome: "FAIL", name: "harness", detail: String(error?.message ?? error) });
} finally {
  await cleanup();
}

const count = (outcome) => results.filter((entry) => entry.outcome === outcome).length;

console.log(`${green(`${count("PASS")} passed`)}, ${count("FAIL") ? red(`${count("FAIL")} failed`) : "0 failed"}, ${yellow(`${count("TODO")} todo (expected failures)`)}${count("TODO-NOW-PASSING") ? `, ${green(`${count("TODO-NOW-PASSING")} todo now passing`)}` : ""}`);
writeFileSync(path.join(HARNESS_DIR, "last-run.json"), JSON.stringify({ at: new Date().toISOString(), results }, null, 2));
console.log(dim(`Report: ${path.join(HARNESS_DIR, "last-run.json")} · bridge log: ${harnessPaths.bridgeLog}`));
process.exit(count("FAIL") > 0 ? 1 : 0);
