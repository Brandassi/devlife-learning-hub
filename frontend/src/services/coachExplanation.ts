import type { CoachAction, CoachFact } from "../types/Coach";

// Explains a recommendation the coach already made. It never changes which
// action is chosen: it only lists the facts that hold for it, from data the
// other engines expose.

export interface ExplainContext {
  now: Date;
  // The review record of the recommended concept.
  review: {
    lastReviewedAt: string | null;
    lastInteractionAt: string | null;
  } | null;
  exercises: { total: number; completed: number } | null;
  // Relations of the recommended concept; `unmet` is the pending ones.
  prerequisites: { total: number; unmet: number } | null;
}

const DAY_MS = 86_400_000;

function daysSince(iso: string | null, now: Date): number | null {
  if (iso === null || Number.isNaN(Date.parse(iso))) {
    return null;
  }

  return Math.max(Math.floor((now.getTime() - Date.parse(iso)) / DAY_MS), 0);
}

// Why a concept is due: the score, how long without review and the reasons
// the review engine gave.
function reviewFacts(action: CoachAction, context: ExplainContext): CoachFact[] {
  const facts: CoachFact[] = [];

  if (action.score !== null) {
    facts.push({
      code: action.kind === "urgent-review" ? "review-score-urgent" : "review-score",
      value: action.score,
    });
  }

  const sinceReview = daysSince(context.review?.lastReviewedAt ?? null, context.now);

  if (sinceReview === null) {
    facts.push({
      code: "never-reviewed",
      value: daysSince(context.review?.lastInteractionAt ?? null, context.now) ?? undefined,
    });
  } else if (sinceReview > 0) {
    facts.push({ code: "days-without-review", value: sinceReview });
  }

  if (action.reasons.includes("forgotten")) {
    facts.push({ code: "forgetting-risk" });
  }

  if (action.reasons.includes("accuracy-drop")) {
    facts.push({ code: "accuracy-drop" });
  }

  if (action.reasons.includes("failed-review")) {
    facts.push({ code: "failed-review" });
  }

  return facts;
}

function prerequisiteFact(context: ExplainContext): CoachFact | null {
  const { prerequisites } = context;

  if (!prerequisites) {
    return null;
  }

  if (prerequisites.total === 0) {
    return { code: "no-prerequisites" };
  }

  return prerequisites.unmet === 0
    ? { code: "prerequisites-done", value: prerequisites.total }
    : { code: "prerequisites-pending", value: prerequisites.unmet };
}

export function explainAction(
  action: CoachAction,
  context: ExplainContext,
): CoachFact[] {
  switch (action.kind) {
    case "urgent-review":
      return reviewFacts(action, context);

    case "in-progress-concept": {
      const facts: CoachFact[] = [
        { code: "lesson-started" },
        { code: "video-watched", value: action.watchedPercent ?? 0 },
      ];
      const { exercises } = context;

      if (exercises && exercises.total > 0) {
        const remaining = exercises.total - exercises.completed;

        facts.push(
          remaining > 0
            ? { code: "exercises-remaining", value: remaining }
            : { code: "exercises-done" },
        );
      }

      return [...facts, { code: "no-urgent-review" }];
    }

    case "next-concept": {
      const prerequisites = prerequisiteFact(context);

      return [
        { code: "path-next" },
        ...(prerequisites ? [prerequisites] : []),
        { code: "no-lesson-started" },
        { code: "no-urgent-review" },
      ];
    }

    case "reinforce-concept":
      return action.opens === "review"
        ? [
            { code: "path-complete" },
            { code: "review-pending", value: action.queueSize },
            ...reviewFacts(action, context),
          ]
        : [
            { code: "path-complete" },
            { code: "lowest-mastery", value: action.score ?? 0 },
            { code: "weakest-concept" },
            { code: "needs-reinforcement" },
          ];
  }
}
