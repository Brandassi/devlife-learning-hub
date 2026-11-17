#!/usr/bin/env node
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import {
  ENV_FILE_LABEL, FRONTEND_DIR, RUNTIME_LOG, checkVariables, frontendSettings, loadConfig, loadEnvFile,
} from "./lib/config.mjs";
import { logEvent } from "./lib/runtimeLog.mjs";
import { withProgress } from "./lib/progress.mjs";
import {
  bridgeUrl, fetchJson, frontendAnswers, frontendUrl, getHealth, installFrontendDependencies,
  javaMajor, lastLines, portInUse, requiredJava, runMigration, runPreflight, sleep, startBridge, startFrontend,
  stopProcess, toolVersion, waitFor,
} from "./lib/services.mjs";
import { findBridgeProcesses, listenerOf, probeHealth, recentPartialFailures, uptime, verdict } from "./lib/doctor.mjs";
import { diagnoseJavaFailure, ensureCompiled, javaReady, printClasspath, resolveClasspath, verifyClasses } from "./lib/java.mjs";
import {
  ROWS, bold, dim, failure, green, note, notReady, planStages, ready, red, report, say, stage, step, variables,
  warn, yellow,
} from "./lib/ui.mjs";

// O DevLife Runtime: valida a plataforma, inicia o que ela precisa, confere se está
// saudável e só então diz que o DevLife está pronto. Veja docs/runtime.md.
//
//   npm run devlife            o pipeline inteiro: ambiente, MySQL, schema, ponte, APIs, frontend
//   npm run devlife:backend    o mesmo, sem o frontend
//   npm run devlife:frontend   só o frontend
//   npm run devlife:status     o que está rodando agora, sem iniciar nada
//   npm run devlife:doctor     PID, porta, escuta, health e banco da ponte; aponta BRIDGE PARTIAL FAILURE (--fix derruba)
//   npm run devlife:migrate    instala o schema e a propriedade dos dados (a correção de "migração necessária")

const COMMANDS = ["all", "backend", "frontend", "status", "doctor", "migrate"];
const command = process.argv[2] ?? "all";

if (!COMMANDS.includes(command)) {
  console.error(`Comando desconhecido '${command}'. Use um destes: ${COMMANDS.join(", ")}.`);
  process.exit(2);
}

// ~/.config/devlife/.env entra no ambiente antes de qualquer coisa; o que já estava no ambiente vence.
const envFile = loadEnvFile();
const config = loadConfig();
const wantsBackend = command === "all" || command === "backend";
const wantsFrontend = command === "all" || command === "frontend";
const results = {};
const owned = { bridge: null, frontend: null };
let stopping = false;

// Um passo que falhou: interrompe a inicialização e diz o que falhou, por quê e como corrigir.
class Abort extends Error {
  constructor(row, what, why, fix = []) {
    super(what);
    this.row = row;
    this.what = what;
    this.why = why;
    this.fix = fix;
  }
}

const fromHealth = (value) => (value === "UP" ? "OK" : (value ?? "DOWN"));
const rowOf = (row) => row;
const reportRows = ROWS.filter(([id]) => (id === "frontend" ? wantsFrontend : wantsBackend));

// Recompila do zero (mvn clean compile) e resolve o classpath de novo: `clean` apaga target/,
// inclusive o arquivo de dependências.
async function rebuild() {
  const built = await ensureCompiled({ force: true });

  return built.error ? built : resolveClasspath();
}

// O Java da ponte: compila se preciso, resolve o classpath UMA vez, mostra-o e confere que as
// classes carregam. Uma falha ao carregar recompila uma vez e confere de novo (o Language
// Server do VS Code e `mvn clean` também mexem em target/classes).
async function prepareJava() {
  let built = await ensureCompiled();

  if (built.error) {
    throw new Abort("bridge", "Não foi possível compilar a ponte Java", built.error,
      ["Corrija o erro acima, ou confira a rede (o primeiro download de dependências precisa dela)."]);
  }

  const classpath = await resolveClasspath();

  if (classpath.error) {
    throw new Abort("bridge", "Não foi possível resolver as dependências da ponte", classpath.error,
      ["Confira a rede (o primeiro download de dependências precisa dela) e rode de novo."]);
  }

  printClasspath();

  let check = verifyClasses();

  if (!check.ok) {
    warn(`Uma classe não carregou (${check.requested}); recompilando e conferindo de novo...`);
    logEvent("WARN", "class-load-failed", `${check.requested}; recompilando`);
    built = await rebuild();

    if (!built.error) {
      check = verifyClasses();
    }
  }

  if (!check.ok) {
    throw new Abort("bridge", `A classe ${check.requested} não pôde ser carregada`,
      `${check.explanation}${built.error ? `\n\nA recompilação também falhou:\n${built.error}` : ""}\n\nSaída da JVM:\n${check.output}`,
      ["Rode mvn compile na raiz do projeto e veja se ele termina sem erros.",
        "Se o Language Server do VS Code está reconstruindo o projeto, espere ele terminar e rode npm run devlife de novo."]);
  }

  step("Classes da ponte carregam", check.classes.map((name) => name.split(".").at(-1)).join(", "));
}

// [1] Ambiente ---------------------------------------------------------------------------------------

function validateVariables() {
  const checks = checkVariables();

  variables(checks);

  const missing = checks.filter((check) => !check.found).map((check) => check.name);

  if (missing.length > 0) {
    throw new Abort("env", "Variável obrigatória ausente.",
      `${missing.join(", ")} ${missing.length === 1 ? "não está definida" : "não estão definidas"} no ambiente nem em ${ENV_FILE_LABEL}${envFile.found ? "" : " (o arquivo não existe)"}.`,
      [`Configure: ${ENV_FILE_LABEL}`,
        "",
        "Formato:",
        "  DEVLIFE_MYSQL_HOST=127.0.0.1",
        "  DEVLIFE_MYSQL_PORT=3306",
        "  DEVLIFE_MYSQL_DATABASE=devlife",
        "  DEVLIFE_MYSQL_USER=devlife",
        "  DEVLIFE_MYSQL_PASSWORD=<sua senha>"]);
  }
}

async function validateEnvironment() {
  const reuse = { bridge: false, frontend: false };

  if (wantsBackend) {
    validateVariables();
  }

  const problems = [];

  if (Number(process.versions.node.split(".")[0]) < 18) {
    problems.push(`O Node.js 18 ou mais novo é necessário (este é o ${process.versions.node}).`);
  }

  if (wantsBackend) {
    const needed = requiredJava();
    const found = javaMajor();

    if (found === null) {
      problems.push(`O Java ${needed} ou mais novo não está instalado (o comando 'java' não foi encontrado).`);
    } else if (found < needed) {
      problems.push(`O Java ${needed} ou mais novo é necessário (encontrado: ${found}).`);
    }

    if (toolVersion("mvn", ["-v"]) === null) {
      problems.push("O Maven ('mvn') não foi encontrado no PATH.");
    }
  }

  if (problems.length > 0) {
    throw new Abort("env", "O ambiente não está pronto", problems.join("\n"),
      ["Instale o que falta e rode npm run devlife de novo."]);
  }

  if (wantsBackend && (await portInUse(config.apiPort))) {
    const health = await getHealth(config);

    if (health && typeof health.platformServices === "string") {
      reuse.bridge = true;
    } else {
      throw new Abort("bridge", `A porta ${config.apiPort} está ocupada`,
        `Algo escuta em 127.0.0.1:${config.apiPort} e não é a ponte Java do DevLife desta versão.`,
        [`Encerre o que usa a porta ${config.apiPort} (uma ponte antiga?) e rode npm run devlife de novo.`,
          "Ou escolha outra porta com DEVLIFE_API_PORT e VITE_STORAGE_API_URL."]);
    }
  }

  if (wantsFrontend && (await portInUse(config.frontendPort))) {
    if (await frontendAnswers(config)) {
      reuse.frontend = true;
    } else {
      throw new Abort("frontend", `A porta ${config.frontendPort} está ocupada`,
        `Algo escuta na porta ${config.frontendPort} e não é o frontend do DevLife.`,
        [`Encerre o que usa a porta ${config.frontendPort} e rode npm run devlife de novo.`]);
    }
  }

  if (wantsFrontend && !existsSync(path.join(FRONTEND_DIR, "node_modules"))) {
    const failed = await installFrontendDependencies();

    if (failed) {
      throw new Abort("frontend", "Não foi possível instalar as dependências do frontend", failed,
        ["Rode npm install em frontend/ e veja o erro."]);
    }
  }

  if (wantsBackend) {
    await prepareJava();
  }

  const url = frontendSettings().VITE_STORAGE_API_URL;

  if (wantsFrontend && url && !url.includes(`:${config.apiPort}`)) {
    warn(`frontend/.env.local aponta o navegador para ${url}, mas a ponte escuta na porta ${config.apiPort}.`);
  }

  step("Ambiente validado", `node ${process.versions.node}${wantsBackend ? `, java ${javaMajor()}` : ""}${envFile.found ? `, ${ENV_FILE_LABEL}` : ""}`);

  return reuse;
}

// [2] MySQL e [3] schema -----------------------------------------------------------------------------------

const PREFLIGHT_LABELS = {
  "storage-mode": "Modo de armazenamento validado",
  mysql: "Acesso ao MySQL validado",
  tables: "Tabelas obrigatórias validadas",
  "auth-schema": "Schema de autenticação validado",
  ownership: "Propriedade dos dados validada",
};

// Passo da validação -> linha do relatório.
const ROW_OF_STEP = { "storage-mode": "mysql", mysql: "mysql", tables: "tables", "auth-schema": "tables", ownership: "ownership" };

// Uma classe que não carrega é diagnosticada (classe pedida, classpath usado, estado de
// target/classes); recompila e tenta de novo uma vez antes de desistir.
async function preflight() {
  let outcome = runPreflight();

  if (outcome.classFailure) {
    warn(`Uma classe não carregou (${outcome.classFailure.requested}); recompilando e tentando de novo...`);
    logEvent("WARN", "class-load-failed", `${outcome.classFailure.requested} no PreflightRunner; recompilando`);

    const built = await rebuild();

    if (!built.error) {
      outcome = runPreflight();
    }
  }

  if (outcome.classFailure) {
    throw new Abort("mysql", `A classe ${outcome.classFailure.requested} não pôde ser carregada`,
      `${outcome.classFailure.explanation}\n\nSaída da JVM:\n${outcome.crashed}`,
      ["Rode mvn compile na raiz do projeto e veja se ele termina sem erros.", "Veja logs/runtime.log."]);
  }

  if (outcome.crashed) {
    throw new Abort("mysql", "A validação do MySQL não pôde rodar", outcome.crashed,
      ["Veja o erro acima e logs/runtime.log.", "Se mudou o código Java, rode mvn compile e tente de novo."]);
  }

  return outcome.steps;
}

// Um banco novo (inexistente ou sem nenhuma tabela do DevLife) não tem nada a perder: o
// schema é instalado na hora. Um banco com tabelas, mas incompleto ou antigo, NÃO é tocado:
// a migração é decisão sua (com backup).
async function installIfFresh(steps) {
  const fresh = steps.find((item) => !item.ok && (item.reason === "empty-database" || item.reason === "missing-database"));

  if (!fresh) {
    return steps;
  }

  warn(`${fresh.what}: é uma instalação nova, sem dados a perder. Instalando o schema pela primeira vez...`);
  logEvent("INFO", "fresh-install", fresh.what);

  const migration = await runMigration();

  if (migration.status !== 0) {
    throw new Abort("mysql", "Não foi possível instalar o schema no banco novo", `${migration.stderr || migration.stdout}`.trim(),
      ["O usuário do MySQL precisa poder criar o banco e as tabelas (ou defina DEVLIFE_MYSQL_ADMIN_USER e DEVLIFE_MYSQL_ADMIN_PASSWORD).",
        `Confira as credenciais em ${ENV_FILE_LABEL}.`]);
  }

  step("Schema instalado", "banco novo");

  return preflight();
}

async function validateMySqlAndSchema() {
  stage("Validando MySQL");

  const steps = await installIfFresh(await preflight());
  const mysqlSteps = steps.filter((item) => item.step === "storage-mode" || item.step === "mysql");
  const schemaSteps = steps.filter((item) => item.step !== "storage-mode" && item.step !== "mysql");

  const show = (list) => {
    for (const result of list) {
      if (!result.ok) {
        throw new Abort(ROW_OF_STEP[result.step], result.what, result.why, result.fix);
      }

      step(PREFLIGHT_LABELS[result.step], result.detail);

      if (result.step === "mysql" || result.step === "auth-schema" || result.step === "ownership") {
        results[ROW_OF_STEP[result.step]] = "OK";
      }
    }
  };

  show(mysqlSteps);

  stage("Validando schema");
  show(schemaSteps);
}

// [4] a ponte, [5] as APIs, [6] sync, [7] registro de dispositivos ------------------------------------------

// O que a ponte conta de si em logs/runtime.log enquanto sobe: cada marco é dito uma vez.
const BRIDGE_MILESTONES = [
  ["database-up", "Pool MySQL inicializado"],
  ["watchdog-started", "Watchdog inicializado"],
  ["ready", "Bridge pronta"],
];

function bridgeLogOffset() {
  try {
    return readFileSync(RUNTIME_LOG, "utf8").length;
  } catch {
    return 0;
  }
}

function newBridgeEvents(from) {
  try {
    return readFileSync(RUNTIME_LOG, "utf8").slice(from);
  } catch {
    return "";
  }
}

async function waitForBridge(handle, logFrom) {
  const said = new Set();
  const announce = () => {
    const text = newBridgeEvents(logFrom);

    for (const [event, label] of BRIDGE_MILESTONES) {
      if (!said.has(event) && text.includes(` bridge   ${event} `)) {
        said.add(event);
        step(label);
      }
    }
  };

  const answered = await withProgress({
    start: "Aguardando ponte Java...",
    ticks: ["Ainda iniciando a ponte...", "Iniciando a JVM e o pool de conexões com o MySQL.", ["Aguardando a primeira passada do watchdog.", "Se demorar muito, veja logs/bridge.log."]],
    still: "Ponte em inicialização...",
  }, () => waitFor(async () => {
    announce();

    return said.has("ready") && (await getHealth(config)) !== null;
  }, 60_000, 300, () => handle?.exited));

  announce();

  if (!answered) {
    const log = lastLines(handle?.file ?? "", 14);
    const classFailure = diagnoseJavaFailure(log);

    throw new Abort("bridge", handle?.exited ? "A ponte Java parou" : "A ponte Java não respondeu",
      `${handle?.exited ? `O processo terminou (${handle.exitCode}).` : "A ponte não ficou pronta em 60 segundos."}\n${log}${classFailure ? `\n\n${classFailure.explanation}` : ""}`,
      ["Verifique logs/runtime.log e logs/bridge.log."]);
  }
}

async function startBackend(reuse) {
  stage("Iniciando Java Bridge");

  if (reuse.bridge) {
    step("Java Bridge já está rodando", bridgeUrl(config));
  } else {
    const logFrom = bridgeLogOffset();

    owned.bridge = startBridge();
    logEvent("INFO", "bridge-start", `pid ${owned.bridge.child.pid}`);
    await waitForBridge(owned.bridge, logFrom);
    step("Java Bridge iniciada", `${bridgeUrl(config)} (pid ${owned.bridge.child.pid})`);
  }

  results.bridge = "OK";

  stage("Verificando APIs");

  // A API de autenticação: o endpoint público que lê a tabela de usuários.
  const auth = await fetchJson(`${bridgeUrl(config)}/api/auth/bootstrap`, 8000);

  if (!auth || auth.status !== 200 || typeof auth.body?.available !== "boolean") {
    throw new Abort("authentication", "A API de autenticação falhou",
      auth ? `GET /api/auth/bootstrap respondeu ${auth.status}: ${auth.body?.error?.message ?? "corpo inesperado"}` : "GET /api/auth/bootstrap não respondeu.",
      ["Confira o MySQL e as tabelas de contas: npm run devlife:status", "Veja logs/runtime.log."]);
  }

  results.authentication = "OK";
  step("API de autenticação validada", auth.body.available ? "primeiro administrador ainda por criar" : "contas em ordem");

  const health = await getHealth(config);

  step("GET /api/health responde", `status ${health?.status ?? "?"}`);

  // Sync, registro de dispositivos e serviços da plataforma: inicializados pela primeira
  // passada do watchdog da ponte; aqui se confirma que cada um informa UP.
  const wait = async (row, field, title) => {
    let seen = null;
    const up = await waitFor(async () => {
      seen = await getHealth(config);

      return seen?.[field] === "UP";
    }, 15_000, 500);

    if (!up) {
      throw new Abort(row, title, `/api/health informa ${field}: ${seen?.[field] ?? "sem resposta"}${seen?.error ? ` (${seen.error.code})` : ""}`,
        ["Confira se o MySQL está no ar e migrado: npm run devlife:status", "Veja logs/runtime.log."]);
    }
  };

  stage("Inicializando Sync");
  await wait("sync", "sync", "O Sync não inicializou");
  results.sync = "OK";
  step("Sync inicializado");

  stage("Inicializando Device Registry");
  await wait("devices", "deviceRegistry", "O Device Registry não inicializou");
  results.devices = "OK";
  step("Device Registry inicializado");
  await wait("platform", "platformServices", "Os serviços da plataforma não inicializaram");
  results.platform = "OK";
  step("Serviços da plataforma inicializados");
}

// [8] o frontend ---------------------------------------------------------------------------------------------

async function startFrontendServer(reuse) {
  stage("Iniciando Frontend");

  if (reuse.frontend) {
    results.frontend = "OK";
    step("Frontend já está rodando", frontendUrl(config));

    return;
  }

  owned.frontend = startFrontend(config);
  logEvent("INFO", "frontend-start", `pid ${owned.frontend.child.pid}`);

  // Primeiro a porta abre (o processo subiu), depois o Vite serve o app.
  const up = await withProgress({
    start: "Aguardando frontend...",
    ticks: ["Ainda iniciando o frontend...", "Aguardando Vite...", ["O Vite está preparando o servidor de desenvolvimento.", "Na primeira execução ele otimiza as dependências e pode demorar mais."]],
    still: "Frontend em inicialização...",
  }, async () => {
    const opened = await waitFor(() => portInUse(config.frontendPort), 90_000, 300, () => owned.frontend.exited);

    if (!opened) {
      return false;
    }

    step("Frontend iniciado", `porta ${config.frontendPort}`);
    say("\n  Aguardando Vite...");

    return waitFor(() => frontendAnswers(config), 90_000, 400, () => owned.frontend.exited);
  });

  if (!up) {
    throw new Abort("frontend", owned.frontend.exited ? "O frontend parou" : "O frontend não respondeu",
      `${owned.frontend.exited ? `O servidor de desenvolvimento terminou (${owned.frontend.exitCode}).` : `Nenhuma resposta em ${frontendUrl(config)} depois de 90 segundos.`}\n${lastLines(owned.frontend.file, 10)}`,
      ["Veja logs/frontend.log."]);
  }

  results.frontend = "OK";
  step("Frontend pronto", `${frontendUrl(config)} (pid ${owned.frontend.child.pid})`);
}

// Conferência final --------------------------------------------------------------------------------------------

async function verifyPlatform() {
  const health = await getHealth(config);
  const down = health ? Object.entries(health).filter(([, value]) => value === "DOWN").map(([name]) => name) : ["bridge"];

  if (!health || health.status !== "UP" || down.length > 0) {
    throw new Abort("bridge", "A plataforma não está saudável",
      `GET /api/health: status ${health?.status ?? "sem resposta"}${down.length > 0 ? `; DOWN: ${down.join(", ")}` : ""}${health?.error ? ` (${health.error.code})` : ""}`,
      ["Veja logs/runtime.log: ele tem o motivo."]);
  }

  step("Saúde da plataforma verificada", `GET /api/health → ${health.status}`);
}

async function loginAvailable() {
  const response = await fetch(`${frontendUrl(config)}/login`, { signal: AbortSignal.timeout(5000) }).catch(() => null);

  if (!response || response.status !== 200) {
    throw new Abort("frontend", "A tela de login não está disponível", `GET ${frontendUrl(config)}/login não respondeu 200.`,
      ["Veja logs/frontend.log."]);
  }

  step("Login disponível", `${frontendUrl(config)}/login`);
}

// Acompanhando ---------------------------------------------------------------------------------------------------

const NAMES = {
  database: "Banco de dados", authentication: "Autenticação", sync: "Sync", deviceRegistry: "Device Registry",
  platformServices: "Serviços da plataforma",
};

async function supervise() {
  say(dim("Acompanhando a plataforma. Pressione Ctrl+C para parar.\n"));

  let previous = await getHealth(config);
  let answering = true;
  const restarts = [];

  // O watchdog dentro da ponte age primeiro (30 s de falha, reinício do HTTP, depois encerra a JVM com código 70).
  // Este é o segundo nível: se a JVM está viva mas o health segue mudo, o launcher derruba e sobe a ponte.
  const STALLED_MS = 75_000;
  let unreachableSince = 0;

  const restart = async (name, handle, start, wait, reason = `parou (${handle.exitCode})`) => {
    const recent = restarts.filter((at) => Date.now() - at < 10 * 60_000);

    if (recent.length >= 5) {
      note(red(`${name} continua parando; desisti depois de 5 reinícios em 10 minutos.`));
      logEvent("ERROR", "restart-giving-up", `${name} parou 5 vezes em 10 minutos`);
      await shutdown(1);
    }

    restarts.push(Date.now());
    note(yellow(`${name} ${reason}; reiniciando…`));
    logEvent("WARN", "process-restart", `${name} ${reason}; reiniciando`);
    start();

    if (await wait()) {
      note(green(`${name} voltou.`));
      logEvent("INFO", "process-restarted", `${name} voltou`);
    } else {
      note(red(`${name} não voltou; vou tentar de novo.`));
    }
  };

  while (!stopping) {
    await sleep(5000);

    if (owned.bridge?.exited && !stopping) {
      await restart("A ponte Java", owned.bridge, () => { owned.bridge = startBridge(); }, () => waitFor(async () => (await getHealth(config))?.status !== undefined, 60_000, 500));
    }

    if (owned.frontend?.exited && !stopping) {
      await restart("O frontend", owned.frontend, () => { owned.frontend = startFrontend(config); }, () => waitFor(() => frontendAnswers(config), 90_000, 500));
    }

    if (!wantsBackend) {
      continue;
    }

    const health = await getHealth(config);

    if (!health && owned.bridge && !owned.bridge.exited && !stopping) {
      unreachableSince ||= Date.now();

      if (Date.now() - unreachableSince >= STALLED_MS) {
        unreachableSince = 0;
        logEvent("ERROR", "BRIDGE PARTIAL FAILURE", `processo vivo (pid ${owned.bridge.child?.pid ?? "?"}) mas /api/health mudo há ${STALLED_MS / 1000}s; o launcher vai derrubar e subir a ponte`);
        await stopProcess(owned.bridge);
        await restart("A ponte Java", owned.bridge, () => { owned.bridge = startBridge(); },
          () => waitFor(async () => (await getHealth(config))?.status !== undefined, 60_000, 500),
          "estava viva mas sem responder em /api/health (BRIDGE PARTIAL FAILURE)");
        answering = true;
        continue;
      }
    } else {
      unreachableSince = 0;
    }

    if (!health) {
      if (answering) {
        note(red("A ponte não está respondendo."));
        logEvent("WARN", "bridge-unreachable", "GET /api/health não respondeu");
      }

      answering = false;
      continue;
    }

    if (!answering) {
      note(green("A ponte voltou a responder."));
      logEvent("INFO", "bridge-reachable", "GET /api/health voltou a responder");
    }

    answering = true;

    const changed = Object.entries(NAMES)
      .filter(([field]) => previous?.[field] !== undefined && previous[field] !== health[field])
      .map(([field, name]) => ({ name, now: health[field] }));
    const down = changed.filter((c) => c.now === "DOWN").map((c) => c.name);
    const recovered = changed.filter((c) => c.now === "UP").map((c) => c.name);

    if (down.length > 0) {
      note(red(`${down.join(", ")} fora do ar${health.error ? ` (${health.error.code})` : ""}; a ponte está tentando reconectar.`));
    }

    if (recovered.length > 0) {
      note(green(`${recovered.join(", ")} recuperado(s).`));
    }

    previous = health;
  }
}

async function shutdown(code = 0) {
  if (stopping && code === 0) {
    return;
  }

  stopping = true;
  say(dim("\nEncerrando o DevLife…"));
  logEvent("INFO", "shutdown", `encerrando${owned.frontend ? " frontend" : ""}${owned.bridge ? " ponte" : ""}`);
  await Promise.all([stopProcess(owned.frontend), stopProcess(owned.bridge)]);
  logEvent("INFO", "shutdown", "encerrado");
  process.exit(code);
}

process.on("SIGINT", () => void shutdown(0));
process.on("SIGTERM", () => void shutdown(0));

// Comandos ------------------------------------------------------------------------------------------------------------

async function start() {
  logEvent("INFO", "startup", `npm run devlife${command === "all" ? "" : `:${command}`} (storage.mode=${config.mode})`);
  say(`\n${bold("DevLife Runtime")}  ${dim(`(${command})`)}`);
  planStages(command === "all" ? 8 : command === "backend" ? 7 : 2);

  try {
    stage("Validando ambiente");

    const reuse = await validateEnvironment();

    if (wantsBackend) {
      await validateMySqlAndSchema();
      await startBackend(reuse);
    }

    if (wantsFrontend) {
      await startFrontendServer(reuse);
    }

    if (wantsBackend) {
      await verifyPlatform();
    } else if (!(await getHealth(config))) {
      warn("A ponte não está rodando: a tela de login avisa que o serviço está indisponível até você rodar npm run devlife:backend.");
    }

    if (wantsFrontend) {
      await loginAvailable();
    }
  } catch (error) {
    if (!(error instanceof Abort)) {
      throw error;
    }

    if (error.row !== "env") {
      results[rowOf(error.row)] = "FALHOU";
      report("DevLife Runtime", results, reportRows);
    }

    failure({ what: error.what, why: error.why, fix: error.fix, more: ["Detalhes: logs/runtime.log"] });
    logEvent("ERROR", "startup-failed", `${error.what}: ${error.why}`);
    await Promise.all([stopProcess(owned.frontend), stopProcess(owned.bridge)]);
    process.exit(1);
  }

  report("DevLife Runtime", results, reportRows);
  ready(wantsFrontend ? "DevLife Ready" : "DevLife Backend Ready",
    [wantsFrontend ? frontendUrl(config) : `${bridgeUrl(config)}/api/health`]);
  logEvent("INFO", "ready", `${wantsFrontend ? frontendUrl(config) : bridgeUrl(config)} (${Object.entries(results).map(([k, v]) => `${k}=${v}`).join(" ")})`);

  await supervise();
}

async function status() {
  const health = await getHealth(config);
  const row = {};
  let steps = [];

  if (checkVariables().every((c) => c.found) && javaReady() && !(await resolveClasspath()).error) {
    steps = runPreflight().steps;
  }

  const stepOk = (name) => steps.find((item) => item.step === name)?.ok;
  const verdict = (ok) => (ok === undefined ? "DESCONHECIDO" : ok ? "OK" : "FALHOU");

  row.mysql = health ? fromHealth(health.database) : verdict(steps.length ? Boolean(stepOk("mysql")) : undefined);
  row.tables = verdict(steps.length ? Boolean(stepOk("tables") && stepOk("auth-schema")) : undefined);
  row.ownership = verdict(steps.length ? Boolean(stepOk("ownership")) : undefined);
  row.authentication = health ? fromHealth(health.authentication) : "DOWN";
  row.bridge = health ? "OK" : "DOWN";
  row.sync = health ? fromHealth(health.sync) : "DOWN";
  row.devices = health ? fromHealth(health.deviceRegistry) : "DOWN";
  row.platform = health ? fromHealth(health.platformServices) : "DOWN";
  row.frontend = (await frontendAnswers(config)) ? "OK" : "DOWN";

  report("DevLife Runtime — Status", row);

  const failing = ROWS.filter(([id]) => row[id] !== "OK");

  if (failing.length === 0) {
    ready("DevLife Ready", [frontendUrl(config)]);
    process.exit(0);
  }

  notReady([`Fora do ar ou com problema: ${failing.map(([, label]) => label).join(", ")}`, "", "Inicie a plataforma com: npm run devlife"]);
  process.exit(1);
}

// Processo vivo + HTTP morto é o caso que o status não enxerga; o doctor existe para ele.
async function doctor() {
  const fix = process.argv.includes("--fix");
  const base = bridgeUrl(config);
  const listener = listenerOf(config.apiPort);
  // Só a ponte que escuta ESTA porta: outra ponte em outra porta não é assunto do doctor (nem do --fix).
  const pids = findBridgeProcesses().filter((p) => !listener?.listening || listener.pids.includes(p.pid));
  const accepts = await portInUse(config.apiPort);
  const health = await probeHealth(base);
  const listening = listener ? listener.listening : accepts;
  let databaseUp = health.reachable ? health.body.database === "UP" : undefined;
  let databaseNote = health.reachable ? "(informado pela ponte)" : "";

  if (!health.reachable && checkVariables().every((c) => c.found) && javaReady() && !(await resolveClasspath()).error) {
    const mysql = runPreflight().steps.find((item) => item.step === "mysql");

    if (mysql) {
      databaseUp = Boolean(mysql.ok);
      databaseNote = "(testado direto, sem passar pela ponte)";
    }
  }

  const state = verdict({ pids, accepts, health, databaseUp });
  const yesNo = (value) => (value === undefined ? yellow("DESCONHECIDO") : value ? green("SIM") : red("NÃO"));
  const line = (label, value, extra = "") => say(`${label.padEnd(20, " ")}${value}${extra ? `  ${dim(extra)}` : ""}`);
  const rule = "-".repeat(48);

  say(`\n${rule}\n\n${bold("DevLife Doctor")}\n\n${rule}\n`);
  line("PID", pids.length ? pids.map((p) => p.pid).join(", ") : red("nenhum"),
    pids.length ? `no ar há ${uptime(pids[0].startedAt)}` : "nenhum StorageServerRunner em execução");
  line("Bridge Port", String(config.apiPort));
  line("Listening", yesNo(listening),
    listener?.pids.length ? `pid ${listener.pids.join(", ")}` : listening && pids.length === 0 ? "outro programa ocupa a porta" : "");
  line("Health Reachable", yesNo(health.reachable),
    health.reachable ? `${health.ms} ms` : `GET /api/health: ${health.failure ?? `HTTP ${health.status}`}`);
  line("Database Reachable", yesNo(databaseUp), databaseNote);

  const colourOf = state === "HEALTHY" ? green : state === "DEGRADED" || state.startsWith("STARTING") ? yellow : red;

  line("Runtime State", colourOf(bold(state)));

  if (health.reachable) {
    line("Components", ["authentication", "sync", "deviceRegistry", "platformServices"].map((k) => `${k}=${health.body[k] ?? "?"}`).join(" "));
  }

  const history = recentPartialFailures();

  if (history.length > 0) {
    say(`\n${dim(`Últimos eventos em ${RUNTIME_LOG}:`)}`);
    history.forEach((entry) => say(`  ${dim(entry.slice(0, 220))}`));
  }

  if (state === "PARTIAL FAILURE") {
    say(`\n${red("BRIDGE PARTIAL FAILURE")}: o processo está vivo e a porta aceita conexões, mas ninguém responde ao health.`);
    say("A ponte tem um watchdog que reinicia o HTTP e, se não resolver, encerra a JVM (código 70) para o launcher subir de novo.");
    say(fix ? "" : "Para derrubar agora: npm run devlife:doctor -- --fix   (depois: npm run devlife)");
  } else if (state === "DOWN") {
    say("\nA ponte não está rodando. Inicie com: npm run devlife");
  } else if (state === "PORT TAKEN") {
    say(`\nOutro programa ocupa a porta ${config.apiPort}. Descubra qual com: ss -ltnp 'sport = :${config.apiPort}'`);
  }

  if (fix && state === "PARTIAL FAILURE" && !listener) {
    say(red("\nSem o comando ss não dá para ter certeza de qual processo escuta a porta; não vou encerrar nada. Use kill <pid> manualmente."));
  } else if (fix && state === "PARTIAL FAILURE") {
    for (const { pid } of pids) {
      say(`Encerrando a ponte (pid ${pid})...`);
      try { process.kill(pid, "SIGTERM"); } catch { /* já saiu */ }
    }

    const alive = () => pids.filter(({ pid }) => existsSync(`/proc/${pid}`));
    const gone = await waitFor(async () => alive().length === 0, 8000, 300);

    if (!gone) {
      for (const { pid } of alive()) {
        try { process.kill(pid, "SIGKILL"); } catch { /* já saiu */ }
      }
    }

    logEvent("WARN", "doctor-fix", `ponte em falha parcial encerrada (pids ${pids.map((p) => p.pid).join(", ")})`);
    say(green("✓ Ponte encerrada. Se o launcher estiver rodando ele sobe uma nova; senão: npm run devlife"));
  }

  say(`\n${rule}\n`);
  process.exit(state === "HEALTHY" ? 0 : 1);
}

async function migrate() {
  say(`\n${bold("DevLife Runtime")}  ${dim("(migrate)")}`);

  try {
    validateVariables();
  } catch (error) {
    if (error instanceof Abort) {
      failure({ what: error.what, why: error.why, fix: error.fix });
      process.exit(1);
    }

    throw error;
  }

  say(dim("\nFaça um backup do banco antes, se houver dados que você não quer arriscar: mysqldump -u <usuário> -p <banco> > backup.sql\n"));

  try {
    await prepareJava();
  } catch (error) {
    if (error instanceof Abort) {
      failure({ what: error.what, why: error.why, fix: error.fix });
      process.exit(1);
    }

    throw error;
  }

  const result = await runMigration();

  if (result.status !== 0) {
    failure({
      what: "A migração falhou",
      why: `${result.stderr || result.stdout}`.trim(),
      fix: ["Confira host, porta e credenciais do MySQL em " + ENV_FILE_LABEL + ".",
        "O usuário precisa poder criar e alterar tabelas (ou defina DEVLIFE_MYSQL_ADMIN_USER e DEVLIFE_MYSQL_ADMIN_PASSWORD).",
        "Nenhum dado foi apagado: a migração pode ser rodada de novo."],
    });
    process.exit(1);
  }

  say(result.stdout.trim().split("\n").filter((line) => !line.startsWith("StorageConfig")).join("\n"));
  say(`\n${green("✓")} Migração concluída.\n`);
  process.exit(0);
}

if (command === "status") {
  await status();
} else if (command === "doctor") {
  await doctor();
} else if (command === "migrate") {
  await migrate();
} else {
  await start();
}
