import { Compass, Dumbbell, Play, RotateCcw } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { LOCALE, countOf, plural } from "../../i18n/ptBR";
import { paths } from "../../routes";
import type {
  CoachAction,
  CoachActionKind,
  CoachFact,
  WeeklyGoal,
  WeeklyGoalItem,
} from "../../types/Coach";
import type { ButtonVariant } from "../ui/Button";

// The wording of the learning coach.

export type ActionLevel = "high" | "medium" | "low";

export interface ActionPresentation {
  icon: LucideIcon;
  tone: "attention" | "info" | "neutral";
  // How much the action matters, with the word the learner sees for it.
  level: ActionLevel;
  levelLabel: string;
  tag: string;
  // Short name of the kind of action.
  badge: string;
  // The rule of the priority engine that picked it.
  rule: string;
  // Area and queue, under the title.
  detail: string;
  button: { label: string; to: string; variant: ButtonVariant };
}

const kindText: Record<
  CoachActionKind,
  Pick<ActionPresentation, "icon" | "tone" | "level" | "levelLabel" | "tag" | "badge" | "rule">
> = {
  "urgent-review": {
    icon: RotateCcw,
    tone: "attention",
    level: "high",
    levelLabel: "Prioridade alta",
    tag: "Urgente",
    badge: "Revisão urgente",
    rule: "Revisões urgentes vêm antes de qualquer conteúdo novo.",
  },
  "in-progress-concept": {
    icon: Play,
    tone: "info",
    level: "medium",
    levelLabel: "Prioridade média",
    tag: "Continuar",
    badge: "Aula em andamento",
    rule: "Terminar uma aula já iniciada vem antes de começar outra.",
  },
  "next-concept": {
    icon: Compass,
    tone: "info",
    level: "low",
    levelLabel: "Prioridade baixa",
    tag: "Recomendado",
    badge: "Próximo da trilha",
    rule: "Sem urgências, o melhor passo é seguir a trilha de aprendizado.",
  },
  "reinforce-concept": {
    icon: Dumbbell,
    tone: "neutral",
    level: "low",
    levelLabel: "Prioridade baixa",
    tag: "Recomendado",
    badge: "Reforço recomendado",
    rule: "Com a trilha concluída, reforce o ponto que mais precisa de atenção.",
  },
};

const buttonLabels: Record<CoachActionKind, string> = {
  "urgent-review": "Iniciar revisão",
  "in-progress-concept": "Continuar estudando",
  "next-concept": "Começar a estudar",
  "reinforce-concept": "Reforçar conceito",
};

export function presentAction(action: CoachAction): ActionPresentation {
  const opensReview = action.opens === "review";
  const queue =
    opensReview && action.queueSize > 0
      ? ` · ${countOf(action.queueSize, "conceito", "conceitos")} na fila de revisão`
      : "";

  return {
    ...kindText[action.kind],
    detail: `${action.areaTitle}${queue}`,
    button: opensReview
      ? {
          label: "Iniciar revisão",
          to: paths.review(action.conceptId),
          variant: action.kind === "urgent-review" ? "warning" : "neutral",
        }
      : {
          label: buttonLabels[action.kind],
          to: paths.concept(action.conceptId),
          // The one primary action of a screen is the resume card's.
          variant: "neutral",
        },
  };
}

// One line of the "Por que esta recomendação?" list.
export function describeFact({ code, value = 0 }: CoachFact): string {
  switch (code) {
    case "review-score-urgent":
      return `Pontuação de revisão em ${value}, na faixa urgente`;
    case "review-score":
      return `Pontuação de revisão em ${value}`;
    case "days-without-review":
      return `Sem revisão há ${countOf(value, "dia", "dias")}`;
    case "never-reviewed":
      return value > 0
        ? `Ainda não revisado · último estudo há ${countOf(value, "dia", "dias")}`
        : "Ainda não revisado";
    case "forgetting-risk":
      return "Alto risco de esquecimento";
    case "accuracy-drop":
      return "Acertos na prática diminuíram";
    case "failed-review":
      return "A última revisão não foi aprovada";
    case "review-pending":
      return `${countOf(value, "conceito aguarda", "conceitos aguardam")} revisão`;
    case "lesson-started":
      return "Aula já iniciada";
    case "video-watched":
      return `${value}% do vídeo assistido`;
    case "exercises-remaining":
      return `${countOf(value, "exercício restante", "exercícios restantes")}`;
    case "exercises-done":
      return "Todos os exercícios já respondidos";
    case "no-urgent-review":
      return "Nenhuma revisão urgente pendente";
    case "no-lesson-started":
      return "Nenhuma aula em andamento";
    case "path-next":
      return "Próximo passo da trilha de aprendizado";
    case "no-prerequisites":
      return "Conceito sem pré-requisitos";
    case "prerequisites-done":
      return `${countOf(value, "pré-requisito já concluído", "pré-requisitos já concluídos")}`;
    case "prerequisites-pending":
      return `${countOf(value, "pré-requisito ainda pendente", "pré-requisitos ainda pendentes")}`;
    case "path-complete":
      return "Trilha de aprendizado concluída";
    case "lowest-mastery":
      return `Menor pontuação de domínio: ${value}%`;
    case "weakest-concept":
      return "Conceito ativo mais fraco";
    case "needs-reinforcement":
      return "Precisa de reforço";
  }
}

function formatShortDay(day: string): string {
  const [year, month, date] = day.split("-").map(Number);

  return new Date(year, month - 1, date).toLocaleDateString(LOCALE, {
    day: "2-digit",
    month: "2-digit",
  });
}

export function describeWeek(goal: WeeklyGoal): string {
  const range = `${formatShortDay(goal.weekStart)} a ${formatShortDay(goal.weekEnd)}`;

  if (goal.daysLeft <= 1) {
    return `${range} · último dia`;
  }

  return `${range} · ${plural(goal.daysLeft, "resta", "restam")} ${countOf(goal.daysLeft, "dia", "dias")}`;
}

function remaining(item: WeeklyGoalItem): number {
  return Math.max(item.target - item.done, 0);
}

// What is left to reach the weekly goal.
export function describeRemaining(goal: WeeklyGoal): string {
  const parts = [
    remaining(goal.xp) > 0 ? `${remaining(goal.xp)} XP` : null,
    remaining(goal.reviews) > 0
      ? countOf(remaining(goal.reviews), "revisão", "revisões")
      : null,
    remaining(goal.concepts) > 0
      ? countOf(remaining(goal.concepts), "conceito", "conceitos")
      : null,
  ].filter((part) => part !== null);

  return parts.length > 0
    ? `Faltam ${parts.join(" · ")}`
    : "Todas as metas da semana foram atingidas";
}
