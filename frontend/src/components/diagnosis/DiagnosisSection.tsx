import { countOf } from "../../i18n/ptBR";
import type { AreaDiagnosis, LearningDiagnosis } from "../../types/Diagnosis";
import { DIAGNOSIS_CONFIG } from "../../services/diagnosisEngine";
import Card from "../ui/Card";
import { AreaListCard, ConceptMissedCard, RiskConceptsCard } from "./DiagnosisCards";
import RecommendationList from "./RecommendationList";
import { describeAreaPractice } from "./diagnosisText";

const { strongScore, weakScore, minAreaAnswered, minAreaReviews } = DIAGNOSIS_CONFIG;

// How the strong and the weak areas read: their score, and the practice behind it.
function scoreProps(areas: AreaDiagnosis[], footnote?: string) {
  return {
    areas,
    value: (area: AreaDiagnosis) => `${area.score}%`,
    bar: (area: AreaDiagnosis) => area.score ?? 0,
    detail: describeAreaPractice,
    footnote,
  };
}

function unjudgedNote(count: number): string | undefined {
  return count > 0
    ? `${countOf(count, "área ainda não tem", "áreas ainda não têm")} dados suficientes: são necessários ${minAreaAnswered} exercícios respondidos ou ${minAreaReviews} revisões.`
    : undefined;
}

// Where the learner is strong, where to reinforce, what keeps being missed and
// what to do about it, from the exercises attempted and the reviews done.
export default function DiagnosisSection({
  diagnosis,
}: {
  diagnosis: LearningDiagnosis;
}) {
  const note = unjudgedNote(diagnosis.unjudgedAreas);

  return (
    <div className="diagnosis">
      {!diagnosis.hasEvidence && (
        <Card>
          <p className="study-section__empty diagnosis-empty">
            Ainda não há exercícios respondidos nem revisões feitas. Responda alguns
            exercícios para ver onde você vai bem e onde reforçar.
          </p>
        </Card>
      )}

      <div className="analytics-grid">
        <AreaListCard
          title="Você vai bem em"
          hint={`Áreas com acerto de ${strongScore}% ou mais`}
          empty="Nenhuma área com acerto alto e dados suficientes ainda."
          tone="positive"
          {...scoreProps(diagnosis.strongAreas, note)}
        />

        <AreaListCard
          title="Vale reforçar"
          hint={`Áreas com acerto abaixo de ${weakScore}%`}
          empty="Nenhuma área com acerto baixo. Bom sinal."
          tone="attention"
          {...scoreProps(diagnosis.weakAreas)}
        />
      </div>

      <div className="analytics-grid">
        <ConceptMissedCard concepts={diagnosis.missedConcepts} />
        <RiskConceptsCard concepts={diagnosis.riskConcepts} />
      </div>

      <div className="analytics-grid">
        <AreaListCard
          title="Áreas com mais falhas"
          hint="Exercícios errados e revisões reprovadas, somados"
          empty="Nenhuma falha registrada."
          tone="attention"
          areas={diagnosis.failedAreas}
          value={(area) => countOf(area.failures, "falha", "falhas")}
          bar={(area) => area.failureRate ?? 0}
          detail={(area) =>
            `${countOf(area.wrong, "exercício errado", "exercícios errados")} · ${countOf(area.failedReviews, "revisão reprovada", "revisões reprovadas")}`
          }
        />

        <AreaListCard
          title="Áreas com risco de revisão"
          hint="Conceitos concluídos que o motor de revisão pede para rever"
          empty="Nenhum conceito concluído precisa de revisão."
          tone="attention"
          areas={diagnosis.reviewRiskAreas}
          value={(area) => `${area.needingReview} de ${area.learnedConcepts}`}
          bar={(area) =>
            area.learnedConcepts === 0
              ? 0
              : Math.round((area.needingReview / area.learnedConcepts) * 100)
          }
          detail={(area) =>
            `${countOf(area.urgentReviews, "urgente", "urgentes")} · pontuação média de revisão ${area.averageReviewScore ?? 0}`
          }
        />
      </div>

      <RecommendationList recommendations={diagnosis.recommendations} />

      <details className="diagnosis-method">
        <summary>Como o diagnóstico é calculado</summary>

        <ul>
          <li>
            O acerto de um exercício é o da <strong>última tentativa</strong>; o histórico
            guarda também quantas tentativas houve, não a ordem delas.
          </li>
          <li>
            A nota de uma área mistura o acerto nos exercícios e nas revisões; as revisões
            pesam até 40%, e só pesam tudo a partir de {minAreaReviews} revisões (uma só
            diz pouco). Forte: {strongScore}% ou mais. Reforçar: abaixo de {weakScore}%, o
            mesmo piso do motor de revisão. Entre os dois, a área está regular e não é listada.
          </li>
          <li>
            Uma área só é julgada com {minAreaAnswered} exercícios respondidos ou{" "}
            {minAreaReviews} revisões feitas.
          </li>
          <li>
            Risco: {DIAGNOSIS_CONFIG.riskMinAttempts} tentativas ou mais em um conceito, mais de
            uma tentativa e meia por exercício e acerto abaixo de{" "}
            {DIAGNOSIS_CONFIG.riskMaxAccuracy}%.
          </li>
          <li>
            Cada conceito recebe uma sugestão, a primeira regra que valer: estudar de novo
            (risco), revisar (revisão reprovada ou urgente de quem já praticou), refazer os
            exercícios errados ou praticar uma aula concluída sem exercícios.
          </li>
        </ul>
      </details>
    </div>
  );
}
