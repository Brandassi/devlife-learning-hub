import type { ReferenceType, ResourceType } from "../types/ConceptResources";
import type { ExerciseType } from "../types/Exercise";
import type { MasteryStatus } from "../types/Mastery";
import type { SearchResultType } from "../types/Search";

// Locale of every formatted date and number in the interface.
export const LOCALE = "pt-BR";

const percentFormat = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 2 });

// "3,45%": the decimal separator of the locale.
export function formatPercent(value: number): string {
  return `${percentFormat.format(value)}%`;
}

// Picks the singular for exactly one item, the plural otherwise.
export function plural(count: number, singular: string, pluralForm: string): string {
  return count === 1 ? singular : pluralForm;
}

// "1 conceito", "3 conceitos".
export function countOf(count: number, singular: string, pluralForm: string): string {
  return `${count} ${plural(count, singular, pluralForm)}`;
}

// Labels shown to the learner; the keys are internal values and never change.
export const masteryStatusLabels: Record<MasteryStatus, string> = {
  NOT_STARTED: "Não iniciado",
  IN_PROGRESS: "Em andamento",
  MASTERED: "Dominado",
};

// Search results: the kind of each, the heading of its group and its action.
export const searchTypeLabels: Record<SearchResultType, string> = {
  concept: "Conceito",
  area: "Área",
  note: "Nota",
  content: "Conteúdo de estudo",
  reference: "Referência",
  resource: "Recurso",
};

export const searchGroupLabels: Record<SearchResultType, string> = {
  concept: "Conceitos",
  area: "Áreas",
  note: "Notas",
  content: "Conteúdo de estudo",
  reference: "Referências",
  resource: "Recursos",
};

export const searchActionLabels: Record<SearchResultType, string> = {
  concept: "Abrir conceito",
  area: "Abrir área",
  note: "Abrir nota",
  content: "Abrir conteúdo",
  reference: "Abrir referência",
  resource: "Abrir recurso",
};

export const referenceTypeLabels: Record<ReferenceType, string> = {
  oracle: "Documentação Oracle",
  "dev-java": "Dev.java",
  javadoc: "Javadoc",
  junit: "JUnit",
};

export const resourceTypeLabels: Record<ResourceType, string> = {
  project: "Projeto prático",
  hackerrank: "HackerRank",
  beecrowd: "Beecrowd",
  exercism: "Exercism",
  leetcode: "LeetCode",
};

export const exerciseTypeLabels: Record<ExerciseType, string> = {
  "multiple-choice": "Múltipla escolha",
  "code-reading": "Leitura de código",
  "code-completion": "Completar código",
  "code-challenge": "Desafio de código",
};
