import { ArrowLeft } from "lucide-react";
import type { AuthView } from "./authView";

export type { AuthView } from "./authView";

// The way between the three views of the login page, as plain text links (not boxed buttons):
//   sign-in view     "Ainda não tem conta? Criar conta", under the form ("Esqueci minha senha" sits inside the form, by the password)
//   any other view   one single way back, "Voltar para o login", above the title
export default function AuthViewLinks({ view, onChange }: { view: AuthView; onChange: (view: AuthView) => void }) {
  if (view === "signin") {
    return (
      <p className="auth-card__footer" data-testid="login-view-links">
        Ainda não tem conta?{" "}
        <button type="button" className="auth-link" onClick={() => onChange("create")}>
          Criar conta
        </button>
      </p>
    );
  }

  return (
    <div className="auth-back" data-testid="login-view-links">
      <button type="button" className="auth-link" onClick={() => onChange("signin")}>
        <ArrowLeft size={16} strokeWidth={2} aria-hidden="true" />
        Voltar para o login
      </button>
    </div>
  );
}
