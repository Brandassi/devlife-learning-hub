import mascot from "../../assets/mascot/cb-login.webp";
import BrandLogo from "../brand/BrandLogo";
import type { ReactNode } from "react";

// The frame of the login page: the brand on the left, the card on the right. One page serves every role; what
// comes after signing in is what differs.
//
// The brand panel has three things, each in its own place: the institutional seal (the logo) in the top-left corner,
// the mascot welcoming you in the middle, and the name under it: UNIGCB, and what this is, DevLife Learning OS.
export default function AuthShell({ children }: { children: ReactNode }) {
  return (
    <div className="auth">
      <aside className="auth__brand" aria-label="UNIGCB">
        <div className="auth__brand-top">
          <BrandLogo variant="auth" />
        </div>

        <img
          className="auth__mascot"
          src={mascot}
          alt="Mascote da Casas Bahia sentado numa poltrona, acenando, com um notebook no colo"
          width={688}
          height={900}
          decoding="async"
        />

        <div className="auth__lockup">
          <h1 className="auth__headline">UNIGCB</h1>
          <p className="auth__product">Plataforma Corporativa de Aprendizado</p>
        </div>
      </aside>

      <main className="auth__panel">{children}</main>
    </div>
  );
}
