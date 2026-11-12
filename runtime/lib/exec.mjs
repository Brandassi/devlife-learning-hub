import { spawn, spawnSync } from "node:child_process";
import { ROOT } from "./config.mjs";

// Rodar programas: com espera (run) e sem travar o launcher (runAsync), para o relógio de
// progresso continuar avisando enquanto o Maven ou o npm trabalham.

export function run(command, args, options = {}) {
  return spawnSync(command, args, { cwd: ROOT, encoding: "utf8", ...options });
}

export function runAsync(command, args, options = {}) {
  return new Promise((resolve) => {
    const child = spawn(command, args, { cwd: ROOT, ...options });
    let stdout = "";
    let stderr = "";
    const timer = options.timeout ? setTimeout(() => child.kill("SIGKILL"), options.timeout) : null;

    child.stdout?.on("data", (chunk) => { stdout += chunk; });
    child.stderr?.on("data", (chunk) => { stderr += chunk; });
    child.on("error", (error) => {
      clearTimeout(timer);
      resolve({ status: 1, stdout, stderr: `${stderr}${error.message}` });
    });
    child.on("close", (status) => {
      clearTimeout(timer);
      resolve({ status: status ?? 1, stdout, stderr });
    });
  });
}

export function tail(text, lines = 12) {
  return text.trim().split(/\r?\n/).filter((line) => !line.startsWith("WARNING:")).slice(-lines).join("\n");
}
