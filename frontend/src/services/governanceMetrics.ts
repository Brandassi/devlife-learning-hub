import { fetchApprovalDecisionsFor, getGovernanceInboxSummary, summarizeApprovalDecisions, syncApprovalDecisions } from "./apiApprovalService";
import { fetchAuditedContractsFor, getAuditedContractsSummary, summarizeAudits, syncAuditedContracts } from "./apiGovernanceService";
import { isGovernanceSyncEnabled } from "./governanceSync";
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
  inbox: { resolvedCount: number; totalCount: number; accuracyPercent: number };
  audits: { auditedCount: number; totalCount: number };
  incidents: {
    resolvedCount: number;
    totalCount: number;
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
  }));

  let streak: IncidentStreakRecord | null = null;
  let streakUnreadable = false;

  try {
    streak = getStreakRecord(getDailyIncidentHistory());
  } catch (error) {
    console.error("[devlife] Histórico de resoluções diárias ilegível:", error);
    streakUnreadable = true;
  }

  return {
    inbox: getGovernanceInboxSummary(),
    audits: getAuditedContractsSummary(),
    incidents: { ...summarizeIncidentResolutions(resolutions), streak, ...(streakUnreadable ? { streakUnreadable } : {}) },
    source: "local",
  };
}

async function readServerGovernanceMetrics(userId: string): Promise<GovernanceMetrics> {
  const [decisions, audits, incidents] = await Promise.all([
    fetchApprovalDecisionsFor(userId),
    fetchAuditedContractsFor(userId),
    fetchIncidentStateFor(userId),
  ]);

  return {
    inbox: summarizeApprovalDecisions(decisions),
    audits: summarizeAudits(audits),
    incidents: { ...summarizeIncidentResolutions(incidents.resolutions), streak: incidents.streak },
    source: "server",
  };
}

// Somebody else's numbers exist only on the server: if it cannot be asked, this fails (it never answers zeros).
export async function loadGovernanceMetrics(userId: string, isOwn: boolean): Promise<GovernanceMetrics> {
  if (isGovernanceSyncEnabled()) {
    try {
      return await readServerGovernanceMetrics(userId);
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
export async function startGovernanceSync(): Promise<void> {
  await Promise.all([syncApprovalDecisions(), syncIncidentResolutions(), syncAuditedContracts()]);
}
