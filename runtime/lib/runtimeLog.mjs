import { appendFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { RUNTIME_LOG } from "./config.mjs";

// logs/runtime.log, from the launcher's side. Same format the bridge writes
// (com.devlife.runtime.RuntimeLog), so the file reads as one story:
//
//   2026-11-12T12:31:07.123Z INFO  launcher  startup              npm run devlife
export function logEvent(level, event, message) {
  const line = `${new Date().toISOString()} ${level.padEnd(5)} ${"launcher".padEnd(8)} ${event.padEnd(20)} ${String(message).replace(/\s*\r?\n\s*/g, " ")}\n`;

  try {
    mkdirSync(path.dirname(RUNTIME_LOG), { recursive: true });
    appendFileSync(RUNTIME_LOG, line);
  } catch {
    // The log is a help, not a dependency.
  }
}
