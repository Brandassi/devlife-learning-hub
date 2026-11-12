import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { plural } from "../../i18n/ptBR";
import { paths } from "../../routes";
import { completeReview, getConceptReview } from "../../services/reviewService";
import type { ReviewSessionItem, ReviewSessionResult } from "../../types/Review";
import { conceptStatusMeta } from "../../utils/status";
import ProgressBar from "../ui/ProgressBar";
import Button from "../ui/Button";
import StatusDot from "../ui/StatusDot";
import ReviewQuestion from "./ReviewQuestion";

interface ReviewSessionProps {
  plan: ReviewSessionItem[];
  onRestart: () => void;
  // Run inside another flow (the guided study session): the summary leaves out
  // the buttons that navigate away, and that flow decides what comes next.
  embedded?: boolean;
}

interface Tally {
  correct: number;
  answered: number;
}

function ResultRow({ result, title }: { result: ReviewSessionResult; title: string }) {
  const status = getConceptReview(result.conceptId).status;
  const { label, color } = conceptStatusMeta[status];
  const delta = Math.round(result.scoreAfter - result.scoreBefore);

  return (
    <li className="review-summary__item">
      <Link to={paths.concept(result.conceptId)} className="review-summary__title">
        {title}
      </Link>

      <span
        className="chip"
        style={{ color: result.outcome === "passed" ? "#8BE5A4" : "#FFC15C" }}
      >
        {result.outcome === "passed" ? "Aprovado" : "Precisa de mais revisão"}
      </span>

      <span className="review-queue__metric">
        <strong>
          {result.correct}/{result.total}
        </strong>
        <span className="stat__hint">corretas</span>
      </span>

      <span className="review-queue__metric">
        <strong>
          {Math.round(result.scoreBefore)} → {Math.round(result.scoreAfter)}
          <span className="review-summary__delta">
            {delta > 0 ? ` +${delta}` : delta < 0 ? ` ${delta}` : ""}
          </span>
        </strong>
        <span className="stat__hint">pontuação de revisão</span>
      </span>

      <span className="review-queue__metric">
        <strong className="review-summary__status">
          <StatusDot status={status} />
          <span style={{ color }}>{label}</span>
        </strong>
        <span className="stat__hint">situação</span>
      </span>
    </li>
  );
}

// Runs a planned review: one question at a time, across the planned concepts.
// A concept review is recorded as soon as its last question is answered.
export default function ReviewSession({ plan, onRestart, embedded = false }: ReviewSessionProps) {
  const steps = plan.flatMap((item) =>
    item.questions.map((question) => ({ item, question })),
  );
  const [step, setStep] = useState(0);
  const [answered, setAnswered] = useState(false);
  const [results, setResults] = useState<ReviewSessionResult[]>([]);
  const tallies = useRef(new Map<string, Tally>());

  const current = steps[step];

  const handleAnswered = (correct: boolean) => {
    const { item } = current;
    const tally = tallies.current.get(item.conceptId) ?? {
      correct: 0,
      answered: 0,
    };

    tally.answered += 1;
    tally.correct += correct ? 1 : 0;
    tallies.current.set(item.conceptId, tally);
    setAnswered(true);

    if (tally.answered === item.questions.length) {
      const result = completeReview(item.conceptId, {
        correct: tally.correct,
        total: tally.answered,
        scoreBefore: item.scoreBefore,
      });

      setResults((previous) => [...previous, result]);
    }
  };

  if (!current) {
    const titleById = new Map(plan.map((item) => [item.conceptId, item.title]));
    const passed = results.filter((r) => r.outcome === "passed").length;

    return (
      <section aria-label="Resumo da revisão" className="review-summary">
        <h2 className="card-title">Revisão concluída</h2>

        <p className="stat__hint">
          {passed} de {results.length}{" "}
          {plural(results.length, "conceito aprovado", "conceitos aprovados")}.
        </p>

        <ul className="review-summary__list">
          {results.map((result) => (
            <ResultRow
              key={result.conceptId}
              result={result}
              title={titleById.get(result.conceptId) ?? result.conceptId}
            />
          ))}
        </ul>

        {!embedded && (
          <div className="review-session__actions">
            <Button to={paths.home} variant="primary">
              Voltar ao início
            </Button>

            <Button variant="neutral" onClick={onRestart}>
              Revisar o próximo da fila
            </Button>
          </div>
        )}
      </section>
    );
  }

  const isLastQuestion = step === steps.length - 1;

  return (
    <section aria-label="Sessão de revisão">
      <div className="review-session__header">
        <span className="eyebrow">
          Pergunta {step + 1} de {steps.length}
        </span>
        <span className="review-session__concept">{current.item.title}</span>
      </div>

      <ProgressBar
        value={(step / steps.length) * 100}
        label="Progresso da sessão de revisão"
      />

      <div className="review-session__question">
        <ReviewQuestion
          key={current.question.id}
          exercise={current.question}
          onAnswered={handleAnswered}
        />
      </div>

      {answered && (
        <div className="review-session__actions">
          <Button
            variant={isLastQuestion ? "success" : "primary"}
            onClick={() => {
              setAnswered(false);
              setStep(step + 1);
            }}
          >
            {isLastQuestion ? "Concluir revisão" : "Próxima pergunta"}
          </Button>
        </div>
      )}
    </section>
  );
}
