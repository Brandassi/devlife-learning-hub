import type { Exercise } from "../types/Exercise";
import type { XPProgress } from "../types/XP";
import {
  getExerciseById,
  getExerciseFingerprint,
  getExercisesByConceptId,
  getLegacyExerciseFingerprint,
  isLegacyFingerprint,
} from "./exerciseService";

// XP is derived from exercise points: a correct answer awards the exercise's
// points once. Awards are persisted next to the other learning stores and are
// bound to the exercise's grading fingerprint, so a changed answer key cannot
// keep stale XP while editorial edits leave it untouched.

const STORAGE_KEY = "devlife.xp.v1";
const STORAGE_VERSION = 1;
const XP_PER_LEVEL = 100;

interface XPAward {
  points: number;
  exerciseFingerprint: string;
  // When the XP was earned; awards saved before dates were kept have none.
  awardedAt?: string;
}

interface LegacyAnswer {
  exercise: Exercise;
  at: string;
}

interface StoredXP {
  version: typeof STORAGE_VERSION;
  awards: Record<string, XPAward>;
}

const listeners = new Set<() => void>();
let awards: Map<string, XPAward> | null = null;
let snapshot: XPProgress | null = null;
let legacySource: (() => LegacyAnswer[]) | null = null;
let migrated = false;

// Migration: answers that were already correct before XP existed count once.
// The practice store registers itself here (XP must not import it back).
export function registerLegacyXPSource(source: () => LegacyAnswer[]): void {
  legacySource = source;
}

function toDate(value: unknown): string | undefined {
  return typeof value === "string" && !Number.isNaN(Date.parse(value))
    ? value
    : undefined;
}

function readStored(): Map<string, XPAward> {
  const loaded = new Map<string, XPAward>();

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const stored: Partial<StoredXP> | null =
      raw === null ? null : JSON.parse(raw);

    if (raw === null && legacySource) {
      for (const { exercise, at } of legacySource()) {
        loaded.set(exercise.id, {
          points: exercise.points,
          exerciseFingerprint: getExerciseFingerprint(exercise),
          awardedAt: toDate(at),
        });
      }

      migrated = loaded.size > 0;

      return loaded;
    }

    if (
      stored?.version !== STORAGE_VERSION ||
      typeof stored.awards !== "object" ||
      stored.awards === null
    ) {
      return loaded;
    }

    // Awards saved with the old whole-exercise fingerprint are kept when the
    // exercise is unchanged or the practice store still has it answered right.
    const answeredRight = new Set(
      (legacySource?.() ?? []).map(({ exercise }) => exercise.id),
    );

    for (const [exerciseId, value] of Object.entries(stored.awards)) {
      const exercise = getExerciseById(exerciseId);

      if (!exercise || typeof value !== "object" || value === null) {
        continue;
      }

      const saved: unknown = value.exerciseFingerprint;
      const current = getExerciseFingerprint(exercise);
      const keep =
        saved === current ||
        (typeof saved === "string" &&
          isLegacyFingerprint(saved) &&
          (saved === getLegacyExerciseFingerprint(exercise) ||
            answeredRight.has(exerciseId)));

      if (!keep) {
        continue;
      }

      if (saved !== current) {
        migrated = true;
      }

      loaded.set(exerciseId, {
        points: exercise.points,
        exerciseFingerprint: current,
        awardedAt: toDate(value.awardedAt),
      });
    }
  } catch {
    // Unavailable storage or corrupted JSON: XP still works for this session.
  }

  return loaded;
}

function getAwards(): Map<string, XPAward> {
  if (!awards) {
    awards = readStored();

    if (migrated) {
      migrated = false;
      writeStored();
    }
  }

  return awards;
}

function writeStored(): void {
  const stored: StoredXP = {
    version: STORAGE_VERSION,
    awards: Object.fromEntries(getAwards()),
  };

  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(stored));
  } catch {
    // Quota or privacy mode: XP still works for this session in memory.
  }
}

function publish(): void {
  snapshot = null;
  listeners.forEach((listener) => listener());
}

export function subscribeToXP(listener: () => void): () => void {
  listeners.add(listener);

  return () => listeners.delete(listener);
}

if (typeof window !== "undefined") {
  window.addEventListener("storage", (event) => {
    if (event.key === STORAGE_KEY || event.key === null) {
      awards = null;
      publish();
    }
  });
}

// Each exercise awards its points once, preventing repeated submissions from
// farming XP. Incorrect submissions never call this award function.
export function awardCorrectExerciseXP(exercise: Exercise): number {
  const currentExercise = getExerciseById(exercise.id);
  const currentAwards = getAwards();

  if (
    !currentExercise ||
    getExerciseFingerprint(currentExercise) !== getExerciseFingerprint(exercise) ||
    currentAwards.has(exercise.id)
  ) {
    return 0;
  }

  currentAwards.set(exercise.id, {
    points: currentExercise.points,
    exerciseFingerprint: getExerciseFingerprint(currentExercise),
    awardedAt: new Date().toISOString(),
  });
  writeStored();
  publish();

  return currentExercise.points;
}

// XP earned from one concept's exercises, out of what its exercises offer.
export function getConceptXP(conceptId: string): {
  earned: number;
  available: number;
} {
  const all = getAwards();
  let earned = 0;
  let available = 0;

  for (const exercise of getExercisesByConceptId(conceptId)) {
    available += exercise.points;
    earned += all.has(exercise.id) ? exercise.points : 0;
  }

  return { earned, available };
}

export function toLocalDay(value: string | Date): string {
  const date = typeof value === "string" ? new Date(value) : value;
  const pad = (part: number) => String(part).padStart(2, "0");

  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

// XP earned per day (local time), oldest first, plus the XP whose date is
// unknown because it was earned before dates were recorded.
export function getXPHistory(): {
  days: { date: string; xp: number }[];
  undatedXP: number;
} {
  const byDay = new Map<string, number>();
  let undatedXP = 0;

  for (const { points, awardedAt } of getAwards().values()) {
    if (awardedAt === undefined) {
      undatedXP += points;
    } else {
      const day = toLocalDay(awardedAt);

      byDay.set(day, (byDay.get(day) ?? 0) + points);
    }
  }

  return {
    days: [...byDay]
      .map(([date, xp]) => ({ date, xp }))
      .sort((a, b) => a.date.localeCompare(b.date)),
    undatedXP,
  };
}

// Stable snapshot for useSyncExternalStore.
export function getXPProgress(): XPProgress {
  if (snapshot) {
    return snapshot;
  }

  const totalXP = [...getAwards().values()].reduce(
    (total, award) => total + award.points,
    0,
  );
  const xpInCurrentLevel = totalXP % XP_PER_LEVEL;

  snapshot = {
    totalXP,
    currentLevel: Math.floor(totalXP / XP_PER_LEVEL) + 1,
    xpToNextLevel: XP_PER_LEVEL - xpInCurrentLevel,
    xpInCurrentLevel,
    xpPerLevel: XP_PER_LEVEL,
  };

  return snapshot;
}
