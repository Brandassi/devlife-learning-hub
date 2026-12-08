export type DrillCardCategory =
  | 'syntax'
  | 'control-flow'
  | 'exceptions'
  | 'collections'
  | 'oop-core';

export type DrillCardDifficulty = 'iniciante' | 'intermediario';

export interface DrillCard {
  id: string;
  category: DrillCardCategory;
  categoryLabel: string;
  difficulty: DrillCardDifficulty;
  question: string;
  answerSummary: string;
  codeSnippet: string;
  explanation: string;
  practicalTip?: string;
}
