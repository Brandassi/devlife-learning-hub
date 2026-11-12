import { Check, Compass, RotateCcw, Target } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { countOf } from "../../i18n/ptBR";
import { paths } from "../../routes";
import { START_LESSON_PERCENT } from "../../services/missionEngine";
import type { Mission, MissionProgress } from "../../types/Missions";
import { priorityMeta, reasonLabels } from "../../utils/reviewFormat";
import type { ButtonVariant } from "../ui/Button";
import type { ActionLevel } from "../coach/coachText";
import { presentAction } from "../coach/coachText";

// The wording of the daily missions. The coach's own wording (badges, levels,
// the rule behind a recommendation) is reused through presentAction.

export type MissionTone = "attention" | "info" | "neutral";

export interface MissionPresentation {
  icon: LucideIcon;
  tone: MissionTone;
  eyebrow: string;
  // Priority or state of the mission, in the coach's chip.
  chip: { level: ActionLevel | "done"; label: string; tag: string };
  // Short name of the kind of mission.
  badge: string;
  title: string;
  detail: string;
  objective: string;
  progressLabel: string;
  why: string;
  // The reward is no longer an estimate once the mission is done.
  rewardTitle: string;
  rewards: string[];
  button: { label: string; to: string; variant: ButtonVariant };
}

const eyebrows = {
  main: "Missão principal",
  review: "Missão de revisão",
  mastery: "Missão de domínio",
} as const;

// The review engine has four priorities; the coach's chip has three levels.
const reviewLevels = {
  urgent: "high",
  high: "high",
  medium: "medium",
  low: "low",
} as const;

const levelLabels: Record<ActionLevel, string> = {
  high: "Prioridade alta",
  medium: "Prioridade média",
  low: "Prioridade baixa",
};

function describeTitle(mission: Mission): string {
  switch (mission.goal) {
    case "complete-review":
      return mission.type === "review"
        ? `Revisar ${mission.title}`
        : `Concluir revisão: ${mission.title}`;
    case "finish-lesson":
      return `Terminar aula: ${mission.title}`;
    case "start-lesson":
      return `Começar: ${mission.title}`;
    case "answer-exercises":
      return `Praticar: ${mission.title}`;
    case "revisit-lesson":
      return `Retomar: ${mission.title}`;
    case "reach-mastery":
      return `Dominar ${mission.title}`;
  }
}

function describeMasteryStep({ mastery, remaining }: Mission): string {
  switch (mastery?.step) {
    case "exercises":
      return mastery.retry
        ? `Refazer ${countOf(remaining, "exercício incorreto", "exercícios incorretos")}`
        : `Responder ${countOf(remaining, "exercício restante", "exercícios restantes")}`;
    case "video":
      return "Terminar a aula";
    case "review":
      return "Concluir a revisão do conceito";
    default:
      return "Concluir o que falta no conceito";
  }
}

function describeObjective(mission: Mission): string {
  if (mission.completed) {
    return "Objetivo cumprido hoje.";
  }

  switch (mission.goal) {
    case "complete-review":
      return "Responder à revisão e recuperar a pontuação do conceito.";
    case "finish-lesson":
      return `Assistir ao restante da aula: faltam ${mission.remaining}%.`;
    case "start-lesson":
      return `Assistir a ${START_LESSON_PERCENT}% da aula para começar o conceito.`;
    case "answer-exercises":
      return `Responder ${countOf(mission.remaining, "exercício restante", "exercícios restantes")}.`;
    case "revisit-lesson":
      return "Revisitar o conceito e praticar hoje.";
    case "reach-mastery":
      return `${describeMasteryStep(mission)} para chegar a ${mission.mastery?.target ?? 0}% de domínio.`;
  }
}

export function describeProgress(
  progress: MissionProgress,
  goal: Mission["goal"],
): string {
  const { done, total, unit } = progress;

  switch (unit) {
    case "percent":
      return goal === "start-lesson"
        ? `${done}% de ${total}% da aula`
        : `${done}% da aula assistida`;
    case "exercises":
      return `${done} de ${countOf(total, "exercício", "exercícios")}`;
    case "reviews":
      return done >= total ? "Revisão concluída" : "Revisão pendente";
    case "steps":
      return done >= total ? "Concluída hoje" : "Pendente";
    case "mastery":
      return `${done}% de ${total}% de domínio`;
  }
}

function describeWhy(mission: Mission, rule: string | null): string {
  switch (mission.goal) {
    case "complete-review": {
      const reasons = (mission.review?.reasons ?? []).map(
        (reason) => reasonLabels[reason],
      );

      if (reasons.length > 0) {
        return reasons.join(" · ");
      }

      return rule ?? "Revisar a tempo evita esquecer o que já foi aprendido.";
    }
    case "reach-mastery": {
      const missing = Math.max(
        (mission.mastery?.target ?? 0) - (mission.mastery?.percentage ?? 0),
        0,
      );

      if (mission.completed) {
        return "O conceito chegou ao domínio.";
      }

      return missing > 0
        ? `Faltam ${missing} pontos para dominar: é o conceito mais próximo da meta.`
        : "O domínio já passou da meta, mas ainda depende de uma parte fraca.";
    }
    default:
      return rule ?? "Mantém o ritmo da trilha de aprendizado.";
  }
}

export function describeReward({ reward }: Mission): string[] {
  return [
    reward.xp > 0 ? `+${reward.xp} XP` : null,
    reward.mastered ? "Conceito dominado" : null,
    !reward.mastered && reward.mastery > 0
      ? `até +${reward.mastery} pts de domínio`
      : null,
    reward.retention ? "Renova a retenção" : null,
    reward.path ? "Avança a trilha" : null,
  ].filter((item) => item !== null);
}

// Missions guide; the one primary action of Home is the resume card's.
function describeButton(mission: Mission): MissionPresentation["button"] {
  const concept = paths.concept(mission.conceptId);

  if (mission.completed) {
    return { label: "Abrir conceito", to: concept, variant: "neutral" };
  }

  const urgent = mission.review?.priority === "urgent";

  switch (mission.goal) {
    case "complete-review":
      return {
        label: "Iniciar revisão",
        to: paths.review(mission.conceptId),
        variant: urgent ? "warning" : "neutral",
      };
    case "finish-lesson":
      return { label: "Continuar estudando", to: concept, variant: "neutral" };
    case "start-lesson":
      return { label: "Começar a estudar", to: concept, variant: "neutral" };
    case "answer-exercises":
      return { label: "Praticar exercícios", to: concept, variant: "neutral" };
    case "revisit-lesson":
      return { label: "Retomar conceito", to: concept, variant: "neutral" };
    case "reach-mastery":
      if (mission.mastery?.step === "review") {
        return {
          label: "Iniciar revisão",
          to: paths.review(mission.conceptId),
          variant: "neutral",
        };
      }

      return {
        label:
          mission.mastery?.step === "video"
            ? "Continuar estudando"
            : "Praticar exercícios",
        to: concept,
        variant: "neutral",
      };
  }
}

export function presentMission(mission: Mission): MissionPresentation {
  const coachAction = mission.type === "main" ? mission.action : null;
  const action = coachAction ? presentAction(coachAction) : null;

  let icon: LucideIcon = Compass;
  let tone: MissionTone = "info";
  let badge = "Missão do dia";
  let chip: MissionPresentation["chip"] = {
    level: "low",
    label: levelLabels.low,
    tag: "Recomendado",
  };

  if (mission.type === "main" && action) {
    ({ icon, tone, badge } = action);
    chip = { level: action.level, label: action.levelLabel, tag: action.tag };
  } else if (mission.type === "review") {
    const priority = mission.review?.priority ?? null;

    icon = RotateCcw;
    badge = "Revisão pendente";
    tone = priority === "urgent" || priority === "high" ? "attention" : "info";
    chip = priority
      ? {
          level: reviewLevels[priority],
          label: levelLabels[reviewLevels[priority]],
          tag: priorityMeta[priority].label,
        }
      : { level: "low", label: levelLabels.low, tag: "Em dia" };
  } else if (mission.type === "mastery") {
    icon = Target;
    badge = "Rumo ao domínio";
    chip = {
      level: "medium",
      label: "Domínio",
      tag: `${mission.mastery?.percentage ?? 0}%`,
    };
  }

  if (mission.completed) {
    icon = Check;
    tone = "neutral";
    chip = { level: "done", label: "Missão", tag: "Concluída" };
  }

  const score = mission.review ? ` · Pontuação ${mission.review.score}` : "";

  return {
    icon,
    tone,
    eyebrow: eyebrows[mission.type],
    chip,
    badge,
    title: describeTitle(mission),
    detail: `${mission.areaTitle}${score}`,
    objective: describeObjective(mission),
    progressLabel: describeProgress(mission.progress, mission.goal),
    why: describeWhy(mission, action?.rule ?? null),
    rewardTitle: mission.completed ? "Recompensa" : "Recompensa esperada",
    rewards: mission.completed ? ["Conquistada"] : describeReward(mission),
    button: describeButton(mission),
  };
}
