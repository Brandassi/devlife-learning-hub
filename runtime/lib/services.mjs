import { spawn } from "node:child_process";
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, writeSync } from "node:fs";
import net from "node:net";
import path from "node:path";
import { FRONTEND_DIR, LOGS_DIR, ROOT } from "./config.mjs";
import { run, runAsync, tail } from "./exec.mjs";
import { diagnoseJavaFailure, javaArgs } from "./java.mjs";
import { withProgress } from "./progress.mjs";

export { tail };

// Everything the launcher does to the machine: HTTP questions, ports, building,
// starting and stopping processes. No decisions here, no printing.

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function fetchJson(url, timeoutMs = 4000) {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });

    return { status: response.status, body: await response.json() };
  } catch {
    return null;
  }
}

export async function fetchText(url, timeoutMs = 4000) {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });

    return { status: response.status, text: await response.text() };
  } catch {
    return null;
  }
}

export function bridgeUrl(config) {
  return `http://127.0.0.1:${config.apiPort}`;
}

export function frontendUrl(config) {
  return `http://localhost:${config.frontendPort}`;
}

export const getHealth = async (config) => (await fetchJson(`${bridgeUrl(config)}/api/health`))?.body ?? null;

// Is something accepting connections on the port, on this machine?
export function portInUse(port) {
  return new Promise((resolve) => {
    const socket = net.connect({ port, host: "127.0.0.1" });

    socket.once("connect", () => {
      socket.destroy();
      resolve(true);
    });
    socket.once("error", () => resolve(false));
    socket.setTimeout(1500, () => {
      socket.destroy();
      resolve(false);
    });
  });
}

// Is the dev server of the DevLife frontend answering on this address?
export async function frontendAnswers(config) {
  for (const host of [`localhost`, `127.0.0.1`, `[::1]`]) {
    const page = await fetchText(`http://${host}:${config.frontendPort}/`, 2500);

    if (page && page.status === 200 && page.text.includes("/src/main.tsx")) {
      return true;
    }
  }

  return false;
}

export async function waitFor(check, timeoutMs, everyMs = 400, aborted = () => false) {
  const until = Date.now() + timeoutMs;

  while (Date.now() < until) {
    if (aborted()) {
      return false;
    }

    if (await check()) {
      return true;
    }

    await sleep(everyMs);
  }

  return false;
}

// Tools ----------------------------------------------------------------------------------

export function toolVersion(command, args = ["--version"]) {
  const result = run(command, args);

  if (result.error || result.status !== 0) {
    return null;
  }

  return `${result.stdout}${result.stderr}`.trim();
}

export function javaMajor() {
  const text = toolVersion("java", ["-version"]);
  const match = text?.match(/version "(\d+)/);

  return match ? Number(match[1]) : null;
}

export function requiredJava() {
  try {
    const pom = readFileSync(path.join(ROOT, "pom.xml"), "utf8");

    return Number(pom.match(/<maven\.compiler\.release>(\d+)</)?.[1] ?? 17);
  } catch {
    return 17;
  }
}

export async function installFrontendDependencies() {
  const result = await withProgress({
    start: "Instalando as dependências do frontend (primeira execução)...",
    ticks: ["Ainda instalando...", "Aguardando npm...", ["Instalação em andamento.", "As dependências vêm do registro do npm: depende da sua rede."]],
    still: "Instalação em andamento...",
    done: (outcome) => (outcome.status === 0 ? "Dependências do frontend instaladas" : null),
  }, () => runAsync(npm(), ["install", "--no-audit", "--no-fund"], { cwd: FRONTEND_DIR }));

  return result.status === 0 ? null : tail(result.stdout + result.stderr);
}

const npm = () => (process.platform === "win32" ? "npm.cmd" : "npm");

// As verificações de MySQL, rodadas pelo código da própria ponte (Java) para usarem o mesmo
// driver, URL, credenciais e, principalmente, o MESMO classpath da ponte (javaArgs). Um
// objeto JSON por passo.
export function runPreflight() {
  const result = run("java", javaArgs("com.devlife.runtime.PreflightRunner"), { timeout: 60_000 });
  const steps = [];

  for (const line of (result.stdout ?? "").split(/\r?\n/)) {
    try {
      steps.push(JSON.parse(line));
    } catch {
      // Não é um passo: uma linha solta da JVM.
    }
  }

  const output = `${result.stdout ?? ""}\n${result.stderr ?? ""}`;

  return {
    steps,
    crashed: steps.length === 0 ? tail(output) : null,
    classFailure: steps.length === 0 ? diagnoseJavaFailure(output) : null,
  };
}

export async function runMigration() {
  return withProgress({
    start: "Aplicando o schema e a propriedade dos dados...",
    ticks: ["Ainda migrando...", "Aguardando MySQL...", ["Migração em andamento.", "Nenhuma linha é apagada: se for interrompida, rode de novo."]],
    still: "Migração em andamento...",
  }, () => runAsync("java", javaArgs("com.devlife.persistence.StorageServerRunner", "--init-schema"), { timeout: 600_000 }));
}

// Processes ------------------------------------------------------------------------------

// A child the launcher owns: started in its own process group (so stopping it
// stops what it started), its output in logs/<name>.log.
export function startProcess(name, command, args, options = {}) {
  mkdirSync(LOGS_DIR, { recursive: true });

  const file = path.join(LOGS_DIR, `${name}.log`);
  const output = openSync(file, "a");

  writeSync(output, `\n--- ${new Date().toISOString()} ${command} ${args.join(" ")}\n`);

  const child = spawn(command, args, {
    cwd: ROOT,
    stdio: ["ignore", output, output],
    detached: process.platform !== "win32",
    ...options,
  });

  closeSync(output);

  const handle = { name, child, file, exited: false, exitCode: null };

  child.on("exit", (code, signal) => {
    handle.exited = true;
    handle.exitCode = code ?? signal;
  });
  child.on("error", () => {
    handle.exited = true;
    handle.exitCode = "spawn-error";
  });

  return handle;
}

export function startBridge() {
  return startProcess("bridge", "java", javaArgs("com.devlife.persistence.StorageServerRunner"));
}

export function startFrontend(config) {
  const args = ["run", "dev"];

  if (config.frontendPort !== 5173) {
    args.push("--", "--port", String(config.frontendPort));
  }

  return startProcess("frontend", npm(), args, { cwd: FRONTEND_DIR });
}

export function stopProcess(handle, graceMs = 5000) {
  if (!handle || handle.exited) {
    return Promise.resolve();
  }

  const signal = (name) => {
    try {
      if (process.platform === "win32") {
        handle.child.kill(name);
      } else {
        process.kill(-handle.child.pid, name);
      }
    } catch {
      // Already gone.
    }
  };

  return new Promise((resolve) => {
    const timer = setTimeout(() => signal("SIGKILL"), graceMs);

    handle.child.once("exit", () => {
      clearTimeout(timer);
      resolve();
    });
    signal("SIGTERM");
  });
}

export function lastLines(file, lines = 8) {
  try {
    return tail(readFileSync(file, "utf8"), lines);
  } catch {
    return "";
  }
}
