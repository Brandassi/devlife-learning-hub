import { Check, Circle } from "lucide-react";
import { evaluatePasswordStrength } from "../../platform/auth/formRules";

export default function PasswordStrengthMeter({ password }: { password: string }) {
  if (!password) {
    return null;
  }

  const report = evaluatePasswordStrength(password);

  return (
    <div className="password-strength" data-score={report.score} aria-live="polite">
      <div className="password-strength__header">
        <span className="password-strength__caption">Força da senha:</span>
        <strong className="password-strength__label">{report.label}</strong>
      </div>

      <div className="password-strength__bars" aria-hidden="true">
        {[1, 2, 3, 4].map((step) => (
          <span
            key={step}
            className={`password-strength__bar${
              report.score >= step ? " password-strength__bar--active" : ""
            }`}
          />
        ))}
      </div>

      <ul className="password-strength__rules">
        <li data-met={report.checks.minLength && report.checks.notBlank ? "true" : "false"}>
          {report.checks.minLength && report.checks.notBlank ? (
            <Check size={12} aria-hidden="true" />
          ) : (
            <Circle size={10} aria-hidden="true" />
          )}
          8 a 128 caracteres (sem ser só espaços)
        </li>
        <li data-met={report.checks.letterAndNumberOrPassphrase ? "true" : "false"}>
          {report.checks.letterAndNumberOrPassphrase ? (
            <Check size={12} aria-hidden="true" />
          ) : (
            <Circle size={10} aria-hidden="true" />
          )}
          Letra + número ou frase-senha (12+ caracteres)
        </li>
      </ul>
    </div>
  );
}
