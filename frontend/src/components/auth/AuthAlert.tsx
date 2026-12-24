import { Ban, CircleAlert, KeyRound, WifiOff } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { AuthFailureKind } from "./authFailure";

const PRESENTATION: Record<AuthFailureKind, { title: string; icon: LucideIcon }> = {
  credential: { title: "Credenciais incorretas", icon: KeyRound },
  blocked: { title: "Conta desativada", icon: Ban },
  offline: { title: "Sem conexão", icon: WifiOff },
  other: { title: "Não foi possível entrar", icon: CircleAlert },
};

// A sign-in failure shown by what it is: a tone and an icon for each kind, the message under it.
export default function AuthAlert({ kind, message }: { kind: AuthFailureKind; message: string }) {
  const { title, icon: Icon } = PRESENTATION[kind];

  return (
    <div className="auth-alert" data-kind={kind} role="alert">
      <Icon size={18} strokeWidth={1.9} aria-hidden="true" />
      <div>
        <strong className="auth-alert__title">{title}</strong>
        <p className="auth-alert__message">{message}</p>
      </div>
    </div>
  );
}
