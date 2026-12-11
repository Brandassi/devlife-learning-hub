#!/usr/bin/env node
// Brings the accounts and the learning data of the Java/MySQL stack into Firebase (Authentication + Firestore).
//
//   node scripts/firebase/migrateFromMysql.mjs --project SEU_PROJETO              # dry run: reads MySQL, prints the plan
//   node scripts/firebase/migrateFromMysql.mjs --project SEU_PROJETO --yes         # writes
//
// What moves, per MySQL user (the Firebase uid is the MySQL user id, so every reference stays valid):
//   - the account in Firebase Authentication, with the BCRYPT password hash the Java service already keeps: nobody has to
//     choose a new password and no password is ever read in clear (a hash is not reversible);
//   - the profile users/{uid} (role and status as they are) and the username claim usernames/{name};
//   - the versioned learning records (sync_records: progress, timeline, reviews, practice, notes) with their versions,
//     and the change feed entries so every device receives them. "xp" and "mastery" are derived and are not copied;
//   - the learning events (learning_events) and the manager feedback (manager_feedbacks);
//   - the governance and War Room records (docs/governance.md): the homologation inbox, the incident resolutions with the
//     daily streak, the OpenAPI audits, the observed activities, and the tombstones of what was cleared on purpose.
// What does not move: sessions and devices (docs/firebase.md).
//
// It never deletes. Running it again is safe: an account that already exists in Authentication is left alone, and a
// record that already exists in Firestore is kept.
//
// MySQL: the same variables the Java service reads (DEVLIFE_MYSQL_HOST/PORT/DATABASE/USER/PASSWORD, e.g. from
// ~/.config/devlife/.env), through the `mysql` client. Firebase: your own credentials
// (`gcloud auth application-default login` or GOOGLE_APPLICATION_CREDENTIALS). Against the emulators
// (FIRESTORE_EMULATOR_HOST + FIREBASE_AUTH_EMULATOR_HOST) no credentials are needed.

import { execFileSync } from "node:child_process";
import { applicationDefault, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";

const SECTIONS = ["progress", "timeline", "reviews", "practice", "notes"];
const CHUNK = 200;

const recordDocId = (section, key) => `${section}__${encodeURIComponent(key)}`;
const iso = (column) => `CONCAT(LEFT(DATE_FORMAT(${column}, '%Y-%m-%dT%H:%i:%s.%f'), 23), 'Z')`;

function mysql(sql) {
  const env = process.env;
  const output = execFileSync(
    "mysql",
    ["-h", env.DEVLIFE_MYSQL_HOST ?? "127.0.0.1", "-P", env.DEVLIFE_MYSQL_PORT ?? "3306", "-u", env.DEVLIFE_MYSQL_USER ?? "devlife", env.DEVLIFE_MYSQL_DATABASE ?? "devlife", "--batch", "--raw", "--skip-column-names", "-e", sql],
    { env: { ...env, MYSQL_PWD: env.DEVLIFE_MYSQL_PASSWORD ?? "" }, encoding: "utf8", maxBuffer: 256 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] },
  );

  return output.split("\n").filter(Boolean).map((line) => JSON.parse(line));
}

export function readMysql() {
  const users = mysql(`SELECT JSON_OBJECT('id', id, 'firstName', first_name, 'lastName', last_name, 'username', username, 'phone', phone, 'email', email,
      'passwordHash', password_hash, 'role', role, 'status', status, 'createdBy', created_by, 'createdAt', ${iso("created_at")},
      'updatedAt', ${iso("updated_at")}, 'lastLoginAt', IF(last_login_at IS NULL, NULL, ${iso("last_login_at")})) FROM users ORDER BY created_at`);
  const records = mysql(`SELECT JSON_OBJECT('userId', user_id, 'section', section, 'key', record_key, 'version', version, 'deleted', deleted = 1, 'payload', payload,
      'updatedAt', ${iso("updated_at")}) FROM sync_records WHERE section IN (${SECTIONS.map((section) => `'${section}'`).join(",")}) ORDER BY user_id, section, record_key`);
  const events = mysql(`SELECT JSON_OBJECT('userId', user_id, 'clientId', client_id, 'eventType', event_type, 'conceptId', concept_id,
      'occurredAt', ${iso("occurred_at")}, 'payload', payload) FROM learning_events ORDER BY id`);
  const feedback = mysql(`SELECT JSON_OBJECT('id', id, 'studentId', student_id, 'managerId', manager_id, 'goal', goal, 'notes', notes, 'studentReply', student_reply,
      'studentAckAt', IF(student_ack_at IS NULL, NULL, ${iso("student_ack_at")}), 'sprintTag', sprint_tag, 'feedbackType', feedback_type, 'status', status,
      'createdAt', ${iso("created_at")}, 'updatedAt', ${iso("updated_at")}) FROM manager_feedbacks ORDER BY created_at`);

  const governance = [
    ...mysql(`SELECT JSON_OBJECT('userId', user_id, 'channel', 'inbox', 'key', request_id, 'moment', ${iso("decided_at")}, 'status', status, 'attempts', attempts,
        'auditorNotes', auditor_notes) FROM user_governance_decisions`).map((row) => ({ ...row, auditorNotes: parseNotes(row.auditorNotes) })),
    ...mysql(`SELECT JSON_OBJECT('userId', user_id, 'channel', 'incidents', 'key', incident_id, 'moment', ${iso("resolved_at")}, 'selectedOption', selected_option,
        'isCorrect', is_correct = 1, 'attempts', attempts) FROM user_incident_resolutions`),
    ...mysql(`SELECT JSON_OBJECT('userId', user_id, 'channel', 'audits', 'key', contract_id, 'moment', ${iso("audited_at")}, 'attempts', attempts) FROM user_openapi_audits`),
    ...mysql(`SELECT JSON_OBJECT('userId', user_id, 'channel', 'activities', 'key', activity_id, 'moment', ${iso("observed_at")}) FROM user_engineering_activities`),
  ];
  const tombstones = mysql(`SELECT JSON_OBJECT('userId', user_id, 'channel', channel, 'key', record_id, 'removedAt', ${iso("removed_at")}) FROM user_governance_tombstones`);
  const streaks = mysql(`SELECT JSON_OBJECT('userId', user_id, 'currentStreak', current_streak, 'lastDateUtc', last_date_utc, 'updatedAt', ${iso("updated_at")}) FROM user_incident_streaks`);

  return { users, records, events, feedback, governance, tombstones, streaks };
}

function parseNotes(text) {
  try {
    const parsed = typeof text === "string" ? JSON.parse(text) : text;

    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function buildPlan(data) {
  const byUser = (rows) => {
    const map = new Map();

    for (const row of rows) map.set(row.userId, [...(map.get(row.userId) ?? []), row]);

    return map;
  };
  const records = byUser(data.records);
  const events = byUser(data.events);
  const names = new Map(data.users.map((user) => [user.id, `${user.firstName} ${user.lastName}`.trim()]));

  return data.users.map((user) => ({
    user,
    records: records.get(user.id) ?? [],
    events: events.get(user.id) ?? [],
    feedback: data.feedback.filter((item) => item.studentId === user.id).map((item) => ({ ...item, managerName: names.get(item.managerId) ?? "Liderança" })),
    governance: (data.governance ?? []).filter((item) => item.userId === user.id),
    tombstones: (data.tombstones ?? []).filter((item) => item.userId === user.id),
    streak: (data.streaks ?? []).find((item) => item.userId === user.id) ?? null,
  }));
}

async function existsInAuth(auth, uid) {
  try {
    await auth.getUser(uid);

    return true;
  } catch (error) {
    if (error?.code === "auth/user-not-found") return false;

    throw error;
  }
}

async function writeAccount({ auth, db }, entry, apply) {
  const { user } = entry;
  const result = { email: user.email, uid: user.id, role: user.role, auth: "criar", records: entry.records.length, events: entry.events.length, feedback: entry.feedback.length, governance: entry.governance.length };

  if (await existsInAuth(auth, user.id)) result.auth = "já existe";

  if (!apply) return result;

  if (result.auth === "criar") {
    const imported = await auth.importUsers(
      [{ uid: user.id, email: user.email, emailVerified: false, displayName: `${user.firstName} ${user.lastName}`.trim(), disabled: user.status === "DISABLED", passwordHash: Buffer.from(user.passwordHash), metadata: { creationTime: new Date(user.createdAt).toUTCString() } }],
      { hash: { algorithm: "BCRYPT" } },
    );

    if (imported.failureCount > 0) throw new Error(`Authentication recusou ${user.email}: ${imported.errors[0].error.message}`);
  }

  const base = db.collection("users").doc(user.id);
  const claim = db.collection("usernames").doc(user.username.toLowerCase());

  if (!(await base.get()).exists) {
    const batch = db.batch();

    batch.set(base, { firstName: user.firstName, lastName: user.lastName, username: user.username.toLowerCase(), phone: user.phone, email: user.email, role: user.role, status: user.status, createdBy: user.createdBy, createdAt: user.createdAt, updatedAt: user.updatedAt, lastLoginAt: user.lastLoginAt });
    batch.set(claim, { uid: user.id, claimedAt: user.createdAt });
    await batch.commit();
  }

  const existing = new Set((await base.collection("records").select().get()).docs.map((doc) => doc.id));
  const fresh = entry.records.filter((record) => !existing.has(recordDocId(record.section, record.key)));
  const cursorRef = base.collection("sync").doc("cursor");

  for (let start = 0; start < fresh.length; start += CHUNK) {
    const slice = fresh.slice(start, start + CHUNK);

    await db.runTransaction(async (tx) => {
      const cursor = (await tx.get(cursorRef)).data() ?? { headSeq: 0, minSeq: 0, epoch: 1, nextConflictId: 1, openConflicts: 0 };
      let seq = cursor.headSeq;

      for (const record of slice) {
        const valueJson = JSON.stringify(record.payload);

        seq += 1;
        tx.set(base.collection("records").doc(recordDocId(record.section, record.key)), { section: record.section, key: record.key, version: record.version, deleted: record.deleted, valueJson, deviceId: "mysql-import", openConflictId: null, updatedAt: record.updatedAt });
        tx.set(base.collection("changes").doc(String(seq).padStart(12, "0")), { seq, section: record.section, key: record.key, kind: record.deleted ? "DELETE" : "UPSERT", version: record.version, deviceId: "mysql-import", valueJson, createdAt: record.updatedAt });
      }

      tx.set(cursorRef, { ...cursor, headSeq: seq });
    });
  }

  for (let start = 0; start < entry.events.length; start += 400) {
    const batch = db.batch();

    for (const event of entry.events.slice(start, start + 400)) {
      const seconds = event.eventType === "SESSION_FOCUS_TICK" && typeof event.payload?.seconds === "number" ? event.payload.seconds : 0;

      batch.set(base.collection("events").doc(event.clientId), { eventType: event.eventType, conceptId: event.conceptId, occurredAt: event.occurredAt, payload: event.payload ?? {}, focusSeconds: seconds });
    }

    await batch.commit();
  }

  for (const item of entry.feedback) {
    const { id, ...rest } = item;
    const reference = db.collection("feedback").doc(id);

    if (!(await reference.get()).exists) {
      await reference.set({ ...rest, notes: rest.notes ?? "", studentReply: rest.studentReply ?? "", sprintTag: rest.sprintTag ?? "", alignmentStatus: "NOVO" });
    }
  }

  await writeGovernance(db, base, entry);

  result.written = { records: fresh.length, events: entry.events.length, feedback: entry.feedback.length };

  return result;
}

// The governance records keep the moment they were made: a record already in Firestore is replaced only by a copy that
// is not older, exactly the rule the app follows.
export async function writeGovernance(db, base, entry) {
  const docId = (channel, key) => `${channel}__${key}`;
  const writes = [];

  for (const item of entry.governance) {
    const { channel, key, moment } = item;
    const data = { ...item };

    delete data.userId;
    writes.push({ reference: base.collection("govRecords").doc(docId(channel, key)), moment, data });
  }

  for (let start = 0; start < writes.length; start += 100) {
    await db.runTransaction(async (tx) => {
      const current = await Promise.all(writes.slice(start, start + 100).map((write) => tx.get(write.reference)));

      writes.slice(start, start + 100).forEach((write, index) => {
        const stored = current[index].data();

        if (!stored || stored.moment <= write.moment) tx.set(write.reference, write.data);
      });
    });
  }

  for (const item of entry.tombstones) {
    const reference = base.collection("govTombstones").doc(docId(item.channel, item.key));
    const stored = (await reference.get()).data();

    if (!stored || stored.removedAt < item.removedAt) await reference.set({ channel: item.channel, key: item.key, removedAt: item.removedAt });
  }

  if (entry.streak) {
    const reference = base.collection("govMeta").doc("streak");

    if (!(await reference.get()).exists) {
      await reference.set({ currentStreak: entry.streak.currentStreak, lastDateUtc: entry.streak.lastDateUtc, updatedAt: entry.streak.updatedAt });
    }
  }
}

function flags() {
  const out = {};

  for (let index = 2; index < process.argv.length; index += 1) {
    const flag = process.argv[index];

    if (flag === "--yes") out.yes = true;
    else if (flag.startsWith("--")) out[flag.slice(2)] = process.argv[(index += 1)];
  }

  return out;
}

async function main() {
  const args = flags();
  const emulator = Boolean(process.env.FIRESTORE_EMULATOR_HOST);
  const project = args.project ?? process.env.GCLOUD_PROJECT ?? process.env.GOOGLE_CLOUD_PROJECT;

  if (!project) {
    console.error("Uso: node scripts/firebase/migrateFromMysql.mjs --project ID [--yes]");
    process.exit(2);
  }

  const plan = buildPlan(readMysql());
  const apply = emulator || args.yes === true;
  const app = getApps()[0] ?? initializeApp({ projectId: project, ...(emulator ? {} : { credential: applicationDefault() }) });
  const target = { auth: getAuth(app), db: getFirestore(app) };

  console.log(`${apply ? "Migrando" : "Simulação (nada será gravado; use --yes)"} ${plan.length} contas para o projeto ${project}:`);

  for (const entry of plan) {
    const result = await writeAccount(target, entry, apply);

    console.log(`  ${result.email.padEnd(36)} ${result.role.padEnd(9)} auth: ${result.auth.padEnd(10)} registros: ${result.records} · eventos: ${result.events} · feedbacks: ${result.feedback} · governança: ${result.governance}${result.written ? ` → gravados ${result.written.records}/${result.written.events}/${result.written.feedback}` : ""}`);
  }
}

if (import.meta.url === new URL(process.argv[1], "file://").href) {
  main().then(() => process.exit(0), (error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
