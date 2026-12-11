#!/usr/bin/env node
// Brings a DevLife backup file (the Backup page's devlife-backup-YYYY-MM-DD.json) into ONE existing Firebase account.
//
//   node scripts/firebase/importBackup.mjs --file backup.json --email aluno@exemplo.com --project SEU_PROJETO
//   node scripts/firebase/importBackup.mjs --file backup.json --email aluno@exemplo.com --project SEU_PROJETO --yes
//
// It is a dry run unless you pass --yes (or the target is an emulator): the file is validated exactly as the app
// validates a restore (parseBackup), every record is compared with what the account already holds, and the plan is
// printed: what would be created, what is already there, and what differs.
//
//   - It only writes into the account whose e-mail you name; it never guesses, and it refuses when the account is unknown.
//   - What the account already holds is kept: a record that differs is reported and skipped, unless --overwrite says
//     otherwise. Nothing is ever deleted.
//   - Mastery is derived data and is not imported (the app recomputes it).
//   - Imported records enter the account's feed like any other change, so every device receives them.
//
// Credentials: `gcloud auth application-default login` (or GOOGLE_APPLICATION_CREDENTIALS), yours, on your machine.
// Against the emulators no credentials are needed. This tool never reads or writes passwords.

import { readFileSync } from "node:fs";
import { applicationDefault, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { createServer } from "vite";

const CHUNK = 100;
const root = new URL("../..", import.meta.url).pathname;

const recordDocId = (section, key) => `${section}__${encodeURIComponent(key)}`;
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// Validates the file and splits it into logical records, with the app's own code.
export async function readBackup(text) {
  const vite = await createServer({ root, configFile: false, logLevel: "silent", appType: "custom", server: { middlewareMode: true, hmr: false, watch: null }, optimizeDeps: { noDiscovery: true, include: [] } });

  try {
    const validation = await vite.ssrLoadModule("/src/persistence/backupValidation.ts");
    const records = await vite.ssrLoadModule("/src/persistence/syncRecords.ts");
    const concepts = JSON.parse(readFileSync(new URL("src/generated/concepts.json", `file://${root}/`), "utf8"));
    const exercises = JSON.parse(readFileSync(new URL("src/generated/exercises.json", `file://${root}/`), "utf8"));
    const parsed = validation.parseBackup(text, {
      conceptIds: new Set(concepts.map((item) => item.id)),
      exerciseIds: new Set((Array.isArray(exercises) ? exercises : exercises.exercises ?? []).map((item) => item.id)),
    });

    return { parsed, records: [...records.explodeSnapshot(parsed.backup).values()].filter((record) => record.section !== "mastery") };
  } finally {
    await vite.close();
  }
}

export async function importBackup({ auth, db, email, records, apply = false, overwrite = false }) {
  const user = await auth.getUserByEmail(email);
  const uid = user.uid;
  const base = db.collection("users").doc(uid);

  if (!(await base.get()).exists) {
    throw new Error(`A conta ${email} existe no Firebase Authentication mas ainda não tem perfil: peça que a pessoa entre uma vez no app.`);
  }

  const existing = new Map();

  for (const doc of (await base.collection("records").get()).docs) {
    const data = doc.data();

    existing.set(doc.id, { version: data.version, value: data.deleted ? null : JSON.parse(data.valueJson) });
  }

  const plan = { uid, create: [], same: [], differ: [], overwrite: [] };

  for (const record of records) {
    const found = existing.get(recordDocId(record.section, record.key));
    const item = { section: record.section, key: record.key, value: record.value, version: found?.version ?? 0 };

    if (found === undefined || found.value === null) plan.create.push(item);
    else if (same(found.value, record.value)) plan.same.push(item);
    else (overwrite ? plan.overwrite : plan.differ).push(item);
  }

  const toWrite = [...plan.create, ...plan.overwrite];

  if (!apply || toWrite.length === 0) {
    return { ...plan, applied: false, written: 0 };
  }

  for (let start = 0; start < toWrite.length; start += CHUNK) {
    const slice = toWrite.slice(start, start + CHUNK);

    await db.runTransaction(async (tx) => {
      const cursorRef = base.collection("sync").doc("cursor");
      const cursorData = (await tx.get(cursorRef)).data() ?? { headSeq: 0, minSeq: 0, epoch: 1, nextConflictId: 1, openConflicts: 0 };
      let seq = cursorData.headSeq;
      const now = new Date().toISOString();
      // Every read first: a Firestore transaction cannot read after it has written.
      const currents = await Promise.all(slice.map(async (item) => (await tx.get(base.collection("records").doc(recordDocId(item.section, item.key)))).data()));

      for (const [index, item] of slice.entries()) {
        const current = currents[index];
        const version = current ? current.version + 1 : 1;
        const valueJson = JSON.stringify(item.value);

        seq += 1;
        tx.set(base.collection("records").doc(recordDocId(item.section, item.key)), { section: item.section, key: item.key, version, deleted: false, valueJson, deviceId: "import", openConflictId: current?.openConflictId ?? null, updatedAt: now });
        tx.set(base.collection("changes").doc(String(seq).padStart(12, "0")), { seq, section: item.section, key: item.key, kind: "UPSERT", version, deviceId: "import", valueJson, createdAt: now });
      }

      tx.set(cursorRef, { ...cursorData, headSeq: seq });
    });
  }

  return { ...plan, applied: true, written: toWrite.length };
}

function flags() {
  const out = {};

  for (let index = 2; index < process.argv.length; index += 1) {
    const flag = process.argv[index];

    if (flag === "--yes" || flag === "--overwrite") out[flag.slice(2)] = true;
    else if (flag.startsWith("--")) out[flag.slice(2)] = process.argv[(index += 1)];
  }

  return out;
}

async function main() {
  const args = flags();
  const emulator = Boolean(process.env.FIRESTORE_EMULATOR_HOST);
  const project = args.project ?? process.env.GCLOUD_PROJECT ?? process.env.GOOGLE_CLOUD_PROJECT;

  if (!args.file || !args.email || !project) {
    console.error("Uso: node scripts/firebase/importBackup.mjs --file BACKUP.json --email EMAIL --project ID [--overwrite] [--yes]");
    process.exit(2);
  }

  const { parsed, records } = await readBackup(readFileSync(args.file, "utf8"));
  const summary = parsed.summary;

  console.log(`Arquivo válido: ${summary.conceptsCompleted} aulas concluídas, ${summary.reviewRecords} revisões, ${summary.exerciseRecords} exercícios, ${summary.notes} notas.`);

  for (const dropped of parsed.dropped) {
    console.log(`  descartados em ${dropped.section}: ${dropped.invalid} inválidos, ${dropped.unknown} de conteúdo que não existe mais`);
  }

  const app = getApps()[0] ?? initializeApp({ projectId: project, ...(emulator ? {} : { credential: applicationDefault() }) });
  const outcome = await importBackup({ auth: getAuth(app), db: getFirestore(app), email: args.email, records, apply: emulator || args.yes === true, overwrite: args.overwrite === true });

  console.log(`${outcome.applied ? "Importado" : "Simulação (nada foi gravado; use --yes)"} para ${args.email} (${outcome.uid}):`);
  console.log(`  novos: ${outcome.create.length} · já iguais: ${outcome.same.length} · diferentes (mantidos): ${outcome.differ.length} · sobrescritos: ${outcome.overwrite.length}`);

  for (const item of outcome.differ.slice(0, 10)) {
    console.log(`  diferente, mantido o da conta: ${item.section}/${item.key}`);
  }
}

if (import.meta.url === new URL(process.argv[1], "file://").href) {
  main().then(() => process.exit(0), (error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
