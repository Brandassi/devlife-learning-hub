import { useCallback } from "react";
import { masteryStatusLabels } from "../../i18n/ptBR";
import { useReviewValue } from "../../hooks/useReview";
import { getConceptMastery } from "../../services/masteryService";
import type { ConceptMastery as ConceptMasteryData } from "../../types/Mastery";
import Card from "../ui/Card";
import ProgressBar from "../ui/ProgressBar";

interface ConceptMasteryProps {
  conceptId: string;
  detailed?: boolean;
}

function MasteryContents({
  mastery,
  detailed,
}: {
  mastery: ConceptMasteryData;
  detailed: boolean;
}) {
  return (
    <div className={`mastery-display${detailed ? " mastery-display--detailed" : ""}`}>
      <div className="mastery-display__heading">
        <span className="eyebrow">Domínio</span>
        <strong>{mastery.percentage}%</strong>
      </div>

      <ProgressBar
        value={mastery.percentage}
        label={`Domínio do conceito: ${mastery.percentage}%`}
      />

      <p className="stat__hint mastery-display__status">
        {masteryStatusLabels[mastery.status]}
      </p>

      {detailed && (
        <dl className="mastery-display__breakdown">
          <div>
            <dt>Vídeo</dt>
            <dd>{mastery.videoCompleted ? "Concluído" : "Não concluído"}</dd>
          </div>
          {mastery.practiceTotal > 0 && (
            <div>
              <dt>Exercícios corretos</dt>
              <dd>
                {mastery.practiceCorrect}/{mastery.practiceTotal}
              </dd>
            </div>
          )}
          {mastery.xpAvailable > 0 && (
            <div>
              <dt>XP ganho</dt>
              <dd>
                {mastery.xpEarned}/{mastery.xpAvailable}
              </dd>
            </div>
          )}
          {mastery.reviewTotal > 0 && (
            <div>
              <dt>Revisões aprovadas</dt>
              <dd>
                {mastery.reviewPassed}/{mastery.reviewTotal}
              </dd>
            </div>
          )}
        </dl>
      )}
    </div>
  );
}

export default function ConceptMastery({
  conceptId,
  detailed = false,
}: ConceptMasteryProps) {
  const readMastery = useCallback(
    () => getConceptMastery(conceptId),
    [conceptId],
  );
  const mastery = useReviewValue(readMastery);
  const contents = <MasteryContents mastery={mastery} detailed={detailed} />;

  if (!detailed) {
    return contents;
  }

  return (
    <Card>
      <h2 className="card-title">Domínio do conceito</h2>
      {contents}
    </Card>
  );
}
