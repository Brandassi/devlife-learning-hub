import {
  CalendarClock,
  Compass,
  Gauge,
  Layers,
  RotateCcw,
  Target,
  TriangleAlert,
  Trophy,
} from "lucide-react";
import { LOCALE, countOf } from "../../i18n/ptBR";
import { paths } from "../../routes";
import type {
  AreaInsight,
  CompletionForecast,
  ConceptInsight,
  LearningInsights,
  LearningVelocity,
  ReviewTargetRecommendation,
} from "../../types/Insights";
import { priorityMeta, reasonLabels } from "../../utils/reviewFormat";
import type { InsightCardProps, InsightMetric } from "./InsightCard";

// The wording of the learning insights: turns the computed data into the
// props of reusable insight cards.

export interface InsightCardEntry extends InsightCardProps {
  id: string;
}

const numberFormat = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 1 });

function formatNumber(value: number): string {
  return numberFormat.format(value);
}

function formatDay(day: string): string {
  const [year, month, date] = day.split("-").map(Number);

  return new Date(year, month - 1, date).toLocaleDateString(LOCALE, {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

function formatPercent(value: number | null): string {
  return value === null ? "—" : `${value}%`;
}

// "5 dias", "3 semanas", "4 meses".
function formatDuration(days: number): string {
  if (days < 14) {
    return countOf(days, "dia", "dias");
  }

  if (days < 60) {
    return countOf(Math.round(days / 7), "semana", "semanas");
  }

  return countOf(Math.round(days / 30), "mês", "meses");
}

function conceptMetrics(concept: ConceptInsight): InsightMetric[] {
  const metrics: InsightMetric[] = [
    { label: "Domínio", value: `${concept.percentage}%` },
  ];

  if (concept.practiceTotal > 0) {
    metrics.push({
      label: "Exercícios corretos",
      value: `${concept.practiceCorrect}/${concept.practiceTotal}`,
    });
  }

  if (concept.xpAvailable > 0) {
    metrics.push({
      label: "XP",
      value: `${concept.xpEarned}/${concept.xpAvailable}`,
    });
  }

  if (concept.reviewScore !== null) {
    metrics.push({
      label: "Pontuação de revisão",
      value: String(concept.reviewScore),
    });
  }

  return metrics;
}

function areaMetrics(area: AreaInsight): InsightMetric[] {
  return [
    { label: "Domínio médio", value: `${area.averageMastery}%` },
    {
      label: "Dominados",
      value: `${area.masteredConcepts}/${area.totalConcepts}`,
    },
    { label: "Prática", value: formatPercent(area.practiceAccuracy) },
    { label: "XP", value: `${area.xpEarned}/${area.xpAvailable}` },
  ];
}

function areaDetail(area: AreaInsight): string {
  const started = countOf(
    area.startedConcepts,
    "conceito iniciado",
    "conceitos iniciados",
  );

  return `${started} de ${area.totalConcepts}`;
}

function strongestConceptCard(concept: ConceptInsight | null): InsightCardEntry {
  const base: InsightCardEntry = {
    id: "strongest-concept",
    label: "Conceito mais forte",
    icon: Trophy,
    tone: "positive",
    empty:
      "Assista a uma aula ou responda um exercício para descobrir seu conceito mais forte.",
  };

  if (!concept) {
    return base;
  }

  return {
    ...base,
    title: concept.title,
    titleTo: paths.concept(concept.conceptId),
    detail: concept.areaTitle,
    metrics: conceptMetrics(concept),
    action: { label: "Abrir conceito", to: paths.concept(concept.conceptId) },
  };
}

function weakestConceptCard(concept: ConceptInsight | null): InsightCardEntry {
  const base: InsightCardEntry = {
    id: "weakest-concept",
    label: "Conceito mais fraco",
    icon: Target,
    tone: "attention",
    empty:
      "Inicie ao menos dois conceitos para comparar e descobrir onde reforçar.",
  };

  if (!concept) {
    return base;
  }

  return {
    ...base,
    title: concept.title,
    titleTo: paths.concept(concept.conceptId),
    detail: concept.areaTitle,
    metrics: conceptMetrics(concept),
    action: {
      label: "Reforçar conceito",
      to: paths.concept(concept.conceptId),
    },
  };
}

function strongestAreaCard(area: AreaInsight | null): InsightCardEntry {
  const base: InsightCardEntry = {
    id: "strongest-area",
    label: "Área mais forte",
    icon: Layers,
    tone: "positive",
    empty: "Estude conceitos de uma área para ver seu desempenho aqui.",
  };

  if (!area) {
    return base;
  }

  return {
    ...base,
    title: area.title,
    titleTo: paths.knowledgeArea(area.areaId),
    detail: areaDetail(area),
    metrics: areaMetrics(area),
    action: { label: "Ver área", to: paths.knowledgeArea(area.areaId) },
  };
}

function weakestAreaCard(area: AreaInsight | null): InsightCardEntry {
  const base: InsightCardEntry = {
    id: "weakest-area",
    label: "Área mais fraca",
    icon: TriangleAlert,
    tone: "attention",
    empty: "Estude em ao menos duas áreas para comparar o desempenho.",
  };

  if (!area) {
    return base;
  }

  return {
    ...base,
    title: area.title,
    titleTo: paths.knowledgeArea(area.areaId),
    detail: areaDetail(area),
    metrics: areaMetrics(area),
    action: { label: "Ver área", to: paths.knowledgeArea(area.areaId) },
  };
}

function nextConceptCard(next: LearningInsights["nextConcept"]): InsightCardEntry {
  const base: InsightCardEntry = {
    id: "next-concept",
    label: "Próximo conceito recomendado",
    icon: Compass,
    tone: "info",
    empty: "Você já passou por todos os conceitos do curso.",
  };

  if (!next) {
    return base;
  }

  const continuing = next.kind === "continue";

  return {
    ...base,
    title: next.title,
    titleTo: paths.concept(next.conceptId),
    detail: continuing
      ? `Continue de onde parou · ${next.watchedPercent}% da aula assistida`
      : "Próximo passo da trilha de aprendizado",
    metrics: [{ label: "Área", value: next.areaTitle }],
    action: {
      label: continuing ? "Continuar estudando" : "Começar a estudar",
      to: paths.concept(next.conceptId),
    },
  };
}

function reviewTargetCard(
  target: ReviewTargetRecommendation | null,
): InsightCardEntry {
  const base: InsightCardEntry = {
    id: "review-target",
    label: "Alvo de revisão recomendado",
    icon: RotateCcw,
    tone: "neutral",
    empty: "Nada para revisar no momento.",
  };

  if (!target) {
    return base;
  }

  if (target.kind === "reinforce") {
    return {
      ...base,
      title: target.title,
      titleTo: paths.concept(target.conceptId),
      detail: "Nada vencido na fila: vale reforçar o conceito mais fraco",
      metrics: [
        { label: "Domínio", value: `${target.score}%` },
        { label: "Área", value: target.areaTitle },
      ],
      action: {
        label: "Reforçar conceito",
        to: paths.concept(target.conceptId),
      },
    };
  }

  const priority = target.priority ? priorityMeta[target.priority] : null;
  const reasons = target.reasons.map((reason) => reasonLabels[reason]);
  const metrics: InsightMetric[] = [
    { label: "Pontuação de revisão", value: String(target.score) },
  ];

  if (priority) {
    metrics.push({ label: "Prioridade", value: priority.label });
  }

  metrics.push({
    label: "Na fila",
    value: countOf(target.queueSize, "conceito", "conceitos"),
  });

  return {
    ...base,
    tone:
      target.priority === "urgent" || target.priority === "high"
        ? "attention"
        : "neutral",
    title: target.title,
    titleTo: paths.concept(target.conceptId),
    // The coach lists every reason; the card keeps the first two.
    detail:
      reasons.length > 0 ? reasons.slice(0, 2).join(" · ") : target.areaTitle,
    metrics,
    action: { label: "Iniciar revisão", to: paths.review(target.conceptId) },
  };
}

const trendInsights = {
  up: {
    tone: "positive",
    text: "Acelerando em relação à semana anterior",
  },
  steady: {
    tone: "info",
    text: "Estável em relação à semana anterior",
  },
  down: {
    tone: "attention",
    text: "Desacelerando em relação à semana anterior",
  },
} as const;

function velocityCard(velocity: LearningVelocity): InsightCardEntry {
  const base: InsightCardEntry = {
    id: "velocity",
    label: "Ritmo de aprendizado",
    icon: Gauge,
  };

  if (velocity.trend === "none") {
    return {
      ...base,
      tone: "attention",
      empty:
        "Nenhuma atividade nos últimos 14 dias. Responda exercícios para medir seu ritmo.",
    };
  }

  const { tone, text } = trendInsights[velocity.trend];

  return {
    ...base,
    tone,
    title: `${formatNumber(velocity.xpPerWeek)} XP por semana`,
    detail: text,
    metrics: [
      {
        label: "Exercícios por semana",
        value: formatNumber(velocity.exercisesPerWeek),
      },
      { label: "Dias ativos", value: `${velocity.activeDays} de 14` },
      { label: "XP nos últimos 7 dias", value: String(velocity.xpLast7Days) },
      {
        label: "XP nos 7 dias anteriores",
        value: String(velocity.xpPrevious7Days),
      },
    ],
  };
}

const confidenceLabels = {
  low: "Baixa",
  medium: "Média",
  high: "Alta",
} as const;

function forecastCard(forecast: CompletionForecast): InsightCardEntry {
  const base: InsightCardEntry = {
    id: "completion-forecast",
    label: "Previsão de conclusão do curso",
    icon: CalendarClock,
  };
  const progress: InsightMetric = {
    label: "Exercícios concluídos",
    value: `${forecast.completionPercent}%`,
  };
  const pace: InsightMetric = {
    label: "Ritmo",
    value: `${formatNumber(forecast.xpPerDay)} XP por dia`,
  };
  const remaining: InsightMetric = {
    label: "XP restante",
    value: String(forecast.remainingXP),
  };

  switch (forecast.status) {
    case "complete":
      return {
        ...base,
        tone: "positive",
        title: "Curso concluído",
        detail: "Você ganhou todo o XP dos exercícios do curso.",
        metrics: [
          progress,
          { label: "XP", value: `${forecast.totalXP}/${forecast.maxXP}` },
        ],
      };
    case "projected":
      return {
        ...base,
        tone: "info",
        title: formatDay(forecast.estimatedDate ?? ""),
        detail: `No ritmo atual, em cerca de ${formatDuration(forecast.daysRemaining ?? 0)}`,
        metrics: [
          progress,
          remaining,
          pace,
          { label: "Confiança", value: confidenceLabels[forecast.confidence] },
        ],
      };
    case "far":
      return {
        ...base,
        tone: "attention",
        title: "Mais de 2 anos",
        detail: "No ritmo atual, a conclusão ainda está muito distante.",
        metrics: [progress, remaining, pace],
      };
    default:
      return {
        ...base,
        tone: "neutral",
        empty:
          "Sem previsão ainda. Responda exercícios corretamente para estimar quando você conclui o curso.",
      };
  }
}

export function buildInsightCards(
  insights: LearningInsights,
): InsightCardEntry[] {
  return [
    strongestConceptCard(insights.strongestConcept),
    weakestConceptCard(insights.weakestConcept),
    strongestAreaCard(insights.strongestArea),
    weakestAreaCard(insights.weakestArea),
    nextConceptCard(insights.nextConcept),
    reviewTargetCard(insights.reviewTarget),
    velocityCard(insights.velocity),
    forecastCard(insights.forecast),
  ];
}
