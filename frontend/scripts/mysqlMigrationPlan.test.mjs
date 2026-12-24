import assert from "node:assert/strict";
import test from "node:test";
import { buildPlan } from "./firebase/migrateFromMysql.mjs";

const user = (id, firstName) => ({ id, firstName, lastName: "Silva", username: firstName.toLowerCase(), email: `${firstName.toLowerCase()}@x.com`, role: "STUDENT", status: "ACTIVE" });

test("the MySQL migration plan groups records, events and feedback under the account that owns them", () => {
  const plan = buildPlan({
    users: [user("u1", "Ana"), user("u2", "Bia"), user("m1", "Gestor")],
    records: [
      { userId: "u1", section: "progress", key: "a", version: 2, payload: {} },
      { userId: "u1", section: "notes", key: "b", version: 1, payload: "x" },
      { userId: "u2", section: "reviews", key: "c", version: 1, payload: {} },
    ],
    events: [{ userId: "u2", clientId: "e1", eventType: "LESSON_STARTED", payload: {} }],
    feedback: [{ id: "f1", studentId: "u1", managerId: "m1", goal: "g" }],
  });
  const byId = new Map(plan.map((entry) => [entry.user.id, entry]));

  assert.equal(plan.length, 3);
  assert.equal(byId.get("u1").records.length, 2);
  assert.equal(byId.get("u2").records.length, 1);
  assert.equal(byId.get("u2").events.length, 1);
  assert.equal(byId.get("m1").records.length, 0);
  assert.equal(byId.get("u1").feedback[0].managerName, "Gestor Silva");
  assert.equal(byId.get("u2").feedback.length, 0);
});

test("a feedback written by a leader that is no longer in the list still gets a readable name", () => {
  const [entry] = buildPlan({ users: [user("u1", "Ana")], records: [], events: [], feedback: [{ id: "f1", studentId: "u1", managerId: "gone", goal: "g" }] });

  assert.equal(entry.feedback[0].managerName, "Liderança");
});
