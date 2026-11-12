import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { RUNTIME_LOG } from "./config.mjs";

// npm run devlife:doctor: um diagnóstico que não inicia nada. Responde "o processo da ponte está vivo? a porta
// escuta? o HTTP responde? o banco responde?" e, quando as respostas se contradizem, chama pelo nome:
// BRIDGE PARTIAL FAILURE (processo vivo, HTTP morto).

const BRIDGE_CLASS = "com.devlife.persistence.StorageServerRunner";

// Processos da ponte, lidos de /proc (Linux) com ps como alternativa.
export function findBridgeProcesses() {
  const found = [];

  if (existsSync("/proc/self/cmdline")) {
    for (const entry of readdirSync("/proc")) {
      if (!/^\d+$/.test(entry)) {
        continue;
      }

      try {
        const args = readFileSync(`/proc/${entry}/cmdline`, "utf8").split("\0").filter(Boolean);

        if (args.includes(BRIDGE_CLASS)) {
          found.push({ pid: Number(entry), startedAt: statSync(`/proc/${entry}`).ctimeMs });
        }
      } catch {
        // O processo terminou durante a leitura.
      }
    }

    return found;
  }

  try {
    const output = execFileSync("ps", ["-eo", "pid=,etimes=,args="], { encoding: "utf8" });

    for (const line of output.split("\n")) {
      const match = line.trim().match(/^(\d+)\s+(\d+)\s+(.*)$/);

      if (match && match[3].includes(BRIDGE_CLASS) && !match[3].includes("ps -eo")) {
        found.push({ pid: Number(match[1]), startedAt: Date.now() - Number(match[2]) * 1000 });
      }
    }
  } catch {
    // Sem ps: a lista fica vazia.
  }

  return found;
}

// Quem escuta a porta, segundo o kernel (precisa do ss; sem ele, devolve null e o doctor usa só o connect).
export function listenerOf(port) {
  try {
    const output = execFileSync("ss", ["-ltnpH", `sport = :${port}`], { encoding: "utf8", timeout: 3000 });
    const pids = [...output.matchAll(/pid=(\d+)/g)].map((m) => Number(m[1]));

    return { listening: output.trim().length > 0, pids };
  } catch {
    return null;
  }
}

export function uptime(startedAt) {
  const seconds = Math.max(0, Math.round((Date.now() - startedAt) / 1000));
  const parts = [[Math.floor(seconds / 3600), "h"], [Math.floor(seconds / 60) % 60, "min"], [seconds % 60, "s"]]
    .filter(([value], index) => value > 0 || index === 2);

  return parts.map(([value, unit]) => `${value}${unit}`).join(" ");
}

// GET /api/health medido: devolve tempo e, se falhou, o tipo de falha.
export async function probeHealth(baseUrl, timeoutMs = 4000) {
  const began = Date.now();

  try {
    const response = await fetch(`${baseUrl}/api/health`, { signal: AbortSignal.timeout(timeoutMs) });
    const body = await response.json().catch(() => null);

    return { reachable: response.status === 200 && Boolean(body?.status), status: response.status, body, ms: Date.now() - began };
  } catch (error) {
    const timeout = error?.name === "TimeoutError" || error?.name === "AbortError";
    const refused = error?.cause?.code === "ECONNREFUSED";

    return {
      reachable: false,
      ms: Date.now() - began,
      failure: timeout ? `sem resposta em ${timeoutMs / 1000}s` : refused ? "conexão recusada" : (error?.cause?.code ?? error?.message ?? "erro"),
    };
  }
}

export function recentPartialFailures(limit = 3) {
  if (!existsSync(RUNTIME_LOG)) {
    return [];
  }

  return readFileSync(RUNTIME_LOG, "utf8").split("\n")
    .filter((line) => line.includes("BRIDGE PARTIAL FAILURE") || line.includes("bridge-terminate") || line.includes("http-restart"))
    .slice(-limit);
}

// Junta tudo num veredito. `accepts` = a porta aceita conexões; `health` = resultado de probeHealth.
export function verdict({ pids, accepts, health, databaseUp }) {
  if (health.reachable) {
    return databaseUp === false ? "DEGRADED" : "HEALTHY";
  }

  if (pids.length > 0 && accepts) {
    return "PARTIAL FAILURE";
  }

  if (pids.length > 0) {
    return "STARTING OR PORT NOT BOUND";
  }

  return accepts ? "PORT TAKEN" : "DOWN";
}
