import { usesJavaBridge } from "../persistence/config";
import { concepts as generatedConcepts } from "./generatedData";
import { resolveChallengeForConcept } from "./lessonChallengesCatalog";
import type { LessonPrReviewChallenge } from "./lessonChallengesCatalog";

export type { LessonPrReviewChallenge } from "./lessonChallengesCatalog";
export { resolveChallengeForConcept } from "./lessonChallengesCatalog";

export interface CodeChallengeOption {
  id: string;
  text: string;
  isCorrect: boolean;
  explanation: string;
}

export interface CodeChallenge {
  id: string;
  conceptId: string;
  prTitle: string;
  question: string;
  codeSnippet: string;
  options: CodeChallengeOption[];
  correctIndex: number;
  explanation: string;
}

export interface StoredChallengeResult {
  challengeId: string;
  conceptId: string;
  selectedOptionId: string;
  correct: boolean;
  attempts: number;
  score: number;
  lastAttemptAt: string;
}

export const EXERCISE_RESULTS_STORAGE_KEY = "devlife.exercise_results.v1";

const conceptMetaById = new Map(
  generatedConcepts.map((concept) => [concept.id, { title: concept.title, areaId: concept.areaId }]),
);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function mapPrReviewToCodeChallenge(pr: LessonPrReviewChallenge): CodeChallenge {
  return {
    id: `pr-review-${pr.conceptId}`,
    conceptId: pr.conceptId,
    prTitle: pr.prTitle,
    question: pr.question,
    codeSnippet: pr.codeSnippet,
    correctIndex: pr.correctIndex,
    explanation: pr.explanation,
    options: pr.options.map((text, index) => {
      const isCorrect = index === pr.correctIndex;
      const own = pr.optionExplanations?.[index];

      return {
        id: String(index),
        text,
        isCorrect,
        explanation: own
          ? own
          : isCorrect
            ? pr.explanation
            : "Este apontamento não corrige a vulnerabilidade/bug arquitetural do PR. Revise o código com atenção e tente de novo.",
      };
    }),
  };
}

export function getCodeChallengeForConcept(
  conceptId: string,
  conceptTitle?: string,
  areaId?: string,
): CodeChallenge {
  const meta = conceptMetaById.get(conceptId);
  const prChallenge = resolveChallengeForConcept(
    conceptId,
    conceptTitle ?? meta?.title ?? conceptId,
    areaId ?? meta?.areaId ?? "fundamentals",
  );

  return mapPrReviewToCodeChallenge(prChallenge);
}

export function getAllCodeChallenges(): CodeChallenge[] {
  return generatedConcepts.map((concept) =>
    getCodeChallengeForConcept(concept.id, concept.title, concept.areaId),
  );
}

const challengeListeners = new Set<() => void>();
let challengeRevision = 0;
const challengeResultCache = new Map<
  string,
  { revision: number; value: StoredChallengeResult | null }
>();

export function subscribeToChallengeResults(listener: () => void): () => void {
  challengeListeners.add(listener);

  return () => {
    challengeListeners.delete(listener);
  };
}

function notifyChallengeListeners(): void {
  challengeRevision += 1;
  challengeResultCache.clear();
  challengeListeners.forEach((listener) => listener());
}

export function getStoredChallengeResults(): Record<string, StoredChallengeResult> {
  if (typeof window === "undefined" || !window.localStorage) {
    return {};
  }

  try {
    const raw = window.localStorage.getItem(EXERCISE_RESULTS_STORAGE_KEY);
    if (!raw) {
      return {};
    }

    const parsed: unknown = JSON.parse(raw);
    if (isRecord(parsed)) {
      return parsed as Record<string, StoredChallengeResult>;
    }
  } catch {
    // Ignore storage read errors.
  }

  return {};
}

function computeConceptChallengeResult(conceptId: string): StoredChallengeResult | null {
  return getStoredChallengeResults()[conceptId] ?? null;
}

export function getConceptChallengeResult(conceptId: string): StoredChallengeResult | null {
  const cached = challengeResultCache.get(conceptId);
  if (cached && cached.revision === challengeRevision) {
    return cached.value;
  }

  const value = computeConceptChallengeResult(conceptId);
  challengeResultCache.set(conceptId, { revision: challengeRevision, value });

  return value;
}

export function recordCodeChallengeAttempt(
  challenge: CodeChallenge,
  selectedOptionId: string,
): { option: CodeChallengeOption; result: StoredChallengeResult } | null {
  const option = challenge.options.find((item) => item.id === selectedOptionId);
  if (!option) {
    return null;
  }

  const currentAll = getStoredChallengeResults();
  const previous = currentAll[challenge.conceptId];
  const attempts = (previous?.attempts ?? 0) + 1;
  const now = new Date().toISOString();
  const score = option.isCorrect ? 10 : 0;
  const result: StoredChallengeResult = {
    challengeId: challenge.id,
    conceptId: challenge.conceptId,
    selectedOptionId: option.id,
    correct: option.isCorrect,
    attempts,
    score,
    lastAttemptAt: now,
  };

  if (typeof window !== "undefined" && window.localStorage) {
    try {
      window.localStorage.setItem(
        EXERCISE_RESULTS_STORAGE_KEY,
        JSON.stringify({ ...currentAll, [challenge.conceptId]: result }),
      );
    } catch {
      // Ignore storage write errors.
    }
  }

  notifyChallengeListeners();
  void syncChallengeAttemptToServer({
    exerciseId: challenge.id,
    conceptId: challenge.conceptId,
    correct: option.isCorrect,
    attempts,
    score,
    lastAnswer: option.id,
    lastAttemptAt: now,
  });

  return { option, result };
}

async function syncChallengeAttemptToServer(payload: {
  exerciseId: string;
  conceptId: string;
  correct: boolean;
  attempts: number;
  score: number;
  lastAnswer: string;
  lastAttemptAt: string;
  exerciseFingerprint?: string;
}): Promise<void> {
  if (!usesJavaBridge() || typeof window === "undefined" || typeof fetch !== "function") {
    return;
  }

  try {
    const token =
      window.localStorage.getItem("devlife.auth.token.v1") ??
      window.sessionStorage.getItem("devlife.auth.token.v1");
    if (!token) {
      return;
    }

    const origin = window.location?.origin ? window.location.origin.replace(/\/+$/, "") : "";
    await fetch(`${origin}/api/exercises/attempts`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    });
  } catch {
    // The local result remains usable when the server is offline.
  }
}
