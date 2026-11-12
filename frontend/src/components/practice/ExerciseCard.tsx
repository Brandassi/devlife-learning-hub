import { useState } from "react";
import type { FormEvent } from "react";
import { exerciseTypeLabels } from "../../i18n/ptBR";
import { useExerciseResult } from "../../hooks/usePractice";
import { gradeExercise } from "../../services/exerciseService";
import { submitAnswer } from "../../services/practiceService";
import type { Exercise } from "../../types/Exercise";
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
        <span className="chip">{exercise.points} pts</span>
      </header>

      <form onSubmit={handleSubmit}>
        <p
          id={`exercise-${exercise.id}-prompt`}
          className="exercise__prompt"
        >
          {exercise.prompt}
        </p>

        {exercise.type === "code-reading" && (
          <pre className="exercise__code">
            <code>{exercise.code}</code>
          </pre>
        )}

        {exercise.type === "multiple-choice" && (
          <fieldset
            className="exercise__options"
            aria-labelledby={`exercise-${exercise.id}-prompt`}
            disabled={reviewing}
          >
            {exercise.options.map((option, optionIndex) => (
              <label
                key={option}
                className={`exercise__option${answer === String(optionIndex) ? " exercise__option--selected" : ""}`}
              >
                <input
                  type="radio"
                  name={exercise.id}
                  value={optionIndex}
                  checked={answer === String(optionIndex)}
                  onChange={() => setAnswer(String(optionIndex))}
                />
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
            placeholder="O que ele imprime?"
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

      {grade && (
        <div
          className={`exercise__feedback exercise__feedback--${state}`}
          role="status"
        >
          {grade.correct ? (
            <>
              <strong>Correto · +{result?.score} pts</strong>
              {exercise.explanation && <p>{exercise.explanation}</p>}
            </>
          ) : (
            <>
              <strong>Ainda não.</strong>
              {grade.unmet.length > 0 && (
                <ul>
                  {grade.unmet.map((message) => (
                    <li key={message}>{message}</li>
                  ))}
                </ul>
              )}
            </>
          )}
        </div>
      )}

      {reviewing && exercise.type === "code-challenge" && (
        <details className="exercise__solution">
          <summary>Mostrar uma solução</summary>
          <pre className="exercise__code">
            <code>{exercise.solution}</code>
          </pre>
        </details>
      )}
    </article>
  );
}
