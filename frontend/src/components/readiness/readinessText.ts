import { countOf, plural } from "../../i18n/ptBR";
import type { ConceptReadiness, ReadinessLevel } from "../../types/Readiness";

// The wording of readiness. The level names are the ones of the model; what
// the learner reads is Portuguese.

export const levelLabels: Record<ReadinessLevel, string> = {
  READY: "Pronto",
  IN_PROGRESS: "Em preparação",
  BLOCKED: "Bloqueado",
};

// "A", "“A” e “B”", "“A”, “B” e “C”", "“A”, “B”, “C” e mais 2". Titles hold
// commas of their own ("GUI, Eventos e Listeners"), so a list quotes them.
export function listTitles(titles: readonly string[], limit = 3): string {
  if (titles.length <= 1) {
    return titles.join("");
  }

  const quoted = titles.map((title) => `“${title}”`);

  if (titles.length <= limit) {
    return `${quoted.slice(0, -1).join(", ")} e ${quoted[quoted.length - 1]}`;
  }

  return `${quoted.slice(0, limit).join(", ")} e mais ${titles.length - limit}`;
}

export function pendingTitles({ prerequisites }: ConceptReadiness): string[] {
  return prerequisites.filter((item) => !item.completed).map((item) => item.title);
}

// "2 de 3 pré-requisitos concluídos".
export function describeProgress({ total, completed }: ConceptReadiness): string {
  if (total === 0) {
    return "Sem pré-requisitos";
  }

  return `${completed} de ${total} ${plural(total, "pré-requisito concluído", "pré-requisitos concluídos")}`;
}

// Why the concept has its level, in a sentence or two.
export function describeReadiness(readiness: ConceptReadiness): string {
  const { level, total, completed, learned } = readiness;
  const intro = learned ? "Você já concluiu este conceito. " : "";
  const pending = pendingTitles(readiness);

  if (total === 0) {
    return learned
      ? `${intro}Ele não tem pré-requisitos.`
      : "Não tem pré-requisitos: é um ponto de partida e você pode estudá-lo agora.";
  }

  if (level === "READY") {
    const done =
      total === 1
        ? "O pré-requisito está concluído."
        : `Todos os ${total} pré-requisitos estão concluídos.`;

    return learned ? `${intro}${done}` : `${done} Você pode estudar este conceito agora.`;
  }

  if (level === "IN_PROGRESS") {
    return `${intro}Você concluiu ${completed} de ${countOf(total, "pré-requisito", "pré-requisitos")}. Falta concluir: ${listTitles(pending)}.`;
  }

  return total === 1
    ? `${intro}O pré-requisito ainda não foi concluído. Comece por ${pending[0]}.`
    : `${intro}Nenhum dos ${total} pré-requisitos foi concluído ainda. Comece por ${pending[0]}.`;
}
