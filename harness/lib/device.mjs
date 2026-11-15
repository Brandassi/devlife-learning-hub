import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { API_URL } from "./stack.mjs";

const CHILD = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "device-child.mjs");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// A simulated device (see device-child.mjs). Every method is a command to the child process.
export class Device {
  constructor(name, child) {
    this.name = name;
    this.child = child;
    this.nextId = 1;
    this.waiting = new Map();
    this.output = "";
    this.stderr = "";

    child.stdout.on("data", (chunk) => this.#onData(chunk));
    child.stderr.on("data", (chunk) => { this.stderr += chunk; });
  }

  static async open(name, { storage = {}, userAgent } = {}) {
    const child = spawn("node", [CHILD, JSON.stringify({ apiUrl: API_URL, storage, userAgent })], { stdio: ["pipe", "pipe", "pipe"] });
    const device = new Device(name, child);

    await new Promise((resolve, reject) => {
      device.waiting.set("ready", { resolve, reject });
      child.once("exit", (code) => reject(new Error(`${name} exited early (${code}): ${device.stderr}`)));
    });

    return device;
  }

  #onData(chunk) {
    this.output += chunk;

    let newline;

    while ((newline = this.output.indexOf("\n")) >= 0) {
      const line = this.output.slice(0, newline);

      this.output = this.output.slice(newline + 1);

      try {
        const message = JSON.parse(line);
        const key = message.ready ? "ready" : message.id;
        const pending = this.waiting.get(key);

        if (pending) {
          this.waiting.delete(key);
          message.ok === false ? pending.reject(new Error(`${this.name}: ${message.error}`)) : pending.resolve(message.result);
        }
      } catch {
        // Not a protocol line: ignore.
      }
    }
  }

  call(cmd, args = {}, timeoutMs = 60_000) {
    const id = this.nextId++;

    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.waiting.delete(id); reject(new Error(`${this.name}: ${cmd} timed out`)); }, timeoutMs);

      this.waiting.set(id, { resolve: (value) => { clearTimeout(timer); resolve(value); }, reject: (error) => { clearTimeout(timer); reject(error); } });
      this.child.stdin.write(`${JSON.stringify({ id, cmd, args })}\n`);
    });
  }

  login(user, deviceId, deviceName) { return this.call("login", { identifier: user.username, password: user.password, deviceId, deviceName }); }
  start() { return this.call("start"); }
  study(conceptId, percent) { return this.call("study", { conceptId, percent }); }
  note(conceptId, text) { return this.call("note", { conceptId, text }); }
  readNote(conceptId) { return this.call("readNote", { conceptId }); }
  progress() { return this.call("progress"); }
  snapshot() { return this.call("snapshot"); }
  status() { return this.call("status"); }
  concepts(count) { return this.call("concepts", { count }); }
  dumpStorage() { return this.call("dumpStorage"); }
  setOnline(online) { return this.call("setOnline", { online }); }
  openConflicts() { return this.call("openConflicts"); }
  resolveConflict(key, pick, value) { return this.call("resolveConflict", { key, pick, value }); }
  forceFullSync() { return this.call("forceFullSync"); }
  syncDiagnostics() { return this.call("syncDiagnostics"); }
  submitExercise() { return this.call("submitExercise"); }
  completeReview(conceptId, correct, total) { return this.call("completeReview", { conceptId, correct, total }); }
  recordEvent(input) { return this.call("recordEvent", input); }
  flushEvents() { return this.call("flushEvents"); }
  eventStats() { return this.call("eventStats"); }
  setNetwork(up) { return this.call("setNetwork", { up }); }

  // Polls until `read` returns something truthy, or the time is up: { ok, value, waitedMs }.
  async eventually(read, { timeoutMs = 30_000, everyMs = 500 } = {}) {
    const began = Date.now();
    let value;

    while (Date.now() - began < timeoutMs) {
      value = await read(this);

      if (value) {
        return { ok: true, value, waitedMs: Date.now() - began };
      }

      await sleep(everyMs);
    }

    return { ok: false, value, waitedMs: Date.now() - began };
  }

  async close() {
    try {
      await this.call("stop", {}, 5000);
    } catch {
      // Already gone.
    }

    this.child.kill("SIGKILL");
  }
}
