import {
  AlertCircle,
  Lightbulb,
  RotateCcw,
  ShieldAlert,
  Siren,
} from "lucide-react";
import type { FormEvent, RefObject } from "react";
import GlossaryHighlighter from "../../../components/glossary/GlossaryHighlighter";
import MeetingBridgeButton from "../../../components/mentorship/MeetingBridgeButton";
import Button from "../../../components/ui/Button";
import type {
  IncidentOption,
  IncidentScenario,
} from "../../../services/incidentLabService";
import { buildIncidentDraft } from "../../../services/studyNotesBridge";

interface IncidentDiagnosisPanelProps {
  scenario: IncidentScenario;
  placedOptions: readonly { value: IncidentOption }[];
  selectedOptionId: string;
  validatedOption: IncidentOption | null;
  revealedHints: number;
  isResolved: boolean;
  isWrong: boolean;
  resultRef: RefObject<HTMLDivElement | null>;
  onRevealNextHint: () => void;
  onSelectOption: (optionId: string) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onRetry: () => void;
}

export default function IncidentDiagnosisPanel({
  scenario,
  placedOptions,
  selectedOptionId,
  validatedOption,
  revealedHints,
  isResolved,
  isWrong,
  resultRef,
  onRevealNextHint,
  onSelectOption,
  onSubmit,
  onRetry,
}: IncidentDiagnosisPanelProps) {
  return (
    <form className="lesson-challenge__form incident-diagnosis-panel" onSubmit={onSubmit}>
      <div className="incident-diagnosis-panel__header">
        <span className="incident-diagnosis-panel__eyebrow">
          <ShieldAlert size={14} strokeWidth={2} aria-hidden="true" />
          Hipóteses de Causa Raiz
        </span>
        <p className="lesson-challenge__question">
          <GlossaryHighlighter text={scenario.question} />
        </p>
      </div>

      <div className="incident-hints">
        <Button
          type="button"
          variant="neutral"
          size="sm"
          disabled={isResolved || revealedHints >= scenario.hints.length}
          onClick={onRevealNextHint}
        >
          <Lightbulb size={15} aria-hidden="true" />
          {revealedHints >= scenario.hints.length
            ? `Pistas liberadas (${scenario.hints.length}/${scenario.hints.length})`
            : `Precisa de uma pista? (Pista ${Math.min(revealedHints + 1, scenario.hints.length)} de ${scenario.hints.length})`}
        </Button>

        {revealedHints > 0 ? (
          <div
            className="incident-hint-box"
            aria-live="polite"
            aria-relevant="additions text"
          >
            {scenario.hints.slice(0, revealedHints).map((hint, idx) => (
              <p className="incident-hint-box__item" key={`${scenario.id}-hint-${idx + 1}`}>
                <strong>Pista {idx + 1}:</strong> <GlossaryHighlighter text={hint} />
              </p>
            ))}
          </div>
        ) : null}
      </div>

      <div
        className="lesson-challenge__options"
        role="radiogroup"
        aria-label="Hipóteses de diagnóstico de causa raiz"
      >
        {placedOptions.map(({ value: option }, index) => {
          const isSelected = selectedOptionId === option.id;
          const optionLetter = String.fromCharCode(65 + index);
          let stateClass = "";
          if (validatedOption && isSelected) {
            stateClass = option.isRootCause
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
                name={`incident-${scenario.id}`}
                value={option.id}
                checked={isSelected}
                disabled={isResolved}
                onChange={() => onSelectOption(option.id)}
              />
              <span className="lesson-challenge__option-badge" aria-hidden="true">
                {optionLetter}
              </span>
              <div className="lesson-challenge__option-content">
                <span className="lesson-challenge__option-label">
                  Hipótese Técnica #{index + 1}:
                </span>{" "}
                <span className="lesson-challenge__option-body">{option.text}</span>
              </div>
            </label>
          );
        })}
      </div>

      <div className="lesson-challenge__actions">
        <MeetingBridgeButton
          label="Levar para 1:1"
          buildDraft={() =>
            buildIncidentDraft(
              scenario,
              scenario.options.find((option) => option.id === selectedOptionId)?.text
            )
          }
        />
        {!isResolved ? (
          <Button type="submit" variant="primary" size="sm" disabled={!selectedOptionId}>
            <Siren size={15} strokeWidth={2} aria-hidden="true" />
            Confirmar Diagnóstico
          </Button>
        ) : (
          <Button type="button" variant="neutral" size="sm" onClick={onRetry}>
            <RotateCcw size={14} strokeWidth={1.8} aria-hidden="true" />
            Simular chamado novamente
          </Button>
        )}
      </div>

      {isWrong && validatedOption ? (
        <div
          ref={resultRef}
          tabIndex={-1}
          className="lesson-challenge__feedback lesson-challenge__feedback--wrong incident-diagnosis-feedback"
          role="status"
        >
          <div className="lesson-challenge__feedback-title">
            <AlertCircle size={16} aria-hidden="true" />
            <strong>Esta hipótese não explica a stack trace — analise o parecer:</strong>
          </div>
          <p className="lesson-challenge__feedback-text">
            <GlossaryHighlighter text={validatedOption.explanation} />
          </p>
        </div>
      ) : null}
    </form>
  );
}
