// O que o launcher imprime, tudo em português. O relatório, o "DevLife Ready" e o quadro
// de falha seguem o formato do sprint; o resto é uma linha de progresso discreta.

const colour = process.stdout.isTTY && !process.env.NO_COLOR;
const paint = (code) => (text) => (colour ? `\u001b[${code}m${text}\u001b[0m` : text);

export const green = paint("32");
export const red = paint("31");
export const yellow = paint("33");
export const dim = paint("2");
export const bold = paint("1");

const RULE = "-".repeat(48);

// Cada linha do relatório: id interno e o rótulo mostrado.
export const ROWS = [
  ["mysql", "MySQL"],
  ["tables", "Auth Tables"],
  ["ownership", "Ownership"],
  ["authentication", "Authentication"],
  ["bridge", "Java Bridge"],
  ["sync", "Sync Engine"],
  ["devices", "Device Registry"],
  ["platform", "Platform Services"],
  ["frontend", "Frontend"],
];

export function clock() {
  return new Date().toTimeString().slice(0, 8);
}

export function say(text = "") {
  console.log(text);
}

// [3/8] Validando schema
let stageNumber = 0;
let stageTotal = 0;

export function planStages(total) {
  stageNumber = 0;
  stageTotal = total;
}

export function stage(label) {
  stageNumber += 1;
  console.log(`\n${bold(`[${stageNumber}/${stageTotal}]`)} ${label}`);
}

export function step(label, detail) {
  console.log(`  ${green("✓")} ${label}${detail ? dim(`  ${detail}`) : ""}`);
}

export function warn(text) {
  console.log(`  ${yellow("!")} ${text}`);
}

export function note(text) {
  console.log(`${dim(clock())}  ${text}`);
}

function badge(status) {
  switch (status) {
    case "OK":
      return green("OK");
    case "FALHOU":
    case "DOWN":
      return red(status);
    case "PULADO":
      return dim(status);
    default:
      return yellow(status);
  }
}

// MySQL ............... OK
// Authentication ...... OK
export function report(title, results, rows = ROWS) {
  console.log(`\n${RULE}\n\n${bold(title)}\n\n${RULE}\n`);

  for (const [id, label] of rows) {
    const status = results[id] ?? "PULADO";

    console.log(`${label} ${".".repeat(Math.max(2, 19 - label.length))} ${badge(status)}`);
  }
}

export function ready(title, lines) {
  console.log(`\n${RULE}\n\n${bold(title)}\n\n${lines.join("\n")}\n\n${RULE}\n`);
}

export function notReady(lines) {
  console.log(`\n${RULE}\n\n${red(bold("DevLife Not Ready"))}\n\n${lines.join("\n")}\n\n${RULE}\n`);
}

// Verificando ambiente...
//
// ✓ DEVLIFE_MYSQL_HOST
// ✗ DEVLIFE_MYSQL_PASSWORD
export function variables(checks) {
  console.log(`\n${RULE}\n\nVerificando ambiente...\n`);

  for (const { name, found } of checks) {
    console.log(`${found ? green("✓") : red("✗")} ${name}`);
  }

  if (checks.every((check) => check.found)) {
    console.log(`\n${RULE}`);
  }
}

// Todo erro diz o que falhou, por quê e como corrigir.
export function failure({ what, why, fix = [], more = [] }) {
  console.log(`\n${RULE}\n\n${red(bold("Erro:"))}\n\n${bold(what)}\n`);

  if (why) {
    console.log(`${bold("Por quê:")}\n  ${String(why).split("\n").join("\n  ")}\n`);
  }

  if (fix.length > 0) {
    console.log(`${bold("Como corrigir:")}\n`);

    for (const line of fix) {
      console.log(`  ${line}`);
    }

    console.log("");
  }

  for (const line of more) {
    console.log(dim(line));
  }

  console.log(`\n${RULE}\n`);
}
