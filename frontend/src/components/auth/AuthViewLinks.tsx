import Button from "../ui/Button";

export type AuthView = "signin" | "create" | "forgot";

// The links under the login card. From the sign-in view: the two ways forward. From any other view: one single way
// back, "Voltar para o login".
export default function AuthViewLinks({ view, onChange }: { view: AuthView; onChange: (view: AuthView) => void }) {
  return (
    <p className="auth-card__lead" data-testid="login-firebase-links">
      {view === "signin" ? (
        <>
          <Button type="button" size="sm" variant="neutral" subtle onClick={() => onChange("forgot")}>Esqueci minha senha</Button>{" "}
          <Button type="button" size="sm" variant="neutral" subtle onClick={() => onChange("create")}>Criar conta</Button>
        </>
      ) : (
        <Button type="button" size="sm" variant="neutral" subtle onClick={() => onChange("signin")}>Voltar para o login</Button>
      )}
    </p>
  );
}
