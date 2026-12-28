export type ExerciseType =
  | "multiple-choice"
  | "code-reading"
  | "code-challenge"
  | "code-completion";

interface ExerciseBase {
  id: string;
  conceptId: string;
  prompt: string;
  explanation?: string;
  // A nudge toward the right part of the lesson that does not give the answer away.
  hint?: string;
  // Points earned when the exercise is answered correctly.
  points: number;
}

interface MultipleChoiceExercise extends ExerciseBase {
  type: "multiple-choice";
  options: string[];
  correctIndex: number;
  // A snippet the question is about, shown above the options.
  code?: string;
  // Why each option is right or wrong, in the order of `options` (shown after the answer). The options are shown in a
  // random order; this and the answer always refer to the original index.
  optionExplanations?: string[];
}

// The learner reads the code and types what it prints (or the requested token/flag).
interface CodeReadingExercise extends ExerciseBase {
  type: "code-reading";
  language: string;
  code: string;
  acceptedAnswers: string[];
  caseSensitive?: boolean;
  placeholder?: string;
}

export interface CodeChallengeRequirement {
  // Regular expression the submitted code must match.
  pattern: string;
  flags?: string;
  // Shown to the learner when the requirement is not met.
  message: string;
}

// The learner writes code. It is never executed: it is checked against the
// requirements, so grading is deterministic and safe.
interface CodeChallengeExercise extends ExerciseBase {
  type: "code-challenge";
  language: string;
  starterCode: string;
  requirements: CodeChallengeRequirement[];
  solution: string;
}

// The learner fills the blank (CODE_BLANK) of a snippet. The answer is graded
// by exact, case-sensitive comparison with the accepted answers.
interface CodeCompletionExercise extends ExerciseBase {
  type: "code-completion";
  language: string;
  // Snippet with the blank to fill.
  code: string;
  expectedCompletion: string;
  // Every text that is correct; always includes the expected completion.
  acceptedAnswers: string[];
}

export type Exercise =
  | MultipleChoiceExercise
  | CodeReadingExercise
  | CodeChallengeExercise
  | CodeCompletionExercise;

// What the learner submitted: the option index, the typed output, the code or
// the text that fills the blank.
export type ExerciseAnswer = string;

export interface ExerciseGrade {
  correct: boolean;
  // Requirements of a code challenge that were not met.
  unmet: string[];
}

export interface ExerciseResult {
  // Result of the latest attempt.
  correct: boolean;
  attempts: number;
  // Points earned by the latest attempt.
  score: number;
  lastAnswer: ExerciseAnswer;
  lastAttemptAt: string;
}

export interface PracticeStats {
  totalExercises: number;
  // Exercises answered at least once.
  completedExercises: number;
  // Exercises whose latest attempt is correct.
  correctAnswers: number;
  // correctAnswers / completedExercises, 0-100.
  accuracy: number;
  score: number;
  maxScore: number;
  lastPracticedAt: string | null;
}
