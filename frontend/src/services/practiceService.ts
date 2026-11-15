import type {
  Exercise,
  ExerciseAnswer,
  ExerciseGrade,
  ExerciseResult,
  PracticeStats,
} from "../types/Exercise";
import {
  getExerciseById,
  getExerciseFingerprint,
  getExercisesByConceptId,
  gradeExercise,
  isLegacyFingerprint,
} from "./exerciseService";
import { awardCorrectExerciseXP, registerLegacyXPSource } from "./xpService";
import { recordLearningEvent } from "../persistence/learningEventDispatcher";

// Practice progress lives next to the learner, in localStorage, one result per
// exercise. It is independent from the video progress: answering exercises
// never changes a concept's status.
//
// Future review scheduling: it should only need to read this module. Results
// carry the latest correctness, the attempt count and the attempt time, stats
// carry accuracy and the last practice time, and subscribeToPractice notifies
// every change.

const STORAGE_KEY = "devlife.practice.v1";
const STORAGE_VERSION = 1;

interface StoredPractice {
  version: typeof STORAGE_VERSION;
  results: Record<string, StoredExerciseResult>;
}

interface StoredExerciseResult extends ExerciseResult {
  exerciseFingerprint?: string;
}

const listeners = new Set<() => void>();
const statsCache = new Map<string, { revision: number; stats: PracticeStats }>();

let results: Map<string, ExerciseResult> | null = null;
let revision = 0;
// Set when records saved with an older fingerprint format were kept: the store
// is written again so they are bound to the current one.
let needsRewrite = false;

function toResult(value: unknown): ExerciseResult | null {
  if (typeof value !== "object" || value === null) {
    return null;
  }

  const { correct, attempts, score, lastAnswer, lastAttemptAt } =
    value as Partial<ExerciseResult>;

  if (
    typeof correct !== "boolean" ||
    typeof attempts !== "number" ||
    !Number.isFinite(attempts) ||
    typeof score !== "number" ||
    !Number.isFinite(score) ||
    typeof lastAnswer !== "string" ||
    typeof lastAttemptAt !== "string"
  ) {
    return null;
  }

  return { correct, attempts, score, lastAnswer, lastAttemptAt };
}

// A result stays valid while it still agrees with the exercise. Records saved
// with the old whole-exercise fingerprint cannot be compared field by field, so
// they are kept when re-grading their answer gives the stored verdict.
function isResultValid(
  exercise: Exercise,
  result: ExerciseResult,
  savedFingerprint: string | undefined,
): boolean {
  if (gradeExercise(exercise, result.lastAnswer).correct !== result.correct) {
    return false;
  }

  if (savedFingerprint === undefined || isLegacyFingerprint(savedFingerprint)) {
    needsRewrite = true;

    return true;
  }

  return savedFingerprint === getExerciseFingerprint(exercise);
}

function readStored(): Map<string, ExerciseResult> {
  const loaded = new Map<string, ExerciseResult>();

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const stored: Partial<StoredPractice> | null =
      raw === null ? null : JSON.parse(raw);

    if (
      stored?.version === STORAGE_VERSION &&
      typeof stored.results === "object" &&
      stored.results !== null
    ) {
      for (const [id, value] of Object.entries(stored.results)) {
        const result = toResult(value);
        const exercise = getExerciseById(id);

        if (!result || !exercise) {
          continue;
        }

        const rawFingerprint =
          typeof value === "object" &&
          value !== null &&
          "exerciseFingerprint" in value
            ? value.exerciseFingerprint
            : undefined;
        const savedFingerprint =
          typeof rawFingerprint === "string" ? rawFingerprint : undefined;

        if (!isResultValid(exercise, result, savedFingerprint)) {
          continue;
        }

        loaded.set(id, {
          ...result,
          score: result.correct ? exercise.points : 0,
        });
      }
    }
  } catch {
    // Unavailable storage or corrupted JSON: behave as if nothing was saved.
  }

  return loaded;
}

function getResults(): Map<string, ExerciseResult> {
  if (!results) {
    results = readStored();

    if (needsRewrite) {
      needsRewrite = false;
      writeStored();
    }
  }

  return results;
}

function writeStored(): void {
  const storedResults: Record<string, StoredExerciseResult> = {};

  for (const [id, result] of getResults()) {
    const exercise = getExerciseById(id);

    if (exercise) {
      storedResults[id] = {
        ...result,
        exerciseFingerprint: getExerciseFingerprint(exercise),
      };
    }
  }

  const stored: StoredPractice = {
    version: STORAGE_VERSION,
    results: storedResults,
  };

  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(stored));
  } catch {
    // Quota or privacy mode: practice still works for this session in memory.
  }
}

function publish(): void {
  revision += 1;
  listeners.forEach((listener) => listener());
}

export function subscribeToPractice(listener: () => void): () => void {
  listeners.add(listener);

  return () => listeners.delete(listener);
}

if (typeof window !== "undefined") {
  // Keeps several open tabs in sync.
  window.addEventListener("storage", (event) => {
    if (event.key === STORAGE_KEY || event.key === null) {
      results = null;
      publish();
    }
  });
}

registerLegacyXPSource(() =>
  [...getResults()].flatMap(([id, result]) => {
    const exercise = getExerciseById(id);

    return result.correct && exercise
      ? [{ exercise, at: result.lastAttemptAt }]
      : [];
  }),
);

// Keeps its identity until the exercise is answered again, so it works as a
// store snapshot.
export function getExerciseResult(exerciseId: string): ExerciseResult | null {
  return getResults().get(exerciseId) ?? null;
}

// Grades the answer and records the attempt. The latest attempt decides the
// result, so a wrong retry after a correct answer is a wrong answer.
export function submitAnswer(
  exercise: Exercise,
  answer: ExerciseAnswer,
): ExerciseGrade {
  const grade = gradeExercise(exercise, answer);

  if (grade.correct) {
    awardCorrectExerciseXP(exercise);
  }

  const attempts = (getResults().get(exercise.id)?.attempts ?? 0) + 1;
  const score = grade.correct ? exercise.points : 0;

  getResults().set(exercise.id, {
    correct: grade.correct,
    attempts,
    score,
    lastAnswer: answer,
    lastAttemptAt: new Date().toISOString(),
  });
  writeStored();
  publish();
  recordLearningEvent({
    eventType: "EXERCISE_SUBMITTED",
    conceptId: exercise.conceptId,
    payload: { exerciseId: exercise.id, correct: grade.correct, score, attempts },
  });

  return grade;
}

function buildStats(conceptId: string): PracticeStats {
  const all = getResults();
  const exercises = getExercisesByConceptId(conceptId);
  let completedExercises = 0;
  let correctAnswers = 0;
  let score = 0;
  let lastPracticedAt: string | null = null;

  for (const { id } of exercises) {
    const result = all.get(id);

    if (!result) {
      continue;
    }

    completedExercises += 1;
    score += result.score;

    if (result.correct) {
      correctAnswers += 1;
    }

    if (lastPracticedAt === null || result.lastAttemptAt > lastPracticedAt) {
      lastPracticedAt = result.lastAttemptAt;
    }
  }

  return {
    totalExercises: exercises.length,
    completedExercises,
    correctAnswers,
    accuracy:
      completedExercises === 0
        ? 0
        : Math.round((correctAnswers / completedExercises) * 100),
    score,
    maxScore: exercises.reduce((sum, { points }) => sum + points, 0),
    lastPracticedAt,
  };
}

// Cached per concept until the next answer, so it works as a store snapshot.
export function getConceptPracticeStats(conceptId: string): PracticeStats {
  const cached = statsCache.get(conceptId);

  if (cached?.revision === revision) {
    return cached.stats;
  }

  const stats = buildStats(conceptId);

  statsCache.set(conceptId, { revision, stats });

  return stats;
}
