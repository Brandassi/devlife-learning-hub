import {
  Compass,
  Layers,
  RotateCcw,
  Target,
  TriangleAlert,
  Trophy,
} from "lucide-react";
import { countOf } from "../../i18n/ptBR";
import { paths } from "../../routes";
import type {
  AreaInsight,
  ConceptInsight,
  LearningInsights,
  ReviewTargetRecommendation,
} from "../../types/Insights";
import { priorityMeta, reasonLabels } from "../../utils/reviewFormat";
import type { InsightCardProps, InsightMetric } from "./InsightCard";

// The wording of the learning insights: turns the computed data into the
// props of reusable insight cards.

export interface InsightCardEntry extends InsightCardProps {
  id: string;
}

function formatPercent(value: number | null): string {
  return value === null ? "—" : `${value}%`;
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
  ];
}
