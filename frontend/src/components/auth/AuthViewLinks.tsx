import Button from "../ui/Button";

export type AuthView = "signin" | "create" | "forgot";

// The links under the login card. On the sign-in view: the way to create an account ("Esqueci minha senha" sits inside
// the form, by the password). On any other view: one single way back, "Voltar para o login".
export default function AuthViewLinks({ view, onChange }: { view: AuthView; onChange: (view: AuthView) => void }) {
  return (
    <p className="auth-card__lead" data-testid="login-view-links">
      {view === "signin" ? (
        <>
          Ainda não tem conta?{" "}
          <Button type="button" size="sm" variant="neutral" subtle onClick={() => onChange("create")}>Criar conta</Button>
        </>
      ) : (
        <Button type="button" size="sm" variant="neutral" subtle onClick={() => onChange("signin")}>Voltar para o login</Button>
      )}
    </p>
  );
}
