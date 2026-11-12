import { countOf, plural } from "../../i18n/ptBR";
import type {
  AreaDiagnosis,
  Evidence,
  Recommendation,
  RecommendationKind,
} from "../../types/Diagnosis";
import type { ReviewPriority } from "../../types/Review";
import { priorityMeta } from "../../utils/reviewFormat";

// The wording of the learning diagnosis.

export const recommendationLabels: Record<RecommendationKind, string> = {
  concept: "Estudar de novo",
  review: "Revisar",
  exercises: "Praticar",
};

export const recommendationButtons: Record<RecommendationKind, string> = {
  concept: "Abrir conceito",
  review: "Iniciar revisão",
  exercises: "Ir para os exercícios",
};

// A fact behind a recommendation, with its numbers.
export function describeEvidence({ code, a = 0, b = 0, text = "" }: Evidence): string {
  switch (code) {
    case "high-attempts-low-accuracy":
      return `${countOf(a, "tentativa", "tentativas")} e só ${b}% de acerto`;
    case "persistent-wrong":
      return a === 1
        ? "1 exercício tentado mais de uma vez continua errado"
        : `${a} exercícios tentados mais de uma vez continuam errados`;
    case "wrong-exercises":
      return `${a} de ${countOf(b, "exercício respondido", "exercícios respondidos")} ${plural(a, "está errado", "estão errados")}`;
    case "failed-review":
      return `${a} de ${countOf(b, "revisão", "revisões")} sem aprovação`;
    case "review-due":
      return `Revisão pendente, prioridade ${priorityMeta[text as ReviewPriority]?.label.toLowerCase() ?? text}`;
    case "low-review-score":
      return `Pontuação de revisão ${a}`;
    case "weak-area":
      return `${text} está abaixo da linha (${a}% de acerto)`;
    case "lesson-completed":
      return "Aula concluída";
    case "no-practice":
      return `Nenhum dos ${countOf(a, "exercício", "exercícios")} foi respondido`;
  }
}

// What to do, in one sentence.
export function describeRecommendation(recommendation: Recommendation): string {
  const { kind, count, evidence } = recommendation;

  if (kind === "concept") {
    return "Reveja a aula e o guia de estudo antes de tentar os exercícios de novo: tentar mais não está resolvendo.";
  }

  if (kind === "review") {
    return "Faça a sessão de revisão deste conceito.";
  }

  return evidence.some(({ code }) => code === "no-practice")
    ? `Responda ${count === 1 ? "o exercício" : `os ${count} exercícios`} de prática.`
    : `Refaça ${count === 1 ? "o exercício que errou" : `os ${count} exercícios que errou`}.`;
}

// "12 exercícios respondidos · acerto 58% · 70% nas revisões".
export function describeAreaPractice(area: AreaDiagnosis): string {
  const parts = [
    countOf(area.answered, "exercício respondido", "exercícios respondidos"),
    `acerto ${area.practiceAccuracy ?? 0}%`,
  ];

  if (area.reviewAccuracy !== null) {
    parts.push(`${area.reviewAccuracy}% nas revisões`);
  }

  return parts.join(" · ");
}
