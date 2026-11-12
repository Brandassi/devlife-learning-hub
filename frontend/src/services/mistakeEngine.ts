import type { Exercise } from "../types/Exercise";
import type {
  ConceptWeakness,
  DetectedConcept,
  DifficultyItem,
  Mistake,
  MistakeConceptInput,
  MistakeIntelligence,
  MistakeKind,
  MistakePattern,
  MissedTopic,
  WeakSignal,
} from "../types/Mistakes";
import { DIAGNOSIS_CONFIG } from "./diagnosisEngine";
import { gradeExercise } from "./exerciseService";

// Mistake Intelligence, as pure functions: it turns the mistakes the learner
// made (exercise attempts, finished reviews, mastery) into what the learner
// struggles with, with the numbers that show it. It reads only data the
// persistence layer already stores and keeps nothing of its own;
// services/mistakeService.ts gathers the input from the app's stores, and the
// same input can be rebuilt from the MySQL snapshot.
//
// What the practice store keeps for an exercise is the verdict of the latest
// attempt, its answer and how many attempts there were. So a "mistake" is an
// exercise whose latest attempt is wrong, and "accuracy" is the share of the
// answered exercises whose latest attempt is right (the diagnosis' definition).
// A finished review keeps only how it ended, so a failed review counts against
// the concept but cannot say which question was missed.

export const MISTAKE_CONFIG = {
  // Many attempts, low accuracy: the diagnosis' own rule.
  manyAttempts: DIAGNOSIS_CONFIG.riskMinAttempts,
  attemptsPerExercise: DIAGNOSIS_CONFIG.riskMinAttemptsPerExercise,
  lowAccuracy: DIAGNOSIS_CONFIG.riskMaxAccuracy,
  // Accuracy is only judged from this many answered exercises.
  minAnswered: 2,
  // Below this mastery, with a mistake on record, a concept is low in mastery.
  lowMastery: 50,
  // Repeated failure: failed reviews, or exercises still wrong after retrying.
  repeatedReviews: 2,
  repeatedExercises: 2,
  // A topic is matched to an exercise when this share of its words appears in it.
  topicMatch: 0.5,
  // A partial answer is a piece of the right one at least this long and this
  // large a share of it (or the right one with extras of the same proportion).
  partialMinLength: 3,
  partialMinShare: 0.5,
  // What each list shows.
  weakConcepts: 6,
  listSize: 5,
  difficulties: 4,
  focusTopics: 3,
} as const;

// Ties between kinds of mistake are broken in this order.
const KIND_ORDER: readonly MistakeKind[] = [
  "distractor",
  "wrong-output",
  "wrong-completion",
  "unmet-requirements",
  "partial",
  "formatting",
  "blank",
];

// Mistakes ---------------------------------------------------------------------------

// Case, spacing and punctuation that do not change what the code means.
function squash(text: string): string {
  return text.toLowerCase().replace(/[\s;.,"'`]+/g, "");
}

function classifyText(answer: string, accepted: readonly string[]): MistakeKind | null {
  const given = squash(answer);

  if (given === "") {
    return "blank";
  }

  const near = accepted.map(squash).filter((text) => text !== "");

  if (near.includes(given)) {
    return "formatting";
  }

  // Short answers contain each other by chance (">" in ">="): only a sizeable
  // piece of the right answer, or the right answer plus extras, is partial.
  const overlaps = (text: string) => {
    const [short, long] = text.length < given.length ? [text, given] : [given, text];

    return (
      short.length >= MISTAKE_CONFIG.partialMinLength &&
      short.length / long.length >= MISTAKE_CONFIG.partialMinShare &&
      long.includes(short)
    );
  };

  return near.some(overlaps) ? "partial" : null;
}

function classify(
  exercise: Exercise,
  answer: string,
): { kind: MistakeKind; unmet: string[] } {
  switch (exercise.type) {
    case "multiple-choice":
      return { kind: answer.trim() === "" ? "blank" : "distractor", unmet: [] };

    case "code-reading":
      return {
        kind: classifyText(answer, exercise.acceptedAnswers) ?? "wrong-output",
        unmet: [],
      };

    case "code-completion":
      return {
        kind: classifyText(answer, exercise.acceptedAnswers) ?? "wrong-completion",
        unmet: [],
      };

    case "code-challenge":
      return {
        kind: answer.trim() === "" ? "blank" : "unmet-requirements",
        unmet: gradeExercise(exercise, answer).unmet,
      };
  }
}

// Topics ---------------------------------------------------------------------------------

const STOP_WORDS = new Set([
  "com", "como", "das", "dos", "uma", "uns", "para", "por", "que", "nos", "nas",
  "ser", "sao", "seu", "sua", "ele", "ela", "mais", "mas", "entre", "sobre",
  "quando", "onde", "qual", "pelo", "pela", "isso", "esse", "essa", "este", "esta",
  "foi", "tem", "sem", "uso", "use", "usar", "the", "and",
]);

// Words of a text without accents, in lower case, cut to their first letters so
// that "lista" and "listas", or "compila" and "compilador", meet.
function words(text: string): Set<string> {
  const found = new Set<string>();
  const plain = text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

  for (const word of plain.split(/[^a-z0-9]+/)) {
    if (word.length >= 3 && !STOP_WORDS.has(word)) {
      found.add(word.slice(0, 5));
    }
  }

  return found;
}

function exerciseText(exercise: Exercise): string {
  const parts = [exercise.prompt, exercise.explanation ?? ""];

  switch (exercise.type) {
    case "multiple-choice":
      parts.push(exercise.options[exercise.correctIndex]);
      break;

    case "code-reading":
      parts.push(exercise.code);
      break;

    case "code-completion":
      parts.push(exercise.code, exercise.expectedCompletion);
      break;

    case "code-challenge":
      parts.push(exercise.starterCode, exercise.solution);
      break;
  }

  return parts.join(" ");
}

// The topic of the concept an exercise is about: the one with the largest share
// of its words found in the exercise. null when no topic is close enough.
function matchTopic(exercise: Exercise, topics: readonly string[]): string | null {
  const text = words(exerciseText(exercise));
  let best: { topic: string; share: number; size: number } | null = null;

  for (const topic of topics) {
    const topicWords = words(topic);

    if (topicWords.size === 0) {
      continue;
    }

    let shared = 0;

    for (const word of topicWords) {
      shared += text.has(word) ? 1 : 0;
    }

    const share = shared / topicWords.size;

    if (
      share >= MISTAKE_CONFIG.topicMatch &&
      (best === null ||
        share > best.share ||
        (share === best.share && topicWords.size > best.size))
    ) {
      best = { topic, share, size: topicWords.size };
    }
  }

  return best?.topic ?? null;
}

function excerptOf(prompt: string): string {
  const text = prompt.replace(/\s+/g, " ").trim();

  return text.length > 90 ? `${text.slice(0, 87).trimEnd()}…` : text;
}

// Concepts -------------------------------------------------------------------------------

function percent(part: number, total: number): number | null {
  return total === 0 ? null : Math.round((part / total) * 100);
}

function mistakesOf(input: MistakeConceptInput): Mistake[] {
  return input.exercises.flatMap(({ exercise, result }) => {
    if (result === null || result.correct) {
      return [];
    }

    const { kind, unmet } = classify(exercise, result.lastAnswer);

    return [
      {
        exerciseId: exercise.id,
        conceptId: input.conceptId,
        type: exercise.type,
        kind,
        attempts: result.attempts,
        topic: matchTopic(exercise, input.topics),
        prompt: excerptOf(exercise.prompt),
        unmet,
      },
    ];
  });
}

function difficultiesOf(mistakes: readonly Mistake[]): DifficultyItem[] {
  const items = new Map<string, DifficultyItem & { attempts: number }>();

  for (const mistake of mistakes) {
    const source = mistake.topic === null ? "exercise" : "topic";
    const text = mistake.topic ?? mistake.prompt;
    const key = `${source}:${text}`;
    const item = items.get(key) ?? { source, text, count: 0, attempts: 0 };

    item.count += 1;
    item.attempts += mistake.attempts;
    items.set(key, item);
  }

  return [...items.values()]
    .sort(
      (a, b) =>
        Number(b.source === "topic") - Number(a.source === "topic") ||
        b.count - a.count ||
        b.attempts - a.attempts,
    )
    .slice(0, MISTAKE_CONFIG.difficulties)
    .map(({ source, text, count }) => ({ source, text, count }));
}

function dominantKind(mistakes: readonly Mistake[]): MistakeKind | null {
  const counts = new Map<MistakeKind, number>();

  for (const { kind } of mistakes) {
    counts.set(kind, (counts.get(kind) ?? 0) + 1);
  }

  return (
    [...counts.entries()].sort(
      (a, b) => b[1] - a[1] || KIND_ORDER.indexOf(a[0]) - KIND_ORDER.indexOf(b[0]),
    )[0]?.[0] ?? null
  );
}

interface Analysis {
  input: MistakeConceptInput;
  mistakes: Mistake[];
  weakness: ConceptWeakness | null;
  detected: DetectedConcept;
  signals: readonly WeakSignal[];
}

function analyze(input: MistakeConceptInput): Analysis {
  const config = MISTAKE_CONFIG;
  const mistakes = mistakesOf(input);
  const answered = input.exercises.filter(({ result }) => result !== null).length;
  const wrong = mistakes.length;
  const attempts = input.exercises.reduce(
    (total, { result }) => total + (result?.attempts ?? 0),
    0,
  );
  const persistent = mistakes.filter((mistake) => mistake.attempts > 1).length;
  const accuracy = percent(answered - wrong, answered);
  const lastReviewFailed = input.reviews.at(-1)?.outcome === "failed";
  const hasMistake = wrong > 0 || input.reviewFailed > 0;
  const signals: WeakSignal[] = [];

  if (
    answered >= config.minAnswered &&
    attempts >= config.manyAttempts &&
    attempts / answered >= config.attemptsPerExercise &&
    accuracy !== null &&
    accuracy < config.lowAccuracy
  ) {
    signals.push("many-attempts-low-accuracy");
  }

  if (
    input.reviewFailed >= config.repeatedReviews ||
    persistent >= config.repeatedExercises
  ) {
    signals.push("repeated-failure");
  }

  if (
    hasMistake &&
    (answered > 0 || input.reviewCount > 0) &&
    input.mastery < config.lowMastery
  ) {
    signals.push("low-mastery");
  }

  if (answered >= config.minAnswered && accuracy !== null && accuracy < config.lowAccuracy) {
    signals.push("low-accuracy");
  }

  if (lastReviewFailed) {
    signals.push("failed-review");
  }

  const difficulties = difficultiesOf(mistakes);
  const detected: DetectedConcept = {
    conceptId: input.conceptId,
    title: input.title,
    areaTitle: input.areaTitle,
    attempts,
    answered,
    accuracy,
    mastery: input.mastery,
    reviewFailed: input.reviewFailed,
    persistent,
  };

  const weakness: ConceptWeakness | null =
    signals.length === 0
      ? null
      : {
          conceptId: input.conceptId,
          title: input.title,
          areaTitle: input.areaTitle,
          signals,
          severity:
            wrong * 10 +
            persistent * 6 +
            input.reviewFailed * 8 +
            Math.max(0, attempts - answered) * 3 +
            Math.round((100 - input.mastery) / 10) +
            signals.length * 5,
          difficulties,
          dominantKind: dominantKind(mistakes),
          evidence: {
            attempts,
            answered,
            totalExercises: input.exercises.length,
            wrong,
            persistent,
            accuracy,
            reviewCount: input.reviewCount,
            reviewFailed: input.reviewFailed,
            mastery: input.mastery,
            masteryStatus: input.masteryStatus,
          },
          recommendation: {
            reviewTarget: input.videoCompleted ? "review" : "lesson",
            focusTopics: difficulties
              .filter((item) => item.source === "topic")
              .slice(0, config.focusTopics)
              .map((item) => item.text),
            practiceCount: wrong,
          },
        };

  return { input, mistakes, weakness, detected, signals };
}

// Whole analysis ---------------------------------------------------------------------------

function patternsOf(analyses: readonly Analysis[]): MistakePattern[] {
  const total = analyses.reduce((sum, { mistakes }) => sum + mistakes.length, 0);
  const byKind = new Map<MistakeKind, Map<string, number>>();

  for (const { mistakes } of analyses) {
    for (const { kind, conceptId } of mistakes) {
      const concepts = byKind.get(kind) ?? new Map<string, number>();

      concepts.set(conceptId, (concepts.get(conceptId) ?? 0) + 1);
      byKind.set(kind, concepts);
    }
  }

  const title = new Map(analyses.map(({ input }) => [input.conceptId, input.title]));

  return [...byKind.entries()]
    .map(([kind, concepts]): MistakePattern => {
      const count = [...concepts.values()].reduce((sum, value) => sum + value, 0);

      return {
        kind,
        count,
        percent: Math.round((count / total) * 100),
        concepts: [...concepts.entries()]
          .sort((a, b) => b[1] - a[1])
          .slice(0, 3)
          .map(([conceptId, value]) => ({
            conceptId,
            title: title.get(conceptId) ?? conceptId,
            count: value,
          })),
      };
    })
    .sort((a, b) => b.count - a.count || KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind));
}

function missedTopicsOf(analyses: readonly Analysis[]): MissedTopic[] {
  const topics: MissedTopic[] = [];

  for (const { input, mistakes } of analyses) {
    const counts = new Map<string, number>();

    for (const { topic } of mistakes) {
      if (topic !== null) {
        counts.set(topic, (counts.get(topic) ?? 0) + 1);
      }
    }

    for (const [topic, count] of counts) {
      topics.push({
        topic,
        conceptId: input.conceptId,
        conceptTitle: input.title,
        count,
      });
    }
  }

  return topics.sort((a, b) => b.count - a.count).slice(0, MISTAKE_CONFIG.listSize);
}

function severityOf(analysis: Analysis): number {
  return analysis.weakness?.severity ?? 0;
}

function detect(
  analyses: readonly Analysis[],
  signal: WeakSignal,
): DetectedConcept[] {
  return analyses
    .filter(({ signals }) => signals.includes(signal))
    .sort((a, b) => severityOf(b) - severityOf(a))
    .slice(0, MISTAKE_CONFIG.listSize)
    .map(({ detected }) => detected);
}

export function buildMistakeIntelligence(input: {
  // In learning-path order.
  concepts: MistakeConceptInput[];
}): MistakeIntelligence {
  const analyses = input.concepts.map(analyze);
  const mistaken = analyses.filter(({ mistakes }) => mistakes.length > 0);

  return {
    hasEvidence: input.concepts.some(
      (concept) =>
        concept.reviewCount > 0 ||
        concept.exercises.some(({ result }) => result !== null),
    ),
    totalMistakes: analyses.reduce((total, { mistakes }) => total + mistakes.length, 0),
    weakConcepts: analyses
      .flatMap(({ weakness }) => (weakness ? [weakness] : []))
      // Later concepts of the path come first among equals: they are the freshest.
      .map((weakness, order) => ({ weakness, order }))
      .sort((a, b) => b.weakness.severity - a.weakness.severity || b.order - a.order)
      .slice(0, MISTAKE_CONFIG.weakConcepts)
      .map(({ weakness }) => weakness),
    commonMistakes: patternsOf(mistaken),
    missedTopics: missedTopicsOf(mistaken),
    manyAttemptsLowAccuracy: detect(analyses, "many-attempts-low-accuracy"),
    repeatedlyFailed: detect(analyses, "repeated-failure"),
    lowMastery: detect(analyses, "low-mastery"),
  };
}
