import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, openSync, readFileSync, rmSync } from "node:fs";
import net from "node:net";
import path from "node:path";
import { ROOT } from "../../runtime/lib/config.mjs";
import { javaArgs, resolveClasspath } from "../../runtime/lib/java.mjs";

// The scratch stack of the multi-device harness: its own MySQL, its own bridge, its own ports.
// It never touches the real platform (MySQL 3306, bridge 8787, frontend 5173): different ports, a different
// data directory and a different runtime log. Everything it starts, it stops.

export const HARNESS_DIR = process.env.DEVLIFE_HARNESS_DIR || "/tmp/devlife-harness";
export const MYSQL_PORT = Number(process.env.DEVLIFE_HARNESS_MYSQL_PORT || 3399);
export const API_PORT = Number(process.env.DEVLIFE_HARNESS_API_PORT || 8795);
export const API_URL = `http://127.0.0.1:${API_PORT}`;

const DATABASE = "devlife_harness";
const USER = "devlife";
const PASSWORD = "harness-pw";
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const paths = {
  data: path.join(HARNESS_DIR, "mysql", "data"),
  socket: path.join(HARNESS_DIR, "mysql", "mysql.sock"),
  pid: path.join(HARNESS_DIR, "mysql", "mysql.pid"),
  mysqlLog: path.join(HARNESS_DIR, "mysql.log"),
  bridgeLog: path.join(HARNESS_DIR, "bridge.log"),
  runtimeLog: path.join(HARNESS_DIR, "runtime.log"),
};

export const harnessPaths = paths;

function portOpen(port) {
  return new Promise((resolve) => {
    const socket = net.connect({ port, host: "127.0.0.1" });

    socket.once("connect", () => { socket.destroy(); resolve(true); });
    socket.once("error", () => resolve(false));
  });
}

async function waitUntil(check, timeoutMs, label) {
  const until = Date.now() + timeoutMs;

  while (Date.now() < until) {
    if (await check()) {
      return;
    }

    await sleep(300);
  }

  throw new Error(`Timed out waiting for ${label}.`);
}

const rootSql = (sql) => spawnSync("mysql", ["-S", paths.socket, "-uroot", "-e", sql], { encoding: "utf8" });

// Runs SQL as the application user, for assertions and fault injection.
export function sql(statement) {
  const result = spawnSync("mysql", ["-S", paths.socket, "-uroot", "-N", "-B", DATABASE, "-e", statement], { encoding: "utf8" });

  if (result.status !== 0) {
    throw new Error(`SQL failed: ${result.stderr.trim()}\n${statement}`);
  }

  return result.stdout.trim().split("\n").filter(Boolean).map((line) => line.split("\t"));
}

export async function startMysql({ fresh = true } = {}) {
  if (await portOpen(MYSQL_PORT)) {
    throw new Error(`Port ${MYSQL_PORT} is already in use; the harness will not touch it. Set DEVLIFE_HARNESS_MYSQL_PORT.`);
  }

  if (fresh) {
    rmSync(path.join(HARNESS_DIR, "mysql"), { recursive: true, force: true });
  }

  mkdirSync(path.join(HARNESS_DIR, "mysql"), { recursive: true });

  if (!existsSync(paths.data)) {
    const init = spawnSync("mysqld", ["--no-defaults", "--initialize-insecure", `--datadir=${paths.data}`], { encoding: "utf8" });

    if (init.status !== 0) {
      throw new Error(`mysqld --initialize-insecure failed: ${init.stderr}`);
    }
  }

  const log = openSync(paths.mysqlLog, "a");
  const child = spawn("mysqld", [
    "--no-defaults", `--datadir=${paths.data}`, `--port=${MYSQL_PORT}`, "--bind-address=127.0.0.1",
    `--socket=${paths.socket}`, "--mysqlx=OFF", `--pid-file=${paths.pid}`,
  ], { stdio: ["ignore", log, log] });

  await waitUntil(() => spawnSync("mysqladmin", ["-S", paths.socket, "-uroot", "ping"]).status === 0, 90_000, "scratch MySQL");

  if (fresh) {
    const created = rootSql(
      `CREATE DATABASE IF NOT EXISTS ${DATABASE}; CREATE USER IF NOT EXISTS '${USER}'@'%' IDENTIFIED BY '${PASSWORD}';`
      + ` CREATE USER IF NOT EXISTS '${USER}'@'localhost' IDENTIFIED BY '${PASSWORD}';`
      + ` GRANT ALL ON ${DATABASE}.* TO '${USER}'@'%'; GRANT ALL ON ${DATABASE}.* TO '${USER}'@'localhost';`,
    );

    if (created.status !== 0) {
      throw new Error(`Could not create the scratch database: ${created.stderr}`);
    }
  }

  return {
    pid: child.pid,
    stop: () => new Promise((resolve) => {
      if (child.exitCode !== null) {
        resolve();
        return;
      }

      child.once("exit", () => resolve());
      child.kill("SIGTERM");
      setTimeout(() => child.kill("SIGKILL"), 15_000).unref();
    }),
  };
}

export function bridgeEnvironment() {
  return {
    ...process.env,
    DEVLIFE_MYSQL_HOST: "127.0.0.1",
    DEVLIFE_MYSQL_PORT: String(MYSQL_PORT),
    DEVLIFE_MYSQL_DATABASE: DATABASE,
    DEVLIFE_MYSQL_USER: USER,
    DEVLIFE_MYSQL_PASSWORD: PASSWORD,
    DEVLIFE_API_PORT: String(API_PORT),
    DEVLIFE_STORAGE_MODE: "hybrid",
    DEVLIFE_RUNTIME_LOG: paths.runtimeLog,
  };
}

// The bridge runs on the SAME classpath the launcher resolves (runtime/lib/java.mjs), never one of its own.
export async function startBridge() {
  if (await portOpen(API_PORT)) {
    throw new Error(`Port ${API_PORT} is already in use; the harness will not touch it. Set DEVLIFE_HARNESS_API_PORT.`);
  }

  const resolved = await resolveClasspath();

  if (resolved.error) {
    throw new Error(`Cannot resolve the classpath: ${resolved.error}. Run mvn -o compile first.`);
  }

  const env = bridgeEnvironment();
  const schema = spawnSync("java", javaArgs("com.devlife.persistence.StorageServerRunner", "--init-schema"), { cwd: ROOT, env, encoding: "utf8" });

  if (schema.status !== 0) {
    throw new Error(`--init-schema failed: ${schema.stdout}\n${schema.stderr}`);
  }

  const log = openSync(paths.bridgeLog, "a");
  const child = spawn("java", javaArgs("com.devlife.persistence.StorageServerRunner"), { cwd: ROOT, env, stdio: ["ignore", log, log] });

  await waitUntil(async () => {
    try {
      return (await fetch(`${API_URL}/api/health`, { signal: AbortSignal.timeout(2000) })).status === 200;
    } catch {
      return false;
    }
  }, 60_000, "the harness bridge");

  return {
    pid: child.pid,
    kill: (signal = "SIGKILL") => child.kill(signal),
    exited: () => child.exitCode !== null || child.signalCode !== null,
    stop: () => new Promise((resolve) => {
      if (child.exitCode !== null || child.signalCode !== null) {
        resolve();
        return;
      }

      child.once("exit", () => resolve());
      child.kill("SIGTERM");
      setTimeout(() => child.kill("SIGKILL"), 8000).unref();
    }),
  };
}

// Brings the bridge back after a kill (fault injection) without re-initialising the schema.
export async function restartBridge(previous) {
  await previous.stop();

  return startBridge();
}

export function readRuntimeLog() {
  return existsSync(paths.runtimeLog) ? readFileSync(paths.runtimeLog, "utf8") : "";
}
