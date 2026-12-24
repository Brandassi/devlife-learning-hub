#!/usr/bin/env node
// Gives an existing account a role (or disables it): the one thing the browser can never do for itself, and what makes
// the FIRST administrator. It writes users/{uid} with the Firebase Admin SDK, which is not bound by firestore.rules, so
// it runs only where somebody holds credentials for the project: yours, on your own machine.
//
//   node scripts/firebase/grantRole.mjs --email alguem@exemplo.com --role ADMIN --project SEU_PROJETO
//   node scripts/firebase/grantRole.mjs --email alguem@exemplo.com --status DISABLED --project SEU_PROJETO
//
// Credentials: `gcloud auth application-default login` (or GOOGLE_APPLICATION_CREDENTIALS pointing at a key file that
// stays on your machine and out of Git). Against the emulators (FIRESTORE_EMULATOR_HOST and FIREBASE_AUTH_EMULATOR_HOST
// set) no credentials are needed. The person must have created the account first ("Criar conta" on the login screen).
//
// Nothing is changed without --yes unless the target is an emulator: without it, the change is only described.

import { applicationDefault, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";

const ROLES = ["ADMIN", "MANAGER", "MODERATOR", "STUDENT"];
const STATUSES = ["ACTIVE", "DISABLED"];

export async function grantRole({ auth, db, email, role, status, apply = true }) {
  if (role !== undefined && !ROLES.includes(role)) {
    throw new Error(`Papel inválido: ${role}. Use ${ROLES.join(", ")}.`);
  }

  if (status !== undefined && !STATUSES.includes(status)) {
    throw new Error(`Status inválido: ${status}. Use ${STATUSES.join(", ")}.`);
  }

  if (role === undefined && status === undefined) {
    throw new Error("Informe --role e/ou --status.");
  }

  const user = await auth.getUserByEmail(email);
  const reference = db.collection("users").doc(user.uid);
  const snapshot = await reference.get();
  const now = new Date().toISOString();
  const patch = { ...(role ? { role } : {}), ...(status ? { status } : {}), updatedAt: now };
  // An account made in the console has no profile yet: it gets one, with the role that was asked for.
  const created = snapshot.exists
    ? null
    : {
        firstName: (user.displayName ?? email.split("@")[0]).slice(0, 80),
        lastName: "",
        username: "",
        phone: "",
        email,
        role: "STUDENT",
        status: "ACTIVE",
        createdBy: null,
        createdAt: now,
        lastLoginAt: null,
      };
  const before = snapshot.exists ? { role: snapshot.data().role, status: snapshot.data().status } : null;

  if (apply) {
    await reference.set({ ...(created ?? {}), ...patch }, { merge: true });
  }

  return { uid: user.uid, email, before, after: { role: patch.role ?? before?.role ?? "STUDENT", status: patch.status ?? before?.status ?? "ACTIVE" }, applied: apply };
}

function arguments_() {
  const out = {};

  for (let index = 2; index < process.argv.length; index += 1) {
    const flag = process.argv[index];

    if (flag === "--yes") out.yes = true;
    else if (flag.startsWith("--")) out[flag.slice(2)] = process.argv[(index += 1)];
  }

  return out;
}

async function main() {
  const args = arguments_();
  const emulator = Boolean(process.env.FIRESTORE_EMULATOR_HOST);
  const project = args.project ?? process.env.GCLOUD_PROJECT ?? process.env.GOOGLE_CLOUD_PROJECT;

  if (!args.email || !project) {
    console.error("Uso: node scripts/firebase/grantRole.mjs --email EMAIL (--role ADMIN|MANAGER|MODERATOR|STUDENT | --status ACTIVE|DISABLED) --project ID [--yes]");
    process.exit(2);
  }

  const app = getApps()[0] ?? initializeApp({ projectId: project, ...(emulator ? {} : { credential: applicationDefault() }) });
  const outcome = await grantRole({ auth: getAuth(app), db: getFirestore(app), email: args.email, role: args.role, status: args.status, apply: emulator || args.yes === true });

  console.log(`${outcome.applied ? "Aplicado" : "Simulação (use --yes para aplicar)"}: ${outcome.email} (${outcome.uid})`);
  console.log(`  antes:  ${outcome.before ? `${outcome.before.role} / ${outcome.before.status}` : "sem perfil"}`);
  console.log(`  depois: ${outcome.after.role} / ${outcome.after.status}`);
}

if (import.meta.url === new URL(process.argv[1], "file://").href) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
