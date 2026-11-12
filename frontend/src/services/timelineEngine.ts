import type {
  AreaEvolution,
  DailyActivity,
  FeedDay,
  FeedItem,
  StudyTimeline,
  TimelineEntry,
  VelocityWindow,
} from "../types/Timeline";
import { addDays, toLocalDay } from "../utils/localDay";

// The study timeline's decisions, as pure functions. They only arrange what the
// other services already recorded with a date: the lessons completed and
// started (progress), the exercises answered (practice), the reviews done
// (review) and the XP earned. services/timelineService.ts gathers those
// inputs. Nothing here is stored.

export interface TimelineConcept {
  id: string;
  title: string;
  areaId: string;
}

export interface TimelineInput {
  now: Date;
  // In learning-path order.
  concepts: TimelineConcept[];
  areas: { id: string; title: string }[];
  // The concepts already gone through, dated or not.
  learnedIds: ReadonlySet<string>;
  // Dated events (ISO 8601).
  completions: { conceptId: string; at: string }[];
  starts: { conceptId: string; at: string }[];
  exercises: { conceptId: string; at: string; correct: boolean }[];
  reviews: {
    conceptId: string;
    at: string;
    outcome: "passed" | "failed";
    correct: number;
    total: number;
  }[];
  xpDays: { date: string; xp: number }[];
  // Length of the lesson of each concept, in seconds.
  lessonSeconds: ReadonlyMap<string, number>;
}

const DAILY_DAYS = 14;
const AREA_WEEKS = 8;
const WEEK_DAYS = 7;
const MONTH_DAYS = 30;

function byTime<T extends { at: string }>(a: T, b: T): number {
  return Date.parse(a.at) - Date.parse(b.at);
}

// Velocity -----------------------------------------------------------------------

// The window is the last `days` local days, today included.
function buildWindow(
  input: TimelineInput,
  completions: { conceptId: string; at: string }[],
  days: number,
): VelocityWindow {
  const today = toLocalDay(input.now);
  const from = addDays(today, -(days - 1));
  const previousFrom = addDays(today, -(2 * days - 1));
  const previousTo = addDays(today, -days);
  const inWindow = completions.filter((item) => {
    const day = toLocalDay(item.at);

    return day >= from && day <= today;
  });
  const previous = completions.filter((item) => {
    const day = toLocalDay(item.at);

    return day >= previousFrom && day <= previousTo;
  });
  const active = new Set(
    [
      ...input.completions,
      ...input.starts,
      ...input.exercises,
      ...input.reviews,
    ]
      .map((item) => toLocalDay(item.at))
      .filter((day) => day >= from && day <= today),
  );

  return {
    days,
    concepts: new Set(inWindow.map((item) => item.conceptId)).size,
    previousConcepts: new Set(previous.map((item) => item.conceptId)).size,
    lessons: inWindow.length,
    lessonSeconds: inWindow.reduce(
      (total, item) => total + (input.lessonSeconds.get(item.conceptId) ?? 0),
      0,
    ),
    activeDays: active.size,
  };
}

// Daily activity ---------------------------------------------------------------------

function buildDaily(
  input: TimelineInput,
  completions: { conceptId: string; at: string }[],
): DailyActivity[] {
  const today = toLocalDay(input.now);
  const days = Array.from({ length: DAILY_DAYS }, (_, index) =>
    addDays(today, index - (DAILY_DAYS - 1)),
  );
  const count = (items: { at: string }[]) => {
    const byDay = new Map<string, number>();

    for (const { at } of items) {
      const day = toLocalDay(at);

      byDay.set(day, (byDay.get(day) ?? 0) + 1);
    }

    return byDay;
  };
  const lessons = count(completions);
  const exercises = count(input.exercises);
  const reviews = count(input.reviews);
  const xp = new Map(input.xpDays.map(({ date, xp: value }) => [date, value]));

  return days.map((date) => {
    const lessonCount = lessons.get(date) ?? 0;
    const exerciseCount = exercises.get(date) ?? 0;
    const reviewCount = reviews.get(date) ?? 0;

    return {
      date,
      lessons: lessonCount,
      exercises: exerciseCount,
      reviews: reviewCount,
      xp: xp.get(date) ?? 0,
      total: lessonCount + exerciseCount + reviewCount,
    };
  });
}

// Concepts over time ------------------------------------------------------------------

function buildTimeline(
  input: TimelineInput,
  completions: { conceptId: string; at: string }[],
  undated: number,
): TimelineEntry[] {
  const byId = new Map(input.concepts.map((concept) => [concept.id, concept]));
  const areaTitle = new Map(input.areas.map((area) => [area.id, area.title]));

  return [...completions]
    .sort(byTime)
    .map(({ conceptId, at }, index): TimelineEntry => {
      const concept = byId.get(conceptId);

      return {
        conceptId,
        title: concept?.title ?? conceptId,
        areaId: concept?.areaId ?? "",
        areaTitle: areaTitle.get(concept?.areaId ?? "") ?? "",
        at,
        // What was learned before dates were kept came first.
        cumulative: undated + index + 1,
      };
    })
    .reverse();
}

// Area evolution --------------------------------------------------------------------------

function buildAreas(
  input: TimelineInput,
  completions: { conceptId: string; at: string }[],
): AreaEvolution[] {
  const today = toLocalDay(input.now);
  const monthStart = addDays(today, -(MONTH_DAYS - 1));
  const weekEnds = Array.from({ length: AREA_WEEKS }, (_, index) =>
    addDays(today, -WEEK_DAYS * (AREA_WEEKS - 1 - index)),
  );
  const areaOf = new Map(input.concepts.map((c) => [c.id, c.areaId]));

  return input.areas.map((area): AreaEvolution => {
    const members = input.concepts.filter((concept) => concept.areaId === area.id);
    const learned = members.filter((concept) => input.learnedIds.has(concept.id));
    const dated = completions.filter((item) => areaOf.get(item.conceptId) === area.id);
    const undated = learned.length - dated.length;

    return {
      areaId: area.id,
      title: area.title,
      totalConcepts: members.length,
      learned: learned.length,
      undated,
      last30: dated.filter((item) => toLocalDay(item.at) >= monthStart).length,
      series: weekEnds.map(
        (end) =>
          undated + dated.filter((item) => toLocalDay(item.at) <= end).length,
      ),
    };
  });
}

// Activity feed ------------------------------------------------------------------------------

function buildFeed(input: TimelineInput): FeedDay[] {
  const byId = new Map(input.concepts.map((concept) => [concept.id, concept]));
  const areaTitle = new Map(input.areas.map((area) => [area.id, area.title]));
  const base = (conceptId: string) => {
    const concept = byId.get(conceptId);

    return concept
      ? {
          conceptId,
          title: concept.title,
          areaTitle: areaTitle.get(concept.areaId) ?? "",
        }
      : null;
  };
  const items: FeedItem[] = [];

  for (const { conceptId, at } of input.completions) {
    const known = base(conceptId);

    if (known) {
      items.push({ id: `lesson-completed:${conceptId}`, kind: "lesson-completed", at, ...known });
    }
  }

  for (const { conceptId, at } of input.starts) {
    const known = base(conceptId);

    if (known) {
      items.push({ id: `lesson-started:${conceptId}`, kind: "lesson-started", at, ...known });
    }
  }

  // The exercises of a concept answered on one day are a single item.
  const answered = new Map<string, FeedItem>();

  for (const { conceptId, at, correct } of input.exercises) {
    const known = base(conceptId);

    if (!known) {
      continue;
    }

    const key = `exercises:${conceptId}:${toLocalDay(at)}`;
    const item = answered.get(key) ?? {
      id: key,
      kind: "exercises" as const,
      at,
      ...known,
      answered: 0,
      correct: 0,
    };

    item.answered = (item.answered ?? 0) + 1;
    item.correct = (item.correct ?? 0) + (correct ? 1 : 0);
    item.at = Date.parse(at) > Date.parse(item.at) ? at : item.at;
    answered.set(key, item);
  }

  items.push(...answered.values());

  for (const { conceptId, at, outcome, correct, total } of input.reviews) {
    const known = base(conceptId);

    if (known) {
      items.push({
        id: `review:${conceptId}:${at}`,
        kind: "review",
        at,
        ...known,
        outcome,
        reviewCorrect: correct,
        reviewTotal: total,
      });
    }
  }

  const byDay = new Map<string, FeedItem[]>();

  for (const item of items.sort((a, b) => byTime(b, a))) {
    const day = toLocalDay(item.at);

    byDay.set(day, [...(byDay.get(day) ?? []), item]);
  }

  return [...byDay]
    .map(([date, dayItems]) => ({ date, items: dayItems }))
    .sort((a, b) => b.date.localeCompare(a.date));
}

// Whole timeline -----------------------------------------------------------------------------

export function buildStudyTimeline(input: TimelineInput): StudyTimeline {
  // Only a concept the learner went through has a completion that counts.
  const completions = input.completions.filter(
    ({ conceptId, at }) =>
      input.learnedIds.has(conceptId) && !Number.isNaN(Date.parse(at)),
  );
  const datedConcepts = new Set(completions.map((item) => item.conceptId));
  const undated = input.learnedIds.size - datedConcepts.size;

  return {
    now: input.now.toISOString(),
    totalConcepts: input.concepts.length,
    learnedConcepts: input.learnedIds.size,
    undatedConcepts: undated,
    hasActivity:
      completions.length +
        input.starts.length +
        input.exercises.length +
        input.reviews.length >
      0,
    velocity: {
      last7: buildWindow(input, completions, WEEK_DAYS),
      last30: buildWindow(input, completions, MONTH_DAYS),
    },
    daily: buildDaily(input, completions),
    timeline: buildTimeline(input, completions, undated),
    areas: buildAreas(input, completions),
    feed: buildFeed({ ...input, completions }),
  };
}
