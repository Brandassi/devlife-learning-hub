import AuthShell from "./AuthShell";
import { FirebaseConfigError } from "../../platform/firebase/firebaseConfig";

// What the person sees when a Firebase build cannot start: which setting is missing, and nothing else. There is no
// fallback to a stored profile and no way in from here.
export default function FirebaseSetupError({ error }: { error: unknown }) {
  const missing = error instanceof FirebaseConfigError ? error.missing : [];

  return (
    <AuthShell>
      <div className="auth-card">
        <div className="auth-card__body">
          <h2 className="auth-card__title">Firebase não configurado</h2>
          <p className="auth-card__lead" role="alert">
            {error instanceof FirebaseConfigError
              ? "Este build usa o Firebase, mas faltam estas variáveis de ambiente:"
              : "Não foi possível iniciar o Firebase neste build."}
          </p>
          {missing.length > 0 && (
            <ul>
              {missing.map((name) => (
                <li key={name}>
                  <code>{name}</code>
                </li>
              ))}
            </ul>
          )}
          <p className="auth-card__lead">Veja docs/firebase.md (seção “Configuração”) e gere o build de novo.</p>
        </div>
      </div>
    </AuthShell>
  );
}
