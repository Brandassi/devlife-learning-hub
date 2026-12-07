import { API_GOVERNANCE_CONTRACTS } from "./apiGovernanceService";
import { API_REGISTRATION_REQUESTS } from "./apiApprovalService";
import incidentScenarios from "../data/incidentScenarios.json";
import {
  dropClearedRecords, getPendingRemovals, newerOf, pullGovernanceRecords,
  pushGovernanceRecords, scheduleGovernanceSync, settleRemovals,
} from "./governanceSync";

export const ENGINEERING_ACTIVITY_KEY = "devlife.engineering_activity.v1";
export interface EngineeringActivity { id: string; observedAt: string }

function validId(id: string): boolean {
  return API_GOVERNANCE_CONTRACTS.some((item) => id === `lint.${item.id}`) ||
    API_REGISTRATION_REQUESTS.some((item) => id === `report.${item.id}`) ||
    incidentScenarios.some((item) => id === `first-ok.${item.id}` || id === `first-error.${item.id}`) ||
    ["module.1", "module.2", "module.3", "module.4", "studio.sheet", "studio.review", "studio.stress", "studio.circuit"].includes(id);
}

function normalize(items: unknown): Record<string, EngineeringActivity> {
  if (!Array.isArray(items)) throw new Error("Registro de atividades de engenharia inválido.");
  const result: Record<string, EngineeringActivity> = {};
  for (const item of items) {
    if (typeof item?.id !== "string" || !validId(item.id) ||
        typeof item.observedAt !== "string" || Number.isNaN(Date.parse(item.observedAt))) {
      throw new Error("Atividade de engenharia inválida.");
    }
    result[item.id] = newerOf(result[item.id], { id: item.id, observedAt: item.observedAt }, (entry) => entry.observedAt);
  }
  return result;
}

export function readEngineeringActivities(): Record<string, EngineeringActivity> {
  const raw = window.localStorage.getItem(ENGINEERING_ACTIVITY_KEY);
  return normalize(raw ? JSON.parse(raw) : []);
}

export function recordEngineeringActivities(ids: readonly string[]): void {
  const local = readEngineeringActivities();
  const observedAt = new Date().toISOString();
  let changed = false;
  for (const id of ids) {
    if (!validId(id)) throw new Error(`Atividade desconhecida: ${id}`);
    if (!local[id]) {
      local[id] = { id, observedAt };
      changed = true;
    }
  }
  if (!changed) return;
  window.localStorage.setItem(ENGINEERING_ACTIVITY_KEY, JSON.stringify(Object.values(local)));
  void syncEngineeringActivities();
}

export function syncEngineeringActivities(): Promise<void> {
  return scheduleGovernanceSync("activities", async () => {
    const local = readEngineeringActivities();
    const removed = getPendingRemovals("activities");
    const reply = await pushGovernanceRecords("activities", Object.values(local), removed);
    const remote = normalize(reply.records);
    const joined = readEngineeringActivities();
    for (const activity of Object.values(remote)) {
      joined[activity.id] = newerOf(joined[activity.id], activity, (entry) => entry.observedAt);
    }
    const merged = dropClearedRecords(joined, reply.removed, (entry) => entry.observedAt).records;
    window.localStorage.setItem(ENGINEERING_ACTIVITY_KEY, JSON.stringify(Object.values(merged)));
    settleRemovals("activities", removed.map((entry) => entry.id));
  });
}

export async function fetchEngineeringActivitiesFor(userId: string): Promise<Record<string, EngineeringActivity>> {
  return normalize((await pullGovernanceRecords("activities", userId)).records);
}

export function summarizeEngineeringActivities(activities: Record<string, EngineeringActivity>) {
  const has = (id: string) => Boolean(activities[id]);
  const modules = [1, 2, 3, 4].filter((number) => has(`module.${number}`)).length;
  const sheet = has("studio.sheet");
  const stress = has("studio.stress");
  return {
    lintedCount: API_GOVERNANCE_CONTRACTS.filter((item) => has(`lint.${item.id}`)).length,
    reportsCount: API_REGISTRATION_REQUESTS.filter((item) => has(`report.${item.id}`)).length,
    modulesCompleted: modules + (modules === 4 && has("studio.review") && stress ? 1 : 0),
    sheet, stress, circuit: has("studio.circuit"),
  };
}
