import { Eye, EyeOff } from "lucide-react";
import { useId, useRef, useState } from "react";
import type { InputHTMLAttributes } from "react";

interface FieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "id"> {
  label: string;
  error?: string | null;
  hint?: string;
}

// A labelled input. The error and the hint are tied to it for screen readers, and a password can be shown or hidden
// with the eye button: it changes only the type of the same input, so the text, the caret and the focus stay where they
// were. Nothing here intercepts typing or pasting, so a password manager or a pasted password goes in exactly as it is.
export default function Field({ label, error, hint, type = "text", ...input }: FieldProps) {
  const id = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const hadFocus = useRef(false);
  const [shown, setShown] = useState(false);
  const isPassword = type === "password";
  const describedBy = [error ? `${id}-error` : null, hint ? `${id}-hint` : null].filter(Boolean).join(" ") || undefined;

  return (
    <div className="field" data-invalid={error ? "true" : undefined}>
      <label className="field__label" htmlFor={id}>
        {label}
      </label>

      <div className="field__control">
        <input
          {...input}
          ref={inputRef}
          id={id}
          className="field__input"
          type={isPassword && shown ? "text" : type}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
        />

        {isPassword && (
          <button
            type="button"
            className="field__toggle"
            // Pressing the eye must not take the focus (and the on-screen keyboard) away from the field being typed in.
            onMouseDown={(event) => {
              hadFocus.current = document.activeElement === inputRef.current;
              event.preventDefault();
            }}
            onClick={() => {
              setShown((value) => !value);

              if (hadFocus.current) {
                inputRef.current?.focus();
              }

              hadFocus.current = false;
            }}
            aria-label={shown ? "Ocultar senha" : "Mostrar senha"}
            aria-controls={id}
            aria-pressed={shown}
          >
            {shown ? <EyeOff size={16} strokeWidth={1.6} aria-hidden="true" /> : <Eye size={16} strokeWidth={1.6} aria-hidden="true" />}
          </button>
        )}
      </div>

      {hint && !error && (
        <p className="field__hint" id={`${id}-hint`}>
          {hint}
        </p>
      )}

      {error && (
        <p className="field__error" id={`${id}-error`}>
          {error}
        </p>
      )}
    </div>
  );
}
