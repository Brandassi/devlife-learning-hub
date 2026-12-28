import { fetchAuditedContractsFor, loadAuditedContracts, summarizeAudits, syncAuditedContracts } from "./apiGovernanceService";
import { fetchEngineeringActivitiesFor, readEngineeringActivities, summarizeEngineeringActivities, syncEngineeringActivities } from "./engineeringActivityService";
import type { EngineeringActivity } from "./engineeringActivityService";
import { hasGovernancePendingWork, isGovernanceSyncEnabled } from "./governanceSync";
import type { GovernanceChannel } from "./governanceSync";
import {
  fetchIncidentStateFor,
  getDailyIncidentHistory,
  getIncidentResolutions,
  getStreakRecord,
  summarizeIncidentResolutions,
  syncIncidentResolutions,
} from "./incidentLabService";
import type { IncidentStreakRecord } from "./incidentLabService";

// The governance and War Room numbers of a person, for leadership: read from the bridge (MySQL), so they are the same
// from any device. The browser's own copy is only a fallback for the person's own numbers when the bridge is away.

export interface GovernanceMetrics {
  audits: { auditedCount: number; totalCount: number; accuracyPercent?: number | null };
  activities?: ReturnType<typeof summarizeEngineeringActivities> | null;
  incidents: {
    resolvedCount: number;
    totalCount: number;
    firstAttemptAccuracyPercent?: number | null;
    // The run of daily days that ends at its lastDateUtc (effectiveStreak says whether it is still alive).
    streak: IncidentStreakRecord | null;
    // This browser's own history of daily resolutions could not be read.
    streakUnreadable?: boolean;
  };
  // Where the numbers come from: the server, or this browser's own copy.
  source: "server" | "local";
}

export function readLocalGovernanceMetrics(): GovernanceMetrics {
  const resolutions = Object.values(getIncidentResolutions()).map((item) => ({
    incidentId: item.scenarioId,
    isCorrect: item.resolved,
    attempts: item.attempts,
    attemptsKnown: item.attemptsKnown,
  }));
  const audits = Object.values(loadAuditedContracts());

  let streak: IncidentStreakRecord | null = null;
  let streakUnreadable = false;

  try {
    streak = getStreakRecord(getDailyIncidentHistory());
  } catch (error) {
    console.error("[devlife] Histórico de resoluções diárias ilegível:", error);
    streakUnreadable = true;
  }

  const activities = readLocalActivities();
  return {
    audits: { ...summarizeAudits(audits), accuracyPercent: auditAccuracy(audits) },
    activities: activities ? summarizeEngineeringActivities(activities) : null,
    incidents: { ...summarizeIncidentResolutions(resolutions), firstAttemptAccuracyPercent: firstAttemptAccuracy(resolutions, activities), streak, ...(streakUnreadable ? { streakUnreadable } : {}) },
    source: "local",
  };
}

function firstAttemptAccuracy(items: readonly { incidentId: string; isCorrect: boolean; attempts: number; attemptsKnown?: boolean }[], activities: Record<string, EngineeringActivity> | null): number | null {
  let known = 0;
  let correct = 0;
  for (const item of items) {
    const success = Boolean(activities?.[`first-ok.${item.incidentId}`]);
    const failure = Boolean(activities?.[`first-error.${item.incidentId}`]);
    if (success && failure) continue;
    if (success || failure || (item.attemptsKnown !== false && item.attempts === 1)) {
      known++;
      if (success || (!failure && item.isCorrect)) correct++;
    }
  }
  return known ? Math.round(correct / known * 100) : null;
}

function auditAccuracy(items: readonly { attempts: number }[]): number | null {
  const attempts = items.reduce((sum, item) => sum + item.attempts, 0);
  return attempts ? Math.round(items.length / attempts * 100) : null;
}

function readLocalActivities(): Record<string, EngineeringActivity> | null {
  try {
    return readEngineeringActivities();
  } catch (error) {
    console.error("[devlife] Atividades de engenharia indisponíveis:", error);
    return null;
  }
}

async function readServerGovernanceMetrics(userId: string, isOwn: boolean): Promise<GovernanceMetrics> {
  const [audits, incidents, activities] = await Promise.all([
    fetchAuditedContractsFor(userId),
    fetchIncidentStateFor(userId),
    fetchEngineeringActivitiesFor(userId).catch((error: unknown) => {
      console.warn("[devlife] Atividades de engenharia indisponíveis no servidor:", error);
      return null;
    }),
  ]);

  let effectiveActivities = activities;
  if (activities && isOwn) {
    try {
      effectiveActivities = { ...activities, ...readEngineeringActivities() };
    } catch (error) {
      console.error("[devlife] Cache de atividades de engenharia indisponível:", error);
    }
  }
  return {
    audits: { ...summarizeAudits(audits), accuracyPercent: auditAccuracy(audits) },
    activities: effectiveActivities ? summarizeEngineeringActivities(effectiveActivities) : null,
    incidents: { ...summarizeIncidentResolutions(incidents.resolutions), firstAttemptAccuracyPercent: firstAttemptAccuracy(incidents.resolutions, effectiveActivities), streak: incidents.streak },
    source: "server",
  };
}

// Somebody else's numbers exist only on the server: if it cannot be asked, this fails (it never answers zeros).
export async function loadGovernanceMetrics(userId: string, isOwn: boolean): Promise<GovernanceMetrics> {
  if (isGovernanceSyncEnabled()) {
    try {
      return await readServerGovernanceMetrics(userId, isOwn);
    } catch (error) {
      if (!isOwn) {
        throw error;
      }

      console.warn("[devlife] Métricas de governança do servidor indisponíveis; usando o cache deste navegador:", error);
    }
  } else if (!isOwn) {
    throw new Error("As métricas de outro colaborador exigem o servidor (storage.mode=hybrid ou mysql).");
  }

  return readLocalGovernanceMetrics();
}

// When the person's data is brought up to date: what this device holds goes up, what the server holds comes down.
// Only channels with unsent work are touched at boot; opening each page syncs its own channel on demand.
export async function startGovernanceSync(): Promise<void> {
  const syncs: Record<GovernanceChannel, () => Promise<void>> = {
    incidents: syncIncidentResolutions,
    audits: syncAuditedContracts,
    activities: syncEngineeringActivities,
  };
  const pending = (Object.keys(syncs) as GovernanceChannel[]).filter(hasGovernancePendingWork);

  await Promise.all(pending.map((channel) => syncs[channel]()));
}
