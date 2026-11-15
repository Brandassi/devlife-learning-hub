import { countOf } from "../../i18n/ptBR";
import type { CoachFact } from "../../types/Coach";

// The wording of the learning coach.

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
