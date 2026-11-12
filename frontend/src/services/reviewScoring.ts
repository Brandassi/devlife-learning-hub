import type {
  ReviewEvaluation,
  ReviewPriority,
  ReviewReason,
  ReviewScoreBreakdown,
  ReviewSignals,
} from "../types/Review";

// Pure review model: signals in, score and verdict out. It holds no state and
// reads no clock, so it is easy to test and to replace (see ReviewScheduler).
//
// The score goes from 0 to 100 and adds four parts:
//   video     0-20  how much of the lesson was watched
//   practice  0-40  accuracy of the exercises, weighted by how many were done
//   recency   0-20  how likely the concept is still remembered right now
//   reviews   0-20  quality and freshness of the successful reviews
//
// Nothing here is a fixed "N days" rule. Recency follows a forgetting curve,
// retention = e^(-days / stability), and the stability (how long a memory
// lasts) grows with the accuracy and every successful review and shrinks with
// every failed one. Well-learned concepts therefore come back later than
// shaky ones.

export const REVIEW_CONFIG = {
  weights: { video: 20, practice: 40, recency: 20, reviews: 20 },
  // A score under this needs review.
  threshold: 70,
  // Practice accuracy (%) under this needs review.
  accuracyFloor: 65,
  // A retention under this means the concept was forgotten.
  forgottenRetention: 0.25,
  // Share of correct answers that makes a review session pass.
  passRatio: 0.6,
  // Stability of a memory built on average accuracy and no reviews.
  baseStabilityDays: 3,
  // Each successful review multiplies the stability by this.
  successGrowth: 1.9,
  // Each failed review divides the stability by 1 + this.
  failurePenalty: 0.5,
  // Review memories fade this many times slower than plain interaction.
  reviewMemoryFactor: 2,
  // How far ahead the next review is looked for.
  horizonDays: 730,
} as const;

const NEUTRAL_ACCURACY = 0.5;
// Percentage from which a lesson counts as watched.
const WATCHED_PERCENT = 95;

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function round(value: number): number {
  return Math.round(value * 10) / 10;
}

function computeReviewScore(
  signals: ReviewSignals,
): ReviewScoreBreakdown {
  const { weights, baseStabilityDays, successGrowth, failurePenalty } =
    REVIEW_CONFIG;
  const hasPractice = signals.totalExercises > 0;
  const practiced = hasPractice && signals.completedExercises > 0;
  const accuracy = practiced ? clamp(signals.accuracy, 0, 100) / 100 : 0;
  const coverage = hasPractice
    ? clamp(signals.completedExercises / signals.totalExercises, 0, 1)
    : 0;

  const video =
    weights.video *
    (signals.videoCompleted
      ? 1
      : clamp(signals.watchedPercent / WATCHED_PERCENT, 0, 1));
  const practice = practiced
    ? weights.practice * accuracy * (0.5 + 0.5 * coverage)
    : 0;

  const stabilityDays =
    (baseStabilityDays *
      (0.5 + (practiced ? accuracy : NEUTRAL_ACCURACY)) *
      successGrowth ** signals.successfulReviews) /
    (1 + failurePenalty * signals.failedReviews);
  const retention =
    signals.daysSinceInteraction === null
      ? 0
      : Math.exp(-Math.max(signals.daysSinceInteraction, 0) / stabilityDays);
  const recency = weights.recency * retention;

  const reviewQuality =
    signals.successfulReviews /
    (signals.successfulReviews + signals.failedReviews + 1);
  const reviewFreshness =
    signals.daysSinceReview === null
      ? 0
      : Math.exp(
          -Math.max(signals.daysSinceReview, 0) /
            (REVIEW_CONFIG.reviewMemoryFactor * stabilityDays),
        );
  const reviews = weights.reviews * reviewQuality * reviewFreshness;

  const raw = video + practice + recency + reviews;
  // Concepts without exercises cannot earn practice points: the rest is
  // rescaled so they are not capped at 60.
  const total = hasPractice ? raw : (raw / (100 - weights.practice)) * 100;

  return {
    video: round(video),
    practice: round(practice),
    recency: round(recency),
    reviews: round(reviews),
    total: round(clamp(total, 0, 100)),
    retention: Math.round(retention * 1000) / 1000,
    stabilityDays: round(stabilityDays),
  };
}

function getPriority(
  score: number,
  needsReview: boolean,
  reasons: ReviewReason[],
): ReviewPriority {
  if (!needsReview) {
    return "low";
  }

  if (score < 40) {
    return "urgent";
  }

  return score < 55 || reasons.includes("failed-review") ? "high" : "medium";
}

function evaluateReview(signals: ReviewSignals): ReviewEvaluation {
  const breakdown = computeReviewScore(signals);
  const practiced =
    signals.totalExercises > 0 && signals.completedExercises > 0;
  // Takes part in the review cycle once the lesson was watched and every
  // exercise was answered (or it was already reviewed).
  const practiceDone =
    signals.totalExercises > 0 &&
    signals.completedExercises >= signals.totalExercises;
  const tracking =
    signals.videoCompleted &&
    signals.reviewable &&
    (practiceDone || signals.successfulReviews + signals.failedReviews > 0);

  const reasons: ReviewReason[] = [];

  if (tracking) {
    if (breakdown.total < REVIEW_CONFIG.threshold) {
      reasons.push("low-score");
    }

    if (practiced && signals.accuracy < REVIEW_CONFIG.accuracyFloor) {
      reasons.push("accuracy-drop");
    }

    if (
      signals.daysSinceInteraction !== null &&
      breakdown.retention < REVIEW_CONFIG.forgottenRetention
    ) {
      reasons.push("forgotten");
    }

    if (signals.lastReviewFailed) {
      reasons.push("failed-review");
    }
  }

  const needsReview = reasons.length > 0;

  return {
    score: breakdown.total,
    breakdown,
    tracking,
    needsReview,
    reasons,
    priority: getPriority(breakdown.total, needsReview, reasons),
  };
}

// Days from now until the concept needs review, assuming nothing else
// happens. 0 when it already does; null when it is not tracked or no review
// is foreseen. Score and retention only fall with time, so a bisection works.
function predictDueInDays(signals: ReviewSignals): number | null {
  if (!evaluateReview(signals).tracking) {
    return null;
  }

  const dueAfter = (days: number) =>
    evaluateReview({
      ...signals,
      daysSinceInteraction:
        signals.daysSinceInteraction === null
          ? null
          : signals.daysSinceInteraction + days,
      daysSinceReview:
        signals.daysSinceReview === null
          ? null
          : signals.daysSinceReview + days,
    }).needsReview;

  if (dueAfter(0)) {
    return 0;
  }

  if (!dueAfter(REVIEW_CONFIG.horizonDays)) {
    return null;
  }

  let low = 0;
  let high: number = REVIEW_CONFIG.horizonDays;

  while (high - low > 0.05) {
    const middle = (low + high) / 2;

    if (dueAfter(middle)) {
      high = middle;
    } else {
      low = middle;
    }
  }

  return high;
}

// Extension point: how scores and due dates are produced. The default is the
// retention model above; a spaced-repetition (SM-2 style) or adaptive
// scheduler can implement this and be installed with setReviewScheduler.
export interface ReviewScheduler {
  evaluate(signals: ReviewSignals): ReviewEvaluation;
  predictDueInDays(signals: ReviewSignals): number | null;
}

export const retentionScheduler: ReviewScheduler = {
  evaluate: evaluateReview,
  predictDueInDays,
};
