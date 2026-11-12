import { countOf } from "../../i18n/ptBR";
import type {
  ConceptWeakness,
  DifficultyItem,
  MistakeKind,
  WeakSignal,
} from "../../types/Mistakes";

// The wording of Mistake Intelligence. The analysis (services/mistakeEngine.ts)
// only produces codes and numbers.

export const mistakeKindLabels: Record<MistakeKind, string> = {
  distractor: "Alternativa errada em múltipla escolha",
  "wrong-output": "Saída prevista errada na leitura de código",
  "wrong-completion": "Lacuna de código preenchida com outro termo",
  "unmet-requirements": "Código sem os requisitos pedidos",
  partial: "Resposta incompleta ou com excesso",
  formatting: "Ideia certa, forma errada (maiúsculas, espaços, pontuação)",
  blank: "Resposta em branco",
};

// What to do about the kind of mistake that happens most in a concept.
export const mistakeKindTips: Record<MistakeKind, string> = {
  distractor:
    "Reveja a explicação do conceito e compare por que a alternativa certa vale e as outras não.",
  "wrong-output":
    "Execute o código na cabeça, linha a linha, anotando o valor de cada variável antes de responder.",
  "wrong-completion":
    "Releia o que o código ao redor da lacuna espera e confira o nome exato do termo na documentação.",
  "unmet-requirements":
    "Releia os requisitos do desafio e marque cada um antes de enviar.",
  partial:
    "Responda exatamente o que foi pedido, sem cortar nem acrescentar partes.",
  formatting:
    "Você acerta a ideia: confira maiúsculas, espaços e pontuação antes de enviar.",
  blank: "Tente responder mesmo sem certeza: errar também mostra o que revisar.",
};

export const weakSignalLabels: Record<WeakSignal, string> = {
  "many-attempts-low-accuracy": "Muitas tentativas, pouco acerto",
  "repeated-failure": "Falha repetida",
  "low-mastery": "Domínio baixo",
  "low-accuracy": "Acerto baixo",
  "failed-review": "Última revisão reprovada",
};

function accuracyText(accuracy: number | null): string {
  return accuracy === null ? "sem exercícios respondidos" : `${accuracy}% de acerto`;
}

// The facts behind a diagnosis, each one a number the learner can check.
export function describeEvidence(item: ConceptWeakness): string[] {
  const { evidence } = item;
  const facts = [
    `${countOf(evidence.attempts, "tentativa", "tentativas")} em ${evidence.answered} de ${countOf(evidence.totalExercises, "exercício", "exercícios")}`,
    accuracyText(evidence.accuracy),
  ];

  if (evidence.wrong > 0) {
    facts.push(
      `${countOf(evidence.wrong, "exercício ainda errado", "exercícios ainda errados")}` +
        (evidence.persistent > 0
          ? `, ${evidence.persistent} depois de mais de uma tentativa`
          : ""),
    );
  }

  if (evidence.reviewFailed > 0) {
    facts.push(
      `${countOf(evidence.reviewFailed, "revisão reprovada", "revisões reprovadas")} de ${evidence.reviewCount}`,
    );
  }

  facts.push(`domínio em ${evidence.mastery}%`);

  return facts;
}

export function describeDifficulty(item: DifficultyItem): string {
  const times = item.count > 1 ? ` (${item.count} exercícios)` : "";

  return item.source === "topic" ? `${item.text}${times}` : `Exercício: ${item.text}${times}`;
}

// Why no difficulty can be listed.
export const noDifficultyText =
  "Nenhum exercício errado: a dificuldade aparece nas revisões, que guardam só se foram aprovadas ou reprovadas, não quais questões foram erradas.";
