import { Fragment } from "react";
import { CODE_BLANK } from "../../services/exerciseService";

interface CodeCompletionFieldProps {
  // Snippet containing the blank.
  code: string;
  value: string;
  disabled: boolean;
  onChange: (value: string) => void;
}

// A code snippet with its visible blank, and the input that fills it. Shared by
// the practice card and the review question.
export default function CodeCompletionField({
  code,
  value,
  disabled,
  onChange,
}: CodeCompletionFieldProps) {
  const parts = code.split(CODE_BLANK);

  return (
    <>
      <pre className="exercise__code">
        <code>
          {parts.map((part, index) => (
            <Fragment key={index}>
              {index > 0 && (
                <mark className="exercise__blank">{CODE_BLANK}</mark>
              )}
              {part}
            </Fragment>
          ))}
        </code>
      </pre>

      <input
        type="text"
        className="exercise__input"
        aria-label={`Texto que substitui ${CODE_BLANK}`}
        placeholder={`O que vai em ${CODE_BLANK}?`}
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
      />
    </>
  );
}
