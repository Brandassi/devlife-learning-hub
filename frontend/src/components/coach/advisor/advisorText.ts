import { countOf, formatPercent } from "../../../i18n/ptBR";
import type {
  ImpactInsight,
  NextConcept,
  ReviewPressure,
  ReviewRisk,
  WhyInsight,
} from "../../../types/CoachInsights";
import { priorityMeta } from "../../../utils/reviewFormat";

// The wording of the coach's advice. Each row is a label, a value and an
// optional hint, so the cards stay scannable.

export interface AdviceRow {
  label: string;
  value: string;
  hint?: string;
}

function names(items: readonly { title: string }[], limit = 3): string {
  const shown = items.slice(0, limit).map((item) => item.title);
  const rest = items.length - shown.length;

  return rest > 0 ? `${shown.join(", ")} e mais ${rest}` : shown.join(", ");
}

// Why this recommendation --------------------------------------------------------

export function describeWhy({
  prerequisites,
  continuity,
  dependents,
  review,
}: WhyInsight): AdviceRow[] {
  const prerequisiteRow: AdviceRow =
    prerequisites.total === 0
      ? { label: "Pré-requisitos", value: "Sem pré-requisitos" }
      : {
          label: "Pré-requisitos",
          value: `${prerequisites.completed} de ${prerequisites.total} concluídos`,
          hint:
            prerequisites.pending.length > 0
              ? `Pendentes: ${names(prerequisites.pending)}`
              : names(prerequisites.done),
        };

  const continuityRow = ((): AdviceRow => {
    switch (continuity.kind) {
      case "start":
        return { label: "Continuidade", value: "Primeiro passo da trilha" };
      case "follows":
        return {
          label: "Continuidade",
          value: `Dá sequência a ${continuity.from.title}`,
          hint: "Último conceito concluído da trilha",
        };
      case "same-area":
        return {
          label: "Continuidade",
          value: `Segue na área ${continuity.area.title}`,
          hint: `Depois de ${continuity.from.title}`,
        };
      case "new-area":
        return {
          label: "Continuidade",
          value: `Passa de ${continuity.from.title} para ${continuity.to.title}`,
          hint: "A trilha segue em outra área",
        };
      case "revisit":
        return {
          label: "Continuidade",
          value: "Reforça um conceito já concluído",
          hint: continuity.resume
            ? `A trilha continua em ${continuity.resume.title}`
            : undefined,
        };
    }
  })();

  const dependentsRow: AdviceRow =
    dependents.total === 0
      ? { label: "Dependências", value: "Nenhum conceito pendente depende dele" }
      : dependents.unlockable > 0
        ? {
            label: "Dependências",
            value: `Libera ${countOf(dependents.unlockable, "conceito", "conceitos")}`,
            hint:
              dependents.total > dependents.unlockable
                ? `${dependents.total - dependents.unlockable} ainda aguardam outros pré-requisitos`
                : undefined,
          }
        : {
            label: "Dependências",
            value: `${countOf(dependents.total, "conceito depende", "conceitos dependem")} dele`,
          };

  const queue =
    review.queueSize === 0
      ? "Nenhuma revisão pendente"
      : `${countOf(review.queueSize, "conceito aguarda", "conceitos aguardam")} revisão`;
  const queueHint = [
    review.queueSize > 0
      ? review.urgent > 0
        ? countOf(review.urgent, "urgente", "urgentes")
        : "nenhuma urgente"
      : null,
    review.concept
      ? `este conceito: pontuação ${review.concept.score}${review.concept.needsReview ? ` (${priorityMeta[review.concept.priority].label.toLowerCase()})` : ""}`
      : null,
  ].filter((part) => part !== null);

  return [
    prerequisiteRow,
    continuityRow,
    dependentsRow,
    {
      label: "Revisão",
      value: queue,
      hint: queueHint.length > 0 ? queueHint.join(" · ") : undefined,
    },
  ];
}

// Impact preview ----------------------------------------------------------------------

const arrow = (before: string, after: string) => `${before} → ${after}`;

export function describeImpact(impact: ImpactInsight): {
  rows: AdviceRow[];
  ignored: string;
} {
  switch (impact.kind) {
    case "completion": {
      const { area, course, unlocked, ignored } = impact;

      return {
        rows: [
          {
            label: "Conceitos liberados",
            value:
              unlocked === 0
                ? "Nenhum conceito novo"
                : countOf(unlocked, "conceito novo", "conceitos novos"),
          },
          {
            label: `Área · ${area.title}`,
            value: arrow(
              formatPercent(area.percent.before),
              formatPercent(area.percent.after),
            ),
            hint: `${arrow(String(area.learned.before), String(area.learned.after))} de ${area.total} concluídos`,
          },
          {
            label: "Curso",
            value: arrow(
              formatPercent(course.percent.before),
              formatPercent(course.percent.after),
            ),
            hint: `${arrow(String(course.learned.before), String(course.learned.after))} de ${course.total} concluídos`,
          },
        ],
        ignored:
          ignored.blocked.length > 0
            ? `${countOf(ignored.blocked.length, "conceito segue", "conceitos seguem")} dependendo dele: ${names(ignored.blocked)}.`
            : "Nenhum conceito fica bloqueado; a trilha apenas avança mais devagar.",
      };
    }

    case "review":
      return {
        rows: [
          {
            label: "Fila de revisão",
            value: arrow(String(impact.queue.before), String(impact.queue.after)),
            hint: "conceitos aguardando revisão",
          },
          {
            label: "Pontuação de revisão",
            value: String(impact.score),
            hint: impact.priority ? `Prioridade ${priorityMeta[impact.priority].label.toLowerCase()}` : undefined,
          },
          {
            label: "Conclusão",
            value: "Sem alteração",
            hint: "O conceito já foi concluído: área e curso não mudam.",
          },
        ],
        ignored: `O conceito continua na fila com pontuação ${impact.score}, e o risco de esquecimento só cresce com o tempo.`,
      };

    case "reinforcement":
      return {
        rows: [
          {
            label: "Domínio atual",
            value: `${impact.mastery}%`,
            hint: `Meta de domínio: ${impact.target}%`,
          },
          {
            label: "Conclusão",
            value: "Sem alteração",
            hint: "O conceito já foi concluído: área e curso não mudam.",
          },
        ],
        ignored:
          "Nada fica bloqueado, mas o conceito continua sendo o ponto mais fraco do curso.",
      };
  }
}

// What comes next ---------------------------------------------------------------------

export function describeNext(item: NextConcept): string {
  const base =
    item.relation === "unlocked" ? "Liberado ao concluir" : "Segue na trilha";

  return item.pendingPrerequisites > 0
    ? `${item.areaTitle} · ${base} · ${countOf(item.pendingPrerequisites, "pré-requisito pendente", "pré-requisitos pendentes")}`
    : `${item.areaTitle} · ${base}`;
}

// Review risks ------------------------------------------------------------------------

const pressureLabels: Record<ReviewPressure, string> = {
  low: "Baixa",
  moderate: "Moderada",
  high: "Alta",
};

function describeDue(days: number): string {
  return days === 0 ? "hoje" : days === 1 ? "amanhã" : `em ${days} dias`;
}

export function describeRisk(risk: ReviewRisk): {
  summary: string;
  rows: AdviceRow[];
} {
  const pressure: AdviceRow = {
    label: "Pressão de revisão",
    value: `${pressureLabels[risk.pressure]} · ${risk.pressurePercent}%`,
    hint:
      risk.learned === 0
        ? "Nenhum conceito concluído ainda"
        : `${risk.overdue} de ${countOf(risk.learned, "conceito concluído", "conceitos concluídos")} em atraso`,
  };

  if (risk.clear) {
    return {
      summary: "Tudo em dia",
      rows: [
        {
          label: "Situação",
          value: "Sem revisões atrasadas",
          hint: `Nenhum conceito deve vencer nos próximos ${risk.horizonDays} dias.`,
        },
        pressure,
      ],
    };
  }

  return {
    summary: risk.overdue > 0 ? "Atenção" : "Acompanhe",
    rows: [
      {
        label: "Revisões atrasadas",
        value: String(risk.overdue),
        hint:
          risk.overdue === 0
            ? "Nenhuma no momento"
            : risk.urgent > 0
              ? countOf(risk.urgent, "urgente", "urgentes")
              : "nenhuma urgente",
      },
      {
        label: `Em risco · próximos ${risk.horizonDays} dias`,
        value: String(risk.atRiskCount),
        hint:
          risk.atRisk.length > 0
            ? risk.atRisk
                .map((item) => `${item.title} (${describeDue(item.dueInDays)})`)
                .join(", ")
            : "Nenhum no período",
      },
      pressure,
    ],
  };
}
