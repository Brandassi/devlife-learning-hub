import { Lightbulb } from "lucide-react";
import { useState } from "react";
import type { FormEvent } from "react";
import { exerciseTypeLabels } from "../../i18n/ptBR";
import { useShuffledOptions } from "../../hooks/useShuffledOptions";
import { useExerciseResult } from "../../hooks/usePractice";
import { getCodeReadingPlaceholder, gradeExercise } from "../../services/exerciseService";
import { submitAnswer } from "../../services/practiceService";
import type { Exercise } from "../../types/Exercise";
import AccessibleCodeBlock from "../code/AccessibleCodeBlock";
import Button from "../ui/Button";
import CodeCompletionField from "./CodeCompletionField";

interface ExerciseCardProps {
  exercise: Exercise;
  index: number;
}

function getInitialAnswer(exercise: Exercise): string {
  return exercise.type === "code-challenge" ? exercise.starterCode : "";
}

// Mount with key={exercise.id}: each exercise keeps its own draft answer.
export default function ExerciseCard({ exercise, index }: ExerciseCardProps) {
  const result = useExerciseResult(exercise.id);
  const [answer, setAnswer] = useState(
    () => result?.lastAnswer ?? getInitialAnswer(exercise),
  );
  // An exercise already answered opens showing its last result.
  const [reviewing, setReviewing] = useState(result !== null);
  // The options come in a different order each time the exercise is opened or retried; the answer stays the original index.
  const [round, setRound] = useState(0);
  const [hintOpen, setHintOpen] = useState(false);
  const placed = useShuffledOptions(exercise.type === "multiple-choice" ? exercise.options : [], `${exercise.id}:${round}`);
  const grade =
    reviewing && result ? gradeExercise(exercise, result.lastAnswer) : null;

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();

    if (reviewing || answer.trim() === "") {
      return;
    }

    submitAnswer(exercise, answer);
    setReviewing(true);
  };

  const handleRetry = () => {
    // Code is kept so it can be fixed; choices and typed outputs start over.
    if (exercise.type !== "code-challenge") {
      setAnswer("");
    }

    setReviewing(false);
    setRound((value) => value + 1);
  };

  const state = grade ? (grade.correct ? "correct" : "wrong") : "open";

  return (
    <article
      className={`exercise exercise--${state}`}
      aria-label={`Exercício ${index + 1}: ${exerciseTypeLabels[exercise.type]}`}
    >
      <header className="exercise__header">
        <span className="eyebrow">
          {index + 1}. {exerciseTypeLabels[exercise.type]}
        </span>
      </header>

      <form onSubmit={handleSubmit}>
        <p
          id={`exercise-${exercise.id}-prompt`}
          className="exercise__prompt"
        >
          {exercise.prompt}
        </p>

        {(exercise.type === "code-reading" || (exercise.type === "multiple-choice" && exercise.code)) && (
          <AccessibleCodeBlock codeText={exercise.code ?? ""} label={`Código do exercício ${index + 1}`}>
            <pre className="exercise__code" tabIndex={0} aria-label={`Código do exercício ${index + 1}`}>
              <code>{exercise.code}</code>
            </pre>
          </AccessibleCodeBlock>
        )}

        {exercise.hint && !reviewing && exercise.type !== "code-challenge" && (
          <div className="exercise__hint">
            <button
              type="button"
              className="exercise__hint-toggle"
              aria-expanded={hintOpen}
              onClick={() => setHintOpen((open) => !open)}
            >
              <Lightbulb size={14} aria-hidden="true" />
              {hintOpen ? "Esconder a dica" : "Preciso de uma dica"}
            </button>
            {hintOpen && <p className="exercise__hint-text">{exercise.hint}</p>}
          </div>
        )}

        {exercise.type === "multiple-choice" && (
          <fieldset
            className="exercise__options"
            aria-labelledby={`exercise-${exercise.id}-prompt`}
            disabled={reviewing}
          >
            {placed.map(({ value: option, index: optionIndex }, position) => (
              <label
                key={optionIndex}
                className={`exercise__option${answer === String(optionIndex) ? " exercise__option--selected" : ""}`}
              >
                <input
                  type="radio"
                  name={exercise.id}
                  value={optionIndex}
                  checked={answer === String(optionIndex)}
                  onChange={() => setAnswer(String(optionIndex))}
                />
                <span className="exercise__option-letter" aria-hidden="true">
                  {String.fromCharCode(65 + position)}
                </span>
                <span>{option}</span>
              </label>
            ))}
          </fieldset>
        )}

        {exercise.type === "code-reading" && (
          <input
            type="text"
            className="exercise__input"
            aria-label="Sua resposta"
            placeholder={getCodeReadingPlaceholder(exercise)}
            autoComplete="off"
            spellCheck={false}
            value={answer}
            disabled={reviewing}
            onChange={(event) => setAnswer(event.target.value)}
          />
        )}

        {exercise.type === "code-completion" && (
          <CodeCompletionField
            code={exercise.code}
            value={answer}
            disabled={reviewing}
            onChange={setAnswer}
          />
        )}

        {exercise.type === "code-challenge" && (
          <textarea
            className="exercise__editor"
            aria-label="Seu código"
            rows={Math.max(6, exercise.starterCode.split("\n").length + 2)}
            spellCheck={false}
            value={answer}
            disabled={reviewing}
            onChange={(event) => setAnswer(event.target.value)}
          />
        )}

        <div className="exercise__actions">
          {reviewing ? (
            <Button variant="neutral" onClick={handleRetry}>
              Tentar novamente
            </Button>
          ) : (
            <Button
              type="submit"
              variant="primary"
              disabled={answer.trim() === ""}
            >
              Verificar resposta
            </Button>
          )}

          {result && reviewing && (
            <span className="exercise__attempts">
              Tentativa {result.attempts}
            </span>
          )}
        </div>
      </form>

      <div className={`exercise__feedback-frame${grade ? " exercise__feedback-frame--open" : ""}`}>
        <div
          className={`exercise__feedback exercise__feedback--${state}`}
          role="status"
          aria-live="polite"
          aria-atomic="true"
          hidden={!grade}
        >
          {grade && (grade.correct ? (
            <>
              <strong>Correto</strong>
              {exercise.explanation && <p>{exercise.explanation}</p>}
              {exercise.type === "multiple-choice" && exercise.optionExplanations && (
                <details className="exercise__why">
                  <summary>Por que cada alternativa está certa ou errada</summary>
                  <ul>
                    {exercise.options.map((option, optionIndex) => (
                      <li key={option}>
                        <strong>{optionIndex === exercise.correctIndex ? "Certa" : "Errada"}:</strong> {option}
                        <br />
                        <span>{exercise.optionExplanations?.[optionIndex]}</span>
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </>
          ) : (
            <>
              <strong>Ainda não.</strong>
              {exercise.type === "multiple-choice" && result && exercise.optionExplanations?.[Number(result.lastAnswer)] && (
                <p>{exercise.optionExplanations[Number(result.lastAnswer)]}</p>
              )}
              {exercise.type === "multiple-choice" && exercise.hint && <p>Dica: {exercise.hint}</p>}
              {grade.unmet.length > 0 && (
                <ul>
                  {grade.unmet.map((message) => (
                    <li key={message}>{message}</li>
                  ))}
                </ul>
              )}
            </>
          ))}
        </div>
      </div>

      {reviewing && exercise.type === "code-challenge" && (
        <details className="exercise__solution">
          <summary>Mostrar uma solução</summary>
          <AccessibleCodeBlock codeText={exercise.solution} label={`Solução do exercício ${index + 1}`}>
            <pre className="exercise__code" tabIndex={0} aria-label={`Solução do exercício ${index + 1}`}>
              <code>{exercise.solution}</code>
            </pre>
          </AccessibleCodeBlock>
        </details>
      )}
    </article>
  );
}
