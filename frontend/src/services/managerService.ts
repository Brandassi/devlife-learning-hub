import { api } from "../platform/auth/authClient";
import { notify } from "../platform/notifications/notify";

export type AlignmentStatus = "NOVO" | "CIENTE" | "EM_DISCUSSAO";

export interface ManagerFeedbackRecord {
  id: string;
  studentId: string;
  managerId: string;
  managerName: string;
  goal: string;
  notes: string;
  studentReply: string;
  studentAckAt: string | null;
  sprintTag: string;
  feedbackType: string;
  status: string;
  alignmentStatus: AlignmentStatus;
  createdAt: string;
  updatedAt: string;
}

export interface SaveManagerFeedbackInput {
  studentId: string;
  goal: string;
  notes?: string;
  sprintTag?: string;
}

export async function getManagerFeedback(studentId: string): Promise<ManagerFeedbackRecord | null> {
  try {
    const response = await api<{ feedback: ManagerFeedbackRecord | null }>(
      `manager/feedback/${encodeURIComponent(studentId)}`,
    );
    return response.feedback ?? null;
  } catch {
    return null;
  }
}

// Like getManagerFeedbackHistory, but a failure is raised instead of looking like an empty history.
export async function loadManagerFeedbackHistory(
  studentId: string,
): Promise<ManagerFeedbackRecord[]> {
  const response = await api<{ history: ManagerFeedbackRecord[] }>(
    `manager/feedback/${encodeURIComponent(studentId)}/history`,
  );
  return response.history ?? [];
}

export async function getManagerFeedbackHistory(
  studentId: string,
): Promise<ManagerFeedbackRecord[]> {
  try {
    return await loadManagerFeedbackHistory(studentId);
  } catch {
    return [];
  }
}

export async function saveManagerFeedback(
  input: SaveManagerFeedbackInput,
): Promise<ManagerFeedbackRecord> {
  const response = await api<{ feedback: ManagerFeedbackRecord }>("manager/feedback", {
    method: "POST",
    body: input,
  });
  notify.feedbackSaved();
  return response.feedback;
}

export async function ackFeedback(feedbackId: string): Promise<ManagerFeedbackRecord> {
  const response = await api<{ feedback: ManagerFeedbackRecord }>(
    `manager/feedback/${encodeURIComponent(feedbackId)}/ack`,
    { method: "POST", body: { status: "ACKNOWLEDGED" } },
  );
  notify.feedbackAcknowledged();
  return response.feedback;
}

export async function replyFeedback(
  feedbackId: string,
  reply: string,
): Promise<ManagerFeedbackRecord> {
  const response = await api<{ feedback: ManagerFeedbackRecord }>(
    `manager/feedback/${encodeURIComponent(feedbackId)}/reply`,
    { method: "POST", body: { reply } },
  );
  notify.feedbackReplied();
  return response.feedback;
}

export async function updateFeedbackStatus(
  feedbackId: string,
  status: "ACTIVE" | "ARCHIVED" | "ACKNOWLEDGED",
): Promise<ManagerFeedbackRecord> {
  const response = await api<{ feedback: ManagerFeedbackRecord }>(
    `manager/feedback/${encodeURIComponent(feedbackId)}/status`,
    { method: "PATCH", body: { status } },
  );
  return response.feedback;
}
