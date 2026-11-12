import { Link } from "react-router-dom";
import { countOf } from "../../i18n/ptBR";
import { paths } from "../../routes";
import { MISTAKE_CONFIG } from "../../services/mistakeEngine";
import type {
  ConceptWeakness,
  DetectedConcept,
  MistakeIntelligence,
} from "../../types/Mistakes";
import Button from "../ui/Button";
import Card from "../ui/Card";
import ProgressBar from "../ui/ProgressBar";
import {
  describeDifficulty,
  describeEvidence,
  mistakeKindLabels,
  mistakeKindTips,
  noDifficultyText,
  weakSignalLabels,
} from "./mistakeText";

function CardFrame({
  title,
  hint,
  children,
}: {
  title: string;
  hint: string;
  children: React.ReactNode;
}) {
  return (
    <Card>
      <div className="diagnosis-card" data-tone="attention">
        <h3 className="card-title">{title}</h3>
        <p className="stat__hint analytics-note">{hint}</p>
        {children}
      </div>
    </Card>
  );
}

function Empty({ children }: { children: string }) {
  return <p className="study-section__empty diagnosis-empty">{children}</p>;
}

function CommonMistakesCard({ intelligence }: { intelligence: MistakeIntelligence }) {
  const { commonMistakes } = intelligence;

  return (
    <CardFrame
      title="Erros mais comuns"
      hint="Como as respostas erradas estavam erradas, somando todos os conceitos"
    >
      {commonMistakes.length === 0 ? (
        <Empty>Nenhum exercício errado até agora.</Empty>
      ) : (
        <ul className="diagnosis-list">
          {commonMistakes.map((pattern) => (
            <li key={pattern.kind}>
              <div className="diagnosis-row__head">
                <span className="mistake-kind">{mistakeKindLabels[pattern.kind]}</span>
                <strong>{pattern.percent}%</strong>
              </div>

              <ProgressBar value={pattern.percent} label={mistakeKindLabels[pattern.kind]} />
              <p className="stat__hint diagnosis-row__detail">
                {countOf(pattern.count, "exercício", "exercícios")} · mais em{" "}
                {pattern.concepts.map((concept, index) => (
                  <span key={concept.conceptId}>
                    {index > 0 && ", "}
                    <Link to={paths.concept(concept.conceptId)}>{concept.title}</Link>
                  </span>
                ))}
              </p>
            </li>
          ))}
        </ul>
      )}
    </CardFrame>
  );
}

function MissedTopicsCard({ intelligence }: { intelligence: MistakeIntelligence }) {
  const { missedTopics } = intelligence;

  return (
    <CardFrame
      title="Tópicos mais errados"
      hint="O assunto dos exercícios errados, ligado aos tópicos do conteúdo de cada conceito"
    >
      {missedTopics.length === 0 ? (
        <Empty>Nenhum tópico identificado nos exercícios errados.</Empty>
      ) : (
        <ol className="ranking diagnosis-ranking">
          {missedTopics.map((item) => (
            <li key={`${item.conceptId}:${item.topic}`}>
              <Link to={paths.concept(item.conceptId)}>
                {item.topic}
                <span className="stat__hint">{item.conceptTitle}</span>
              </Link>
              <strong>{countOf(item.count, "erro", "erros")}</strong>
            </li>
          ))}
        </ol>
      )}
    </CardFrame>
  );
}

function DetectionCard({
  title,
  hint,
  empty,
  concepts,
  detail,
}: {
  title: string;
  hint: string;
  empty: string;
  concepts: DetectedConcept[];
  detail: (concept: DetectedConcept) => string;
}) {
  return (
    <CardFrame title={title} hint={hint}>
      {concepts.length === 0 ? (
        <Empty>{empty}</Empty>
      ) : (
        <ol className="ranking diagnosis-ranking">
          {concepts.map((concept) => (
            <li key={concept.conceptId}>
              <Link to={paths.concept(concept.conceptId)}>
                {concept.title}
                <span className="stat__hint">{concept.areaTitle}</span>
              </Link>
              <strong className="mistake-detail">{detail(concept)}</strong>
            </li>
          ))}
        </ol>
      )}
    </CardFrame>
  );
}

function WeakConceptCard({ item }: { item: ConceptWeakness }) {
  const { recommendation } = item;
  const reviewPath =
    recommendation.reviewTarget === "review"
      ? paths.review(item.conceptId)
      : paths.concept(item.conceptId);

  return (
    <li className="mistake-concept">
      <header className="mistake-concept__head">
        <div>
          <Link to={paths.concept(item.conceptId)} className="mistake-concept__title">
            {item.title}
          </Link>
          <span className="concept-path__meta">{item.areaTitle}</span>
        </div>

        <ul className="mistake-signals" aria-label="Sinais detectados">
          {item.signals.map((signal) => (
            <li key={signal} className="diagnosis-level">
              {weakSignalLabels[signal]}
            </li>
          ))}
        </ul>
      </header>

      <div className="mistake-concept__grid">
        <section>
          <h4 className="eyebrow">Dificuldade</h4>

          {item.difficulties.length === 0 ? (
            <p className="stat__hint">{noDifficultyText}</p>
          ) : (
            <ul className="mistake-list">
              {item.difficulties.map((difficulty) => (
                <li key={`${difficulty.source}:${difficulty.text}`}>
                  {describeDifficulty(difficulty)}
                </li>
              ))}
            </ul>
          )}

          {item.dominantKind !== null && (
            <p className="stat__hint mistake-concept__kind">
              {mistakeKindLabels[item.dominantKind]}. {mistakeKindTips[item.dominantKind]}
            </p>
          )}
        </section>

        <section>
          <h4 className="eyebrow">Evidência</h4>

          <ul className="mistake-list">
            {describeEvidence(item).map((fact) => (
              <li key={fact}>{fact}</li>
            ))}
          </ul>
        </section>

        <section>
          <h4 className="eyebrow">Recomendação</h4>

          <ul className="mistake-actions">
            <li>
              <span className="stat__hint">
                {recommendation.reviewTarget === "review" ? "Revisar" : "Estudar a aula"}
                {recommendation.focusTopics.length > 0 &&
                  `: ${recommendation.focusTopics.join("; ")}`}
              </span>
              <Button to={reviewPath} size="sm" variant="warning">
                {recommendation.reviewTarget === "review"
                  ? `Revisar ${item.title}`
                  : `Estudar ${item.title}`}
              </Button>
            </li>

            {recommendation.practiceCount > 0 && (
              <li>
                <span className="stat__hint">
                  Praticar: {countOf(recommendation.practiceCount, "exercício errado", "exercícios errados")}
                </span>
                <Button to={paths.concept(item.conceptId)} size="sm" variant="neutral">
                  Exercícios de {item.title}
                </Button>
              </li>
            )}
          </ul>
        </section>
      </div>
    </li>
  );
}

const { lowMastery, lowAccuracy, manyAttempts, repeatedReviews, repeatedExercises } =
  MISTAKE_CONFIG;

// What the learner struggles with: the mistakes grouped by kind and topic, the
// concepts that stand out, and for each weak concept the difficulty, the
// evidence behind it and what to do.
export default function MistakeIntelligenceSection({
  intelligence,
}: {
  intelligence: MistakeIntelligence;
}) {
  if (!intelligence.hasEvidence) {
    return (
      <Card>
        <Empty>
          Ainda não há exercícios respondidos nem revisões feitas. Responda alguns exercícios
          para descobrir onde estão suas dificuldades.
        </Empty>
      </Card>
    );
  }

  return (
    <div className="diagnosis mistakes">
      <div className="analytics-grid">
        <CommonMistakesCard intelligence={intelligence} />
        <MissedTopicsCard intelligence={intelligence} />
      </div>

      <div className="analytics-grid">
        <DetectionCard
          title="Muitas tentativas, pouco acerto"
          hint={`${manyAttempts} tentativas ou mais e acerto abaixo de ${lowAccuracy}%`}
          empty="Nenhum conceito com muitas tentativas e acerto baixo."
          concepts={intelligence.manyAttemptsLowAccuracy}
          detail={(concept) =>
            `${concept.attempts} tent. · ${concept.accuracy ?? 0}%`
          }
        />

        <DetectionCard
          title="Conceitos que falham repetidamente"
          hint={`${repeatedReviews} revisões reprovadas, ou ${repeatedExercises} exercícios ainda errados após novas tentativas`}
          empty="Nenhum conceito com falhas repetidas."
          concepts={intelligence.repeatedlyFailed}
          detail={(concept) =>
            concept.reviewFailed >= repeatedReviews
              ? countOf(concept.reviewFailed, "revisão reprovada", "revisões reprovadas")
              : countOf(concept.persistent, "exercício insistente", "exercícios insistentes")
          }
        />

        <DetectionCard
          title="Domínio baixo"
          hint={`Domínio abaixo de ${lowMastery}% em conceitos com erro registrado`}
          empty="Nenhum conceito com domínio baixo e erros."
          concepts={intelligence.lowMastery}
          detail={(concept) => `${concept.mastery}%`}
        />
      </div>

      <Card>
        <h3 className="card-title">Conceitos fracos</h3>
        <p className="stat__hint analytics-note">
          Cada conceito mostra a dificuldade, a evidência e o que fazer; os piores primeiro
        </p>

        {intelligence.weakConcepts.length === 0 ? (
          <Empty>Nenhum conceito fraco identificado. Bom sinal.</Empty>
        ) : (
          <ol className="mistake-concepts">
            {intelligence.weakConcepts.map((item) => (
              <WeakConceptCard key={item.conceptId} item={item} />
            ))}
          </ol>
        )}
      </Card>

      <details className="diagnosis-method">
        <summary>Como os erros são detectados</summary>

        <ul>
          <li>
            Um erro é um exercício cuja <strong>última tentativa</strong> está errada; o histórico
            guarda a resposta dada e quantas tentativas houve, não a ordem delas.
          </li>
          <li>
            O tipo do erro vem da resposta: alternativa errada, saída ou lacuna diferentes da
            esperada, resposta com a ideia certa e forma errada (maiúsculas, espaços,
            pontuação), incompleta ou em branco.
          </li>
          <li>
            A dificuldade é o tópico do conteúdo do conceito mais presente no exercício errado;
            sem tópico próximo, aparece o enunciado do exercício.
          </li>
          <li>
            Conceito fraco: tem erro registrado e ao menos um sinal: {manyAttempts} tentativas
            ou mais com mais de uma e meia por exercício e acerto abaixo de {lowAccuracy}%;
            falha repetida; domínio abaixo de {lowMastery}%; acerto abaixo de {lowAccuracy}% em
            {" "}{MISTAKE_CONFIG.minAnswered} exercícios ou mais; ou a última revisão reprovada.
          </li>
          <li>
            As revisões guardam só se foram aprovadas ou reprovadas, então contam contra o
            conceito sem apontar a questão errada.
          </li>
        </ul>
      </details>
    </div>
  );
}
