import {
  AlertCircle,
  CheckCircle2,
  GitBranch,
  GitPullRequest,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { useMemo, useState, useSyncExternalStore } from "react";
import type { FormEvent } from "react";
import AccessibleCodeBlock from "../code/AccessibleCodeBlock";
import { useShuffledOptions } from "../../hooks/useShuffledOptions";
import {
  getCodeChallengeForConcept,
  getConceptChallengeResult,
  recordCodeChallengeAttempt,
  subscribeToChallengeResults,
} from "../../services/lessonChallengeService";
import type { CodeChallengeOption } from "../../services/lessonChallengeService";
import Button from "../ui/Button";
import Card from "../ui/Card";

interface LessonChallengeCardProps {
  conceptId: string;
  conceptTitle?: string;
  areaId?: string;
}

function extractJavaFileName(codeSnippet: string, fallbackId: string): string {
  const match = codeSnippet.match(/\b(?:class|interface|record|enum)\s+([A-Za-z0-9_]+)/);
  if (match?.[1]) {
    return `${match[1]}.java`;
  }
  const camel = fallbackId
    .split("-")
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
    .join("");
  return `${camel || "ReviewSnippet"}.java`;
}

export default function LessonChallengeCard({
  conceptId,
  conceptTitle,
  areaId,
}: LessonChallengeCardProps) {
  const challenge = useMemo(
    () => getCodeChallengeForConcept(conceptId, conceptTitle, areaId),
    [conceptId, conceptTitle, areaId],
  );
  const storedResult = useSyncExternalStore(
    subscribeToChallengeResults,
    () => getConceptChallengeResult(conceptId),
    () => null,
  );

  const [selectedOptionId, setSelectedOptionId] = useState<string>(
    () => storedResult?.selectedOptionId ?? "",
  );
  const [showHint, setShowHint] = useState(false);
  const [validatedOption, setValidatedOption] = useState<CodeChallengeOption | null>(
    () =>
      storedResult
        ? challenge.options.find((option) => option.id === storedResult.selectedOptionId) ?? null
        : null,
  );

  // The pareceres come in a different order each time the challenge is opened or reanalysed (the stored answer is the option id).
  const [round, setRound] = useState(0);
  const placed = useShuffledOptions(challenge.options, `${challenge.id}:${round}`);

  const cleanCode = useMemo(
    () => challenge.codeSnippet.replace(/\r\n/g, "\n").trim(),
    [challenge.codeSnippet],
  );
  const lines = useMemo(() => cleanCode.split("\n"), [cleanCode]);
  const codeFile = useMemo(
    () => `src/main/java/com/devlife/review/${extractJavaFileName(cleanCode, conceptId)}`,
    [cleanCode, conceptId],
  );

  function handleValidate(event: FormEvent) {
    event.preventDefault();
    if (!selectedOptionId) {
      return;
    }

    const outcome = recordCodeChallengeAttempt(challenge, selectedOptionId);
    if (!outcome) {
      return;
    }

    // Getting the challenge right never finishes the lesson: the lesson is finished only by its own "Concluir aula" button.
    setValidatedOption(outcome.option);
  }

  function handleRetry() {
    setValidatedOption(null);
    setSelectedOptionId("");
    setShowHint(false);
    setRound((value) => value + 1);
  }

  const isCorrect = validatedOption?.isCorrect === true;
  const isWrong = validatedOption !== null && !validatedOption.isCorrect;
  const hintId = `lesson-challenge-hint-${conceptId}`;

  return (
    <section aria-labelledby={`challenge-heading-${conceptId}`} className="lesson-challenge-section">
      <Card>
        <div className="lesson-challenge__header">
          <div className="lesson-challenge__title-group">
            <div className="lesson-challenge__badges-row">
              <span className="lesson-challenge__pr-badge">
                <GitPullRequest size={14} strokeWidth={2} aria-hidden="true" />
                [Pull Request Review]
              </span>
              <div className="lesson-challenge__branches" aria-label="Branches do Pull Request">
                <span className="lesson-challenge__branch-badge lesson-challenge__branch-badge--target">
                  <GitBranch size={12} strokeWidth={2} aria-hidden="true" />
                  main
                </span>
                <span className="lesson-challenge__branch-arrow" aria-hidden="true">
                  ←
                </span>
                <span className="lesson-challenge__branch-badge lesson-challenge__branch-badge--source">
                  <GitBranch size={12} strokeWidth={2} aria-hidden="true" />
                  feature/{conceptId}
                </span>
              </div>
            </div>

            <h2 id={`challenge-heading-${conceptId}`} className="card-title lesson-challenge__pr-title">
              {challenge.prTitle}
            </h2>
          </div>

          {isCorrect && (
            <span className="chip lesson-challenge__mastery-chip celebrate-pop">
              <ShieldCheck size={15} strokeWidth={2} aria-hidden="true" />
              [PR Aprovado com Sucesso]
            </span>
          )}

          {isWrong && (
            <span className="chip lesson-challenge__changes-chip celebrate-pop">
              <ShieldAlert size={15} strokeWidth={2} aria-hidden="true" />
              [Alterações Solicitadas]
            </span>
          )}
        </div>

        <form className="lesson-challenge__form" onSubmit={handleValidate}>
          <div className="lesson-challenge__code-window" aria-label={`Arquivo Java: ${codeFile}`}>
            <div className="lesson-challenge__code-topbar">
              <div className="lesson-challenge__window-dots" aria-hidden="true">
                <span className="dot dot--red" />
                <span className="dot dot--yellow" />
                <span className="dot dot--green" />
              </div>
              <span className="lesson-challenge__file-path">{codeFile}</span>
              <span className="lesson-challenge__lang-tag">Java 21</span>
            </div>

            <AccessibleCodeBlock codeText={cleanCode} label="Snippet de código Java para revisão">
              <div className="lesson-challenge__code-body" role="region" aria-label="Snippet de código Java para revisão" tabIndex={0}>
                <pre className="lesson-challenge__code-pre" tabIndex={0} aria-label="Código da prática da aula">
                  {lines.map((line, i) => (
                    <span key={`${conceptId}-ln-${i + 1}`} className="lesson-challenge__code-line">
                      <span className="lesson-challenge__line-num" aria-hidden="true">
                        {i + 1}
                      </span>
                      <code className="lesson-challenge__line-code">{line || " "}</code>
                    </span>
                  ))}
                </pre>
              </div>
            </AccessibleCodeBlock>
          </div>

          <div className="lesson-challenge__prompt">
            <p className="lesson-challenge__context">
              Contexto: este trecho faz parte de uma mudança proposta em um Pull Request. Compare o objetivo da mudança com o que o código realmente faz.
            </p>
            <p className="lesson-challenge__completion-note">
              Acertar este Code Review não conclui a aula. Para concluir, use o botão principal Concluir aula.
            </p>
            <p className="lesson-challenge__question">{challenge.question}</p>
            <Button
              type="button"
              variant="neutral"
              size="sm"
              aria-expanded={showHint}
              aria-controls={hintId}
              onClick={() => setShowHint((visible) => !visible)}
            >
              {showHint ? "Ocultar dica" : "Ver dica"}
            </Button>
            <p id={hintId} className="lesson-challenge__hint" role="note" hidden={!showHint}>
              Siga os valores do começo ao fim; confira tipos, escopo, limites e o que acontece quando uma entrada ou operação falha.
            </p>
          </div>

          <div className="lesson-challenge__options" role="radiogroup" aria-label="Pareceres técnicos do Code Review">
            {placed.map(({ value: option }, index) => {
              const isSelected = selectedOptionId === option.id;
              const optionLetter = String.fromCharCode(65 + index);
              const cleanText = option.text.replace(/^Parecer Técnico\s*#\d+\s*:?\s*/i, "").trim();
              let stateClass = "";
              if (validatedOption && isSelected) {
                stateClass = option.isCorrect
                  ? " field__option--correct"
                  : " field__option--wrong";
              } else if (isSelected) {
                stateClass = " field__option--selected";
              }

              return (
                <label
                  key={option.id}
                  className={`field__option lesson-challenge__option${stateClass}`}
                >
                  <input
                    type="radio"
                    name={`challenge-${challenge.id}`}
                    value={option.id}
                    checked={isSelected}
                    disabled={isCorrect}
                    onChange={() => {
                      setSelectedOptionId(option.id);
                      if (isWrong) {
                        setValidatedOption(null);
                      }
                    }}
                  />
                  <span className="lesson-challenge__option-badge" aria-hidden="true">
                    {optionLetter}
                  </span>
                  <div className="lesson-challenge__option-content">
                    <span className="lesson-challenge__option-label">
                      Parecer Técnico #{index + 1}:
                    </span>{" "}
                    <span className="lesson-challenge__option-body">{cleanText}</span>
                  </div>
                </label>
              );
            })}
          </div>

          {storedResult && (
            <p className="lesson-challenge__attempts" aria-live="polite">
              Tentativa {storedResult.attempts} · {storedResult.correct ? "última resposta correta" : "última resposta incorreta"}
            </p>
          )}

          {validatedOption && (
            <div
              className={`lesson-challenge__feedback ${
                isCorrect
                  ? "lesson-challenge__feedback--correct celebrate-pop"
                  : "lesson-challenge__feedback--wrong"
              }`}
              role="status"
            >
              <div className="lesson-challenge__feedback-title">
                {isCorrect ? (
                  <>
                    <CheckCircle2 size={16} aria-hidden="true" />
                    <strong>[PR Aprovado com Sucesso] · Feedback da revisão:</strong>
                  </>
                ) : (
                  <>
                    <AlertCircle size={16} aria-hidden="true" />
                    <strong>[Alterações Solicitadas] · Por que revisar novamente:</strong>
                  </>
                )}
              </div>
              <p className="lesson-challenge__feedback-text">{validatedOption.explanation}</p>
              {isCorrect && (
                <p className="lesson-challenge__feedback-note">
                  Desafio resolvido. Para finalizar a aula, use o botão <strong>Concluir aula</strong>.
                </p>
              )}
            </div>
          )}

          <div className="lesson-challenge__actions">
            {!isCorrect ? (
              <Button
                type="submit"
                variant="primary"
                size="sm"
                disabled={!selectedOptionId}
              >
                <GitPullRequest size={15} strokeWidth={2} aria-hidden="true" />
                Validar Resposta
              </Button>
            ) : (
              <Button
                type="button"
                variant="neutral"
                size="sm"
                onClick={handleRetry}
              >
                <RotateCcw size={14} strokeWidth={1.8} aria-hidden="true" />
                Reanalisar Pull Request
              </Button>
            )}
          </div>
        </form>
      </Card>
    </section>
  );
}
