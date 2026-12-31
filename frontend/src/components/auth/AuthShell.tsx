import mascot from "../../assets/mascot/cb-login.webp";
import type { ReactNode } from "react";
import ThemeToggle from "../navigation/ThemeToggle";

// The frame of the login page: the brand on the left, the card on the right.
export default function AuthShell({ children }: { children: ReactNode }) {
  return (
    <div className="auth">
      <aside className="auth__brand" aria-label="Devlife">
        <div className="auth__brand-center">
          <img
            className="auth__mascot"
            src={mascot}
            alt="Mascote sentado numa poltrona, acenando, com um notebook no colo"
            width={688}
            height={900}
            decoding="async"
          />

          <div className="auth__lockup">
            <div className="auth__headline">Devlife</div>
            <p className="auth__product">Guia de Capacitação Técnica</p>
          </div>
        </div>
      </aside>

      <main className="auth__panel">
        <div className="auth__panel-topbar">
          <div className="auth__theme-switch">
            <ThemeToggle />
          </div>
        </div>
        <div className="auth__panel-stage">
          {children}
        </div>
      </main>
    </div>
  );
}
