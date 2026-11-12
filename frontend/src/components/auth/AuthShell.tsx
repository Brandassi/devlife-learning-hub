import { Waypoints } from "lucide-react";
import type { ReactNode } from "react";

// The frame of the login page: DevLife on the left, the card on the right. One
// page serves every role; what comes after signing in is what differs.
export default function AuthShell({ children }: { children: ReactNode }) {
  return (
    <div className="auth">
      <aside className="auth__brand" aria-label="DevLife">
        <div className="auth__brand-top">
          <span className="auth__mark" aria-hidden="true">
            <Waypoints size={18} strokeWidth={1.6} />
          </span>

          <span className="auth__wordmark">DevLife</span>
        </div>

        <div className="auth__pitch">
          <p className="eyebrow">Learning OS</p>

          <h1 className="auth__headline">Continue sua jornada de aprendizado.</h1>

          <p className="auth__lead">
            Seu segundo cérebro técnico: aulas, prática, revisões e um plano de estudo que sabe onde você parou.
          </p>
        </div>

        <svg className="auth__art" viewBox="0 0 320 160" aria-hidden="true" focusable="false">
          <g className="auth__art-lines">
            <path d="M40 110 L110 60 L190 90 L270 40" />
            <path d="M110 60 L150 130 L190 90" />
            <path d="M190 90 L250 130" />
          </g>

          <g className="auth__art-nodes">
            <circle cx="40" cy="110" r="5" />
            <circle cx="110" cy="60" r="7" />
            <circle cx="190" cy="90" r="9" />
            <circle cx="270" cy="40" r="5" />
            <circle cx="150" cy="130" r="4" />
            <circle cx="250" cy="130" r="5" />
          </g>
        </svg>
      </aside>

      <main className="auth__panel">{children}</main>
    </div>
  );
}
