import { usesJavaBridge } from "../persistence/config";
import exercisesJson from "../generated/exercises.json";
import { concepts as generatedConcepts } from "./generatedData";
import { resolveChallengeForConcept } from "./lessonChallengesCatalog";
import type { LessonPrReviewChallenge } from "./lessonChallengesCatalog";
import type {
  CodeChallengeRequirement,
  Exercise,
  ExerciseAnswer,
  ExerciseGrade,
} from "../types/Exercise";

// Exercises come from the generated exercises.json. The JSON cannot express the
// exercise union, so every record is validated here: invalid ones are dropped
// instead of breaking the concept page.

const DEFAULT_POINTS = {
  "multiple-choice": 10,
  "code-reading": 10,
  "code-challenge": 20,
  "code-completion": 20,
} as const;

// Marks the blank of a code-completion snippet.
export const CODE_BLANK = "___";

type RawRecord = Record<string, unknown>;

function isRecord(value: unknown): value is RawRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isString(value: unknown): value is string {
  return typeof value === "string" && value.trim() !== "";
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.length > 0 && value.every(isString);
}

function isValidPattern(pattern: string, flags: string | undefined): boolean {
  try {
    new RegExp(pattern, flags);

    return true;
  } catch {
    return false;
  }
}

function toRequirements(value: unknown): CodeChallengeRequirement[] | null {
  if (!Array.isArray(value) || value.length === 0) {
    return null;
  }

  const requirements: CodeChallengeRequirement[] = [];

  for (const item of value) {
    if (!isRecord(item) || !isString(item.pattern) || !isString(item.message)) {
      return null;
    }

    const flags = isString(item.flags) ? item.flags : undefined;

    if (!isValidPattern(item.pattern, flags)) {
      return null;
    }

    requirements.push({ pattern: item.pattern, flags, message: item.message });
  }

  return requirements;
}

function toExercise(raw: unknown): Exercise | null {
  if (
    !isRecord(raw) ||
    !isString(raw.id) ||
    !isString(raw.conceptId) ||
    !isString(raw.prompt)
  ) {
    return null;
  }

  const base = {
    id: raw.id,
    conceptId: raw.conceptId,
    prompt: raw.prompt,
    explanation: isString(raw.explanation) ? raw.explanation : undefined,
    hint: isString(raw.hint) ? raw.hint : undefined,
  };
  const points = (type: keyof typeof DEFAULT_POINTS) =>
    typeof raw.points === "number" && raw.points > 0
      ? raw.points
      : DEFAULT_POINTS[type];

  switch (raw.type) {
    case "multiple-choice": {
      const { options, correctIndex } = raw;

      if (
        !isStringArray(options) ||
        options.length < 2 ||
        typeof correctIndex !== "number" ||
        !Number.isInteger(correctIndex) ||
        correctIndex < 0 ||
        correctIndex >= options.length
      ) {
        return null;
      }

      // The reason of each option only counts when there is one for every option.
      const optionExplanations =
        Array.isArray(raw.optionExplanations) &&
        raw.optionExplanations.length === options.length &&
        raw.optionExplanations.every(isString)
          ? (raw.optionExplanations as string[])
          : undefined;

      return {
        ...base,
        type: "multiple-choice",
        points: points("multiple-choice"),
        options,
        correctIndex,
        ...(isString(raw.code) ? { code: raw.code } : {}),
        ...(optionExplanations === undefined ? {} : { optionExplanations }),
      };
    }

    case "code-reading": {
      if (!isString(raw.code) || !isStringArray(raw.acceptedAnswers)) {
        return null;
      }

      return {
        ...base,
        type: "code-reading",
        points: points("code-reading"),
        language: isString(raw.language) ? raw.language : "java",
        code: raw.code,
        acceptedAnswers: raw.acceptedAnswers,
      };
    }

    case "code-challenge": {
      const requirements = toRequirements(raw.requirements);

      if (!requirements || !isString(raw.solution)) {
        return null;
      }

      return {
        ...base,
        type: "code-challenge",
        points: points("code-challenge"),
        language: isString(raw.language) ? raw.language : "java",
        starterCode: typeof raw.starterCode === "string" ? raw.starterCode : "",
        requirements,
        solution: raw.solution,
      };
    }

    case "code-completion": {
      if (
        !isString(raw.code) ||
        !raw.code.includes(CODE_BLANK) ||
        !isString(raw.expectedCompletion)
      ) {
        return null;
      }

      // Answers are compared after trimming the input, so they are trimmed too.
      const accepted = Array.isArray(raw.acceptedAnswers)
        ? raw.acceptedAnswers.filter(isString).map((a) => a.trim())
        : [];
      const expected = raw.expectedCompletion.trim();

      return {
        ...base,
        type: "code-completion",
        points: points("code-completion"),
        language: isString(raw.language) ? raw.language : "java",
        code: raw.code,
        expectedCompletion: expected,
        acceptedAnswers: accepted.includes(expected)
          ? accepted
          : [expected, ...accepted],
      };
    }

    default:
      return null;
  }
}

const rawExercises: unknown = exercisesJson;

if (!Array.isArray(rawExercises)) {
  throw new Error("Invalid generated/exercises.json: expected an array.");
}

const exercises: Exercise[] = [];
const exerciseIds = new Set<string>();

for (const [index, raw] of rawExercises.entries()) {
  const exercise = toExercise(raw);

  if (!exercise) {
    console.error(
      `Skipping invalid exercise at index ${index} in generated/exercises.json.`,
    );
    continue;
  }

  // Ids identify stored results, so a repeated id would mix two exercises up.
  if (exerciseIds.has(exercise.id)) {
    console.error(
      `Skipping duplicate exercise id "${exercise.id}" at index ${index} in generated/exercises.json.`,
    );
    continue;
  }

  exerciseIds.add(exercise.id);
  exercises.push(exercise);
}

const exercisesByConceptId = new Map<string, Exercise[]>();
const exercisesById = new Map<string, Exercise>();

for (const exercise of exercises) {
  exercisesById.set(exercise.id, exercise);
  exercisesByConceptId.set(exercise.conceptId, [
    ...(exercisesByConceptId.get(exercise.conceptId) ?? []),
    exercise,
  ]);
}

const NO_EXERCISES: readonly Exercise[] = [];

export function getExerciseById(exerciseId: string): Exercise | null {
  return exercisesById.get(exerciseId) ?? null;
}

export function getAllExercises(): readonly Exercise[] {
  return exercises;
}

// What a stored result is bound to. Only the fields that decide
// whether an answer is right take part, so editorial changes (prompt,
// explanation, code, points...) never invalidate progress, while a changed
// answer key does.
function hashText(text: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;

  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);

    h1 = Math.imul(h1 ^ code, 2654435761);
    h2 = Math.imul(h2 ^ code, 1597334677);
  }

  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);

  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

const FINGERPRINT_PREFIX = "v2:";

function getGradingFields(exercise: Exercise): unknown[] {
  switch (exercise.type) {
    case "multiple-choice":
      return [exercise.id, exercise.correctIndex, exercise.options];

    case "code-reading":
      return [exercise.id, [...exercise.acceptedAnswers].sort()];

    case "code-completion":
      return [
        exercise.id,
        exercise.expectedCompletion,
        [...exercise.acceptedAnswers].sort(),
      ];

    case "code-challenge":
      return [exercise.id, exercise.requirements];
  }
}

export function getExerciseFingerprint(exercise: Exercise): string {
  return (
    FINGERPRINT_PREFIX +
    hashText(JSON.stringify([exercise.type, ...getGradingFields(exercise)]))
  );
}

// Before v2 the fingerprint was the whole exercise JSON: such records are
// migrated instead of dropped when an editorial change moved it.
export function isLegacyFingerprint(fingerprint: string): boolean {
  return !fingerprint.startsWith(FINGERPRINT_PREFIX);
}

export function getLegacyExerciseFingerprint(exercise: Exercise): string {
  return JSON.stringify(exercise);
}

// Kept in file order, which is the order they are presented in.
export function getExercisesByConceptId(conceptId: string): readonly Exercise[] {
  return exercisesByConceptId.get(conceptId) ?? NO_EXERCISES;
}

function normalizeOutput(text: string): string {
  return text.trim().replace(/\s+/g, " ").toLowerCase();
}

function normalizeCompletionAnswer(answer: string, exercise: Extract<Exercise, { type: "code-completion" }>): string {
  const normalized = answer.trim().replace(/\s+/g, " ");

  if (/\bextens[aã]o\b/i.test(exercise.prompt) && /^[A-Za-z0-9]+$/.test(exercise.expectedCompletion)) {
    return normalized.replace(/^\./, "").toLowerCase();
  }

  return normalized;
}

// Comments must not be able to satisfy a requirement.
function stripComments(code: string): string {
  return code.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/\/\/.*$/gm, " ");
}

// Pure and deterministic: user code is never executed.
export function gradeExercise(
  exercise: Exercise,
  answer: ExerciseAnswer,
): ExerciseGrade {
  switch (exercise.type) {
    case "multiple-choice":
      return {
        correct: answer === String(exercise.correctIndex),
        unmet: [],
      };

    case "code-reading": {
      const given = normalizeOutput(answer);

      return {
        correct: exercise.acceptedAnswers.some(
          (accepted) => normalizeOutput(accepted) === given,
        ),
        unmet: [],
      };
    }

    case "code-completion":
      return {
        correct: exercise.acceptedAnswers.some(
          (accepted) =>
            normalizeCompletionAnswer(accepted, exercise) ===
            normalizeCompletionAnswer(answer, exercise),
        ),
        unmet: [],
      };

    case "code-challenge": {
      const code = stripComments(answer);
      const unmet = exercise.requirements
        .filter(
          ({ pattern, flags }) => !new RegExp(pattern, flags).test(code),
        )
        .map(({ message }) => message);

      return { correct: code.trim() !== "" && unmet.length === 0, unmet };
    }
  }
}

// ---------------------------------------------------------------------------
// Sistema de Desafios Técnicos de Fixação por Aula (PR Review Lab)
// Desacoplado de exercises.json — alimentado por lessonChallengesCatalog.ts
// ---------------------------------------------------------------------------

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
  generatedConcepts.map((c) => [c.id, { title: c.title, areaId: c.areaId }]),
);

function mapPrReviewToCodeChallenge(pr: LessonPrReviewChallenge): CodeChallenge {
  return {
    id: `pr-review-${pr.conceptId}`,
    conceptId: pr.conceptId,
    prTitle: pr.prTitle,
    question: pr.question,
    codeSnippet: pr.codeSnippet,
    correctIndex: pr.correctIndex,
    explanation: pr.explanation,
    options: pr.options.map((text, idx) => {
      const isCorrect = idx === pr.correctIndex;
      // With the reason of each option the answer explains itself; without it, a wrong one points back to the review.
      const own = pr.optionExplanations?.[idx];

      return {
        id: String(idx),
        text,
        isCorrect,
        explanation: own
          ? own
          : isCorrect
            ? pr.explanation
            : `Este apontamento não corrige a vulnerabilidade/bug arquitetural do PR. Revise o código com atenção e tente de novo.`,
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
  const all = getStoredChallengeResults();
  return all[conceptId] ?? null;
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
  const prev = currentAll[challenge.conceptId];
  const attempts = (prev?.attempts ?? 0) + 1;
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
        JSON.stringify({
          ...currentAll,
          [challenge.conceptId]: result,
        }),
      );
    } catch {
      // Ignore storage write errors.
    }
  }

  notifyChallengeListeners();

  // Sincronização assíncrona com a API (/api/exercises/attempts) para gravação em exercise_attempts no MySQL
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
    // Falha silenciosa se o servidor estiver offline ou em modo local.
  }
}
