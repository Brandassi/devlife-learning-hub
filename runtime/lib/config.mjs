import { existsSync, readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Where things are and which ports the platform uses.
//
// MySQL's address and credentials come from the environment, or from
// ~/.config/devlife/.env, which is loaded automatically (a variable already set in
// the environment wins over the file). The children the launcher starts (the
// bridge, the checks) inherit them. The bridge's port is read the way the bridge
// reads it (DEVLIFE_API_PORT, then config/storage.properties), so the launcher and
// the bridge never disagree.

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
export const FRONTEND_DIR = path.join(ROOT, "frontend");
export const LOGS_DIR = path.join(ROOT, "logs");
export const RUNTIME_LOG = path.resolve(ROOT, process.env.DEVLIFE_RUNTIME_LOG || path.join("logs", "runtime.log"));
export const CLASSPATH_FILE = path.join(ROOT, "target", "devlife.classpath");
export const BUILD_STAMP = path.join(ROOT, "target", ".devlife-build");

export const ENV_FILE = process.env.DEVLIFE_ENV_FILE || path.join(os.homedir(), ".config", "devlife", ".env");
export const ENV_FILE_LABEL = process.env.DEVLIFE_ENV_FILE ? ENV_FILE : "~/.config/devlife/.env";

export const CANONICAL_FRONTEND_PORT = 5173;

export const REQUIRED_VARIABLES = [
  "DEVLIFE_MYSQL_HOST",
  "DEVLIFE_MYSQL_PORT",
  "DEVLIFE_MYSQL_DATABASE",
  "DEVLIFE_MYSQL_USER",
  "DEVLIFE_MYSQL_PASSWORD",
];

// KEY=value lines; blank lines and # comments are ignored, "export " and one pair
// of quotes around the value are allowed.
export function parseEnv(text) {
  const values = {};

  for (const line of text.split(/\r?\n/)) {
    const match = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);

    if (!match || line.trim().startsWith("#")) {
      continue;
    }

    let value = match[2];

    if (value.length >= 2 && (value[0] === '"' || value[0] === "'") && value.at(-1) === value[0]) {
      value = value.slice(1, -1);
    }

    values[match[1]] = value;
  }

  return values;
}

// Puts the file's variables in this process's environment, without overriding
// what is already there. Returns whether the file exists and what it set.
export function loadEnvFile() {
  if (!existsSync(ENV_FILE)) {
    return { found: false, set: [] };
  }

  const set = [];

  for (const [key, value] of Object.entries(parseEnv(readFileSync(ENV_FILE, "utf8")))) {
    if (process.env[key] === undefined) {
      process.env[key] = value;
      set.push(key);
    }
  }

  return { found: true, set };
}

// Each required variable and whether it has a (non-empty) value.
export function checkVariables() {
  return REQUIRED_VARIABLES.map((name) => ({ name, found: (process.env[name] ?? "").trim() !== "" }));
}

function properties(file) {
  const values = {};

  if (!existsSync(file)) {
    return values;
  }

  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const text = line.trim();
    const at = text.indexOf("=");

    if (text === "" || text.startsWith("#") || at < 0) {
      continue;
    }

    values[text.slice(0, at).trim()] = text.slice(at + 1).trim();
  }

  return values;
}

function setting(file, key, fallback) {
  const variable = process.env[`DEVLIFE_${key.toUpperCase().replace(/\./g, "_")}`];

  return variable !== undefined ? variable : (file[key] ?? fallback);
}

export function loadConfig() {
  const file = properties(path.join(ROOT, "config", "storage.properties"));
  const frontendPort = Number(process.env.DEVLIFE_FRONTEND_PORT || CANONICAL_FRONTEND_PORT);

  return {
    mode: setting(file, "storage.mode", "local"),
    mysql: {
      host: setting(file, "mysql.host", "localhost"),
      port: Number(setting(file, "mysql.port", "3306")),
      database: setting(file, "mysql.database", "devlife"),
      user: setting(file, "mysql.user", "devlife"),
    },
    apiPort: Number(setting(file, "api.port", "8787")),
    frontendPort,
  };
}

// What the frontend was told about the bridge, if it was told anything.
export function frontendSettings() {
  return properties(path.join(FRONTEND_DIR, ".env.local"));
}
