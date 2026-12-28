import { useState } from "react";
import type { FormEvent } from "react";
import { useShuffledOptions } from "../../hooks/useShuffledOptions";
import { getCodeReadingPlaceholder } from "../../services/exerciseService";
import { submitAnswer } from "../../services/practiceService";
import type { Exercise, ExerciseGrade } from "../../types/Exercise";
import AccessibleCodeBlock from "../code/AccessibleCodeBlock";
import CodeCompletionField from "../practice/CodeCompletionField";
import Button from "../ui/Button";

interface ReviewQuestionProps {
  exercise: Exercise;
  // Called once, with the result, when the answer is submitted.
  onAnswered: (correct: boolean) => void;
}

function getInitialAnswer(exercise: Exercise): string {
  return exercise.type === "code-challenge" ? exercise.starterCode : "";
}

// One question of a review session. It reuses the exercises and their grading
// (submitAnswer), so the answer also counts in the practice results, but it
// always starts blank: the practice card shows the previous answer instead.
// Mount with key={exercise.id}.
export default function ReviewQuestion({
  exercise,
  onAnswered,
}: ReviewQuestionProps) {
  const [answer, setAnswer] = useState(() => getInitialAnswer(exercise));
  const [grade, setGrade] = useState<ExerciseGrade | null>(null);
  const answered = grade !== null;
  // A different order each time the question appears; the answer stays the original index.
  const placed = useShuffledOptions(exercise.type === "multiple-choice" ? exercise.options : [], exercise.id);

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();

    if (answered || answer.trim() === "") {
      return;
    }

    const result = submitAnswer(exercise, answer);

    setGrade(result);
    onAnswered(result.correct);
  };

  const state = grade ? (grade.correct ? "correct" : "wrong") : "open";

  return (
    <article className={`exercise exercise--${state}`}>
      <form onSubmit={handleSubmit}>
        <p
          id={`exercise-${exercise.id}-prompt`}
          className="exercise__prompt"
        >
          {exercise.prompt}
        </p>

        {(exercise.type === "code-reading" || (exercise.type === "multiple-choice" && exercise.code)) && (
          <AccessibleCodeBlock codeText={exercise.code ?? ""} label={`Código da questão ${exercise.id}`}>
            <pre className="exercise__code" tabIndex={0} aria-label={`Código da questão ${exercise.id}`}>
              <code>{exercise.code}</code>
            </pre>
          </AccessibleCodeBlock>
        )}

        {exercise.type === "multiple-choice" && (
          <fieldset
            className="exercise__options"
            aria-labelledby={`exercise-${exercise.id}-prompt`}
            disabled={answered}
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
            disabled={answered}
            onChange={(event) => setAnswer(event.target.value)}
          />
        )}

        {exercise.type === "code-completion" && (
          <CodeCompletionField
            code={exercise.code}
            value={answer}
            disabled={answered}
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
            disabled={answered}
            onChange={(event) => setAnswer(event.target.value)}
          />
        )}

        {!answered && (
          <div className="exercise__actions">
            <Button
              type="submit"
              variant="primary"
              disabled={answer.trim() === ""}
            >
              Verificar resposta
            </Button>
          </div>
        )}
      </form>

      {grade && (
        <div
          className={`exercise__feedback exercise__feedback--${state}`}
          role="status"
        >
          <strong>{grade.correct ? "Correto" : "Ainda não"}</strong>

          {grade.unmet.length > 0 && (
            <ul>
              {grade.unmet.map((message) => (
                <li key={message}>{message}</li>
              ))}
            </ul>
          )}

          {exercise.explanation && <p>{exercise.explanation}</p>}
        </div>
      )}

      {grade && exercise.type === "code-challenge" && (
        <details className="exercise__solution">
          <summary>Mostrar uma solução</summary>
          <AccessibleCodeBlock codeText={exercise.solution} label={`Solução da questão ${exercise.id}`}>
            <pre className="exercise__code" tabIndex={0} aria-label={`Solução da questão ${exercise.id}`}>
              <code>{exercise.solution}</code>
            </pre>
          </AccessibleCodeBlock>
        </details>
      )}
    </article>
  );
}
