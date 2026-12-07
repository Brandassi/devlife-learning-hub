import { ShieldCheck } from "lucide-react";
import { useState } from "react";
import Breadcrumb from "../../components/ui/Breadcrumb";
import { paths } from "../../routes";
import ApiApprovalInbox from "./ApiApprovalInbox";
import { ApiInterpretationGuide, InternalGovernanceGuide } from "./ApiInterpretationGuide";
import OpenApiAuditLab from "./OpenApiAuditLab";

type GovernanceSection = "guide" | "audit" | "internal" | "inbox";

export default function ApiGovernanceView() {
  const [section, setSection] = useState<GovernanceSection>("guide");
  return (
    <div className="governance-page">
      <Breadcrumb items={[{ label: "Início", to: paths.home }, { label: "Auditoria de APIs", to: paths.apiGovernance }]} />
      <header className="playbook-hero">
        <span className="eyebrow"><ShieldCheck size={15} aria-hidden="true" /> Governança de APIs</span>
        <h1 className="page-title">Auditoria de APIs</h1>
        <p className="page-subtitle">Aprenda a interpretar APIs, pratique a auditoria de contratos, explore a plataforma interna e decida solicitações das squads.</p>
      </header>

      <nav className="api-guide__navigation" aria-label="Seções de governança de APIs">
        {([
          ["guide", "Como Interpretar uma API (Guia Prático)"],
          ["audit", "Auditoria de Especificações (OpenAPI)"],
          ["internal", "Plataforma Interna de Governança"],
          ["inbox", "Fila de Homologação (Inbox)"],
        ] as const).map(([id, label]) => (
          <button key={id} type="button" className={`incident-filter__button${section === id ? " incident-filter__button--active" : ""}`}
            aria-pressed={section === id} onClick={() => setSection(id)}>
            {label}
          </button>
        ))}
      </nav>

      {section === "guide" && <ApiInterpretationGuide />}
      {section === "internal" && <InternalGovernanceGuide />}
      {section === "inbox" && <ApiApprovalInbox />}
      <div hidden={section !== "audit"}><OpenApiAuditLab /></div>
    </div>
  );
}
