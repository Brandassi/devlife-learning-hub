// "Criar conta" in the local demo mode: there is no server to keep an account, so the screen says so.
export default function LocalSignUpNotice() {
  return (
    <p className="auth-note" role="status" data-testid="login-local-signup-notice">
      No modo local o cadastro não está disponível: use as contas de demonstração mostradas abaixo. O cadastro de novas contas funciona no ambiente com Firebase.
    </p>
  );
}
