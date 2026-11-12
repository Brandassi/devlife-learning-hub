import { countOf } from "../../../i18n/ptBR";
import { paths } from "../../../routes";
import { REVIEW_CONFIG } from "../../../services/reviewScoring";
import type {
  PlanAction,
  PlanActionKind,
  PlanFact,
  PlanImpact,
  PlanTier,
  WeekGoal,
} from "../../../types/StudyPlan";

// The wording of the study plan. The engine (services/studyPlanEngine.ts) only
// produces codes and numbers.

export const tierLabels: Record<PlanTier, string> = {
  "overdue-review": "Revisão atrasada",
  "failed-review": "Revisão reprovada",
  "repeated-mistakes": "Erro repetido",
  "low-mastery": "Domínio baixo",
  "unfinished-concept": "Aula em andamento",
  reinforcement: "Reforço",
};

export const kindLabels: Record<PlanActionKind, string> = {
  review: "Revisão",
  practice: "Prática",
  lesson: "Aula",
};

export const impactLabels: Record<PlanImpact, string> = {
  high: "Impacto alto",
  medium: "Impacto médio",
  low: "Impacto baixo",
};

const priorityWords: Record<string, string> = {
  urgent: "urgente",
  high: "alta",
  medium: "média",
  low: "baixa",
};

function startsLesson(action: PlanAction): boolean {
  return action.kind === "lesson" && action.reasons.some((fact) => fact.code === "next-lesson");
}

// "Próxima aula" is a lesson not started: the tier says it is unfinished work.
export function tierLabel(action: PlanAction): string {
  return startsLesson(action) ? "Próxima aula" : tierLabels[action.tier];
}

export function actionTitle(action: PlanAction): string {
  switch (action.kind) {
    case "review":
      return `Revisar ${action.title}`;
    case "practice":
      return `Praticar ${action.title}`;
    case "lesson":
      return startsLesson(action) ? `Começar ${action.title}` : `Continuar ${action.title}`;
  }
}

export function actionButton(action: PlanAction): string {
  switch (action.kind) {
    case "review":
      return "Revisar";
    case "practice":
      return "Praticar";
    case "lesson":
      return startsLesson(action) ? "Começar aula" : "Continuar aula";
  }
}

export function actionPath(action: PlanAction): string {
  return action.opens === "review"
    ? paths.review(action.conceptId)
    : paths.concept(action.conceptId);
}

export function describeFact(fact: PlanFact): string {
  const a = fact.a ?? 0;
  const b = fact.b ?? 0;

  switch (fact.code) {
    case "review-overdue":
      return `Revisão atrasada: pontuação ${a}, prioridade ${priorityWords[fact.text ?? "high"] ?? fact.text}`;
    case "forgotten":
      return "A memória do conceito enfraqueceu";
    case "low-review-score":
      return `Pontuação de revisão ${a} (o mínimo é ${REVIEW_CONFIG.threshold})`;
    case "failed-reviews":
      return `${countOf(a, "revisão reprovada", "revisões reprovadas")} de ${b}`;
    case "wrong-exercises":
      return `${a} de ${countOf(b, "exercício respondido", "exercícios respondidos")} ainda ${a === 1 ? "errado" : "errados"}`;
    case "persistent-wrong":
      return `${countOf(a, "exercício errado", "exercícios errados")} mesmo após novas tentativas`;
    case "accuracy":
      return `${a}% de acerto em ${countOf(b, "tentativa", "tentativas")}`;
    case "unanswered-exercises":
      return `${countOf(a, "exercício ainda não respondido", "exercícios ainda não respondidos")}`;
    case "low-mastery":
      return `Domínio em ${a}%`;
    case "lesson-progress":
      return `${a}% da aula assistida`;
    case "lesson-remaining":
      return `Faltam cerca de ${a} min de aula`;
    case "next-lesson":
      return "É a próxima aula do seu caminho";
    case "weak-area":
      return `A área ${fact.text} está abaixo da linha (${a}%)`;
  }
}

export function goalTitle(goal: WeekGoal): string {
  switch (goal.id) {
    case "reviews":
      return `Fazer ${countOf(goal.count, "revisão", "revisões")}`;
    case "mistakes":
      return `Corrigir erros repetidos em ${countOf(goal.count, "conceito", "conceitos")}`;
    case "practice":
      return `Praticar ${countOf(goal.count, "conceito já estudado", "conceitos já estudados")}`;
    case "lessons":
      return `Avançar ${countOf(goal.count, "aula", "aulas")}`;
  }
}

export function formatMinutes(minutes: number): string {
  if (minutes < 60) {
    return `${minutes} min`;
  }

  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;

  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}

export const kindFocusLabels: Record<PlanActionKind, string> = {
  review: "revisar o que está atrasado",
  practice: "praticar o que já foi estudado",
  lesson: "avançar nas aulas",
};
