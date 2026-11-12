import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { BUILD_STAMP, CLASSPATH_FILE, ROOT } from "./config.mjs";
import { run, runAsync, tail } from "./exec.mjs";
import { withProgress } from "./progress.mjs";
import { dim, green, red, say, yellow } from "./ui.mjs";

// Tudo o que o launcher sabe sobre o Java da ponte, num lugar só.
//
// O classpath é resolvido UMA vez (resolveClasspath) e é esse mesmo que a validação do
// MySQL (PreflightRunner), a ponte (StorageServerRunner), a migração e a verificação de
// classes usam: não existe um segundo jeito de montá-lo.
//
// A compilação não confia em carimbo de data: confere as classes de verdade. Faltando
// target/classes, uma classe exigida, ou estando um fonte mais novo que a sua classe
// (o Language Server do VS Code e `mvn clean` também mexem em target/classes), roda
// `mvn compile` sozinha. Depois de compilar, confere que as classes carregam.

export const CLASSES_DIR = path.join(ROOT, "target", "classes");
const SOURCES_DIR = path.join(ROOT, "src", "main", "java");
const RESOURCES_DIR = path.join(ROOT, "src", "main", "resources");
const POM = path.join(ROOT, "pom.xml");

export const REQUIRED_CLASSES = [
  "com.devlife.runtime.PreflightRunner",
  "com.devlife.persistence.StorageServerRunner",
  "com.devlife.runtime.RuntimeMonitor",
  "com.devlife.persistence.OwnershipMigration",
];

const classFile = (name) => path.join(CLASSES_DIR, ...name.split(".")) + ".class";
const mtime = (file) => (existsSync(file) ? statSync(file).mtimeMs : 0);
const TOLERANCE_MS = 2000;

function walk(dir, filter = () => true) {
  const found = [];

  if (!existsSync(dir)) {
    return found;
  }

  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const file = path.join(dir, entry.name);

    if (entry.isDirectory()) {
      found.push(...walk(file, filter));
    } else if (filter(file)) {
      found.push(file);
    }
  }

  return found;
}

const javaSources = () => walk(SOURCES_DIR, (file) => file.endsWith(".java"));

// O que está de fato em target/classes, comparado com o que as fontes deveriam ter gerado.
export function buildState() {
  const sources = javaSources();
  const missing = [];
  const stale = [];

  for (const source of sources) {
    const rel = path.relative(SOURCES_DIR, source).replace(/\.java$/, "");
    const compiled = path.join(CLASSES_DIR, `${rel}.class`);

    if (!existsSync(compiled)) {
      missing.push(rel.split(path.sep).join("."));
    } else if (mtime(compiled) < mtime(source) - TOLERANCE_MS) {
      stale.push(rel.split(path.sep).join("."));
    }
  }

  const resources = walk(RESOURCES_DIR).filter((file) => !existsSync(path.join(CLASSES_DIR, path.relative(RESOURCES_DIR, file))));

  return {
    sources: sources.length,
    classesDirExists: existsSync(CLASSES_DIR),
    classFiles: walk(CLASSES_DIR, (file) => file.endsWith(".class")).length,
    missingRequired: REQUIRED_CLASSES.filter((name) => !existsSync(classFile(name))),
    missing,
    stale,
    missingResources: resources.map((file) => path.relative(RESOURCES_DIR, file)),
  };
}

// Por que (ou se) é preciso compilar.
function reasonsToCompile(state) {
  const reasons = [];

  if (!state.classesDirExists) {
    reasons.push("target/classes não existe.");

    return reasons;
  }

  for (const name of state.missingRequired) {
    reasons.push(`${name.split(".").at(-1)} was not compiled.`);
  }

  const others = state.missing.filter((name) => !state.missingRequired.includes(name));

  if (others.length > 0) {
    reasons.push(`${others.length} classe(s) ausente(s) em target/classes (ex.: ${others[0]}).`);
  }

  if (state.stale.length > 0) {
    reasons.push(`${state.stale.length} fonte(s) mais novo(s) que a classe compilada (ex.: ${state.stale[0]}).`);
  }

  if (state.missingResources.length > 0) {
    reasons.push(`Recursos ausentes em target/classes (ex.: ${state.missingResources[0]}).`);
  }

  return reasons;
}

// Dá para rodar o Java sem compilar nem baixar nada? (O `status` só olha: nunca constrói.)
export function javaReady() {
  return reasonsToCompile(buildState()).length === 0 && dependenciesUsable();
}

// mvn compile, com o progresso do sprint: nunca parece travado.
export async function compile({ clean = false } = {}) {
  const files = javaSources().length;
  const build = await withProgress({
    start: ["Compilando fontes Java...", `${files} arquivos detectados`],
    ticks: ["Ainda compilando...", "Aguardando Maven...", ["Build em andamento.", "Isso é normal após alterações de dependências."]],
    still: "Build em andamento...",
    done: (result) => (result.status === 0 ? "Build da ponte concluído" : null),
  }, () => runAsync("mvn", ["-q", "-B", ...(clean ? ["clean"] : []), "compile"]));

  return build.status === 0 ? null : `O Maven não conseguiu compilar a ponte.\n${tail(build.stdout + build.stderr)}`;
}

// Garante que target/classes tem o que a ponte precisa. Devolve { error } ou { compiled }.
export async function ensureCompiled({ force = false } = {}) {
  say("\n  Verificando o build da ponte...");

  const reasons = force ? ["Recompilação pedida depois de uma falha ao carregar classes."] : reasonsToCompile(buildState());

  if (reasons.length === 0) {
    say(`  ${green("✓")} Build da ponte em dia ${dim(`(${buildState().classFiles} classes em target/classes)`)}`);

    return { compiled: false };
  }

  for (const reason of reasons) {
    say(`  ${yellow("!")} ${reason}`);
  }

  say(force ? "  Executando mvn clean compile automaticamente..." : "  Executando mvn compile automaticamente...");

  const error = await compile({ clean: force });

  if (error) {
    return { error };
  }

  const after = reasonsToCompile(buildState());

  if (after.length > 0) {
    return { error: `O mvn compile terminou, mas target/classes continua incompleto:\n${after.join("\n")}` };
  }

  mkdirSync(path.dirname(BUILD_STAMP), { recursive: true });
  writeFileSync(BUILD_STAMP, new Date().toISOString());

  return { compiled: true };
}

// O classpath ---------------------------------------------------------------------------------

let resolved = null;

const entriesOfFile = () => readFileSync(CLASSPATH_FILE, "utf8").trim().split(path.delimiter).filter(Boolean);

function dependenciesUsable() {
  if (!existsSync(CLASSPATH_FILE) || mtime(POM) > mtime(CLASSPATH_FILE)) {
    return false;
  }

  const jars = entriesOfFile();

  return jars.length > 0 && jars.every((jar) => existsSync(jar));
}

// target/classes seguido das dependências (jars) do pom. Se o arquivo de dependências
// sumiu, está velho ou aponta para um jar que não existe mais, é gerado de novo.
export async function resolveClasspath() {
  if (!dependenciesUsable()) {
    const deps = await withProgress({
      start: "Resolvendo dependências Java...",
      ticks: ["Ainda resolvendo...", "Aguardando Maven...", ["Resolução em andamento.", "Na primeira vez, as dependências vêm do Maven Central: depende da sua rede."]],
      still: "Resolução em andamento...",
      done: (result) => (result.status === 0 ? "Dependências da ponte prontas" : null),
    }, () => runAsync("mvn", ["-q", "-B", "dependency:build-classpath", `-Dmdep.outputFile=${CLASSPATH_FILE}`]));

    if (deps.status !== 0) {
      return { error: `O Maven não conseguiu resolver as dependências da ponte.\n${tail(deps.stdout + deps.stderr)}` };
    }
  }

  const entries = [CLASSES_DIR, ...entriesOfFile()];

  resolved = { entries, text: entries.join(path.delimiter) };

  return resolved;
}

// O classpath já resolvido: o mesmo para todo processo Java que o launcher inicia.
export function classpath() {
  if (resolved === null) {
    throw new Error("O classpath ainda não foi resolvido (resolveClasspath).");
  }

  return resolved.text;
}

export function javaArgs(mainClass, ...args) {
  return ["-cp", classpath(), mainClass, ...args];
}

export function printClasspath() {
  say("\n  Resolved Classpath");

  for (const entry of resolved?.entries ?? []) {
    say(`    ${existsSync(entry) ? green("✓") : red("✗")} ${entry}`);
  }
}

// Carregar as classes -------------------------------------------------------------------------

// Pede à própria JVM (mesmo classpath da ponte) que carregue as classes exigidas.
export function verifyClasses() {
  const result = run("java", javaArgs("com.devlife.runtime.PreflightRunner", "--verify-classes"), { timeout: 60_000 });
  const lines = [];

  for (const line of (result.stdout ?? "").split(/\r?\n/)) {
    try {
      lines.push(JSON.parse(line));
    } catch {
      // Não é uma linha da verificação.
    }
  }

  const failed = lines.filter((line) => !line.loaded);

  if (lines.length === REQUIRED_CLASSES.length && failed.length === 0) {
    return { ok: true, classes: lines.map((line) => line.class) };
  }

  const output = `${result.stdout ?? ""}\n${result.stderr ?? ""}`;
  const requested = failed[0]?.class ?? requestedClassOf(output) ?? REQUIRED_CLASSES[0];

  return { ok: false, requested, output: tail(output), explanation: describeClassFailure(requested, failed[0]?.error) };
}

// Qual classe a JVM não achou, tirada da mensagem dela.
export function requestedClassOf(output) {
  const patterns = [
    /Could not find or load main class ([\w.$]+)/,
    /ClassNotFoundException: ([\w.$]+)/,
    /NoClassDefFoundError: ([\w./$]+)/,
  ];

  for (const pattern of patterns) {
    const match = output.match(pattern);

    if (match) {
      return match[1].replaceAll("/", ".");
    }
  }

  return null;
}

// Em vez de só "ClassNotFoundException": a classe pedida, o classpath usado e o estado de
// target/classes.
export function describeClassFailure(requested, jvmError = null) {
  const state = buildState();
  const file = classFile(requested);
  const size = existsSync(file) ? statSync(file).size : null;

  return [
    `Requested Class: ${requested}`,
    ...(jvmError ? [`Erro da JVM: ${jvmError}`] : []),
    "",
    "Classpath Used:",
    ...(resolved?.entries ?? [CLASSES_DIR]).map((entry) => `  ${existsSync(entry) ? "✓" : "✗"} ${entry}`),
    "",
    "target/classes Status:",
    `  ${state.classesDirExists ? "existe" : "NÃO EXISTE"}: ${CLASSES_DIR}`,
    `  ${state.classFiles} arquivos .class (${state.sources} fontes .java)`,
    `  ${path.relative(ROOT, file)}: ${size === null ? "AUSENTE" : size === 0 ? "presente, mas VAZIO (0 bytes): arquivo corrompido" : `presente (${size} bytes)`}`,
    state.missing.length > 0 ? `  classes ausentes: ${state.missing.length} (ex.: ${state.missing.slice(0, 3).join(", ")})` : "  nenhuma classe ausente",
    state.stale.length > 0 ? `  fontes mais novos que a classe: ${state.stale.length}` : "  nenhum fonte mais novo que a classe",
  ].join("\n");
}

// Se um processo Java falhou por não achar uma classe, explica; senão, null.
export function diagnoseJavaFailure(output) {
  const requested = requestedClassOf(output);

  return requested ? { requested, explanation: describeClassFailure(requested) } : null;
}
