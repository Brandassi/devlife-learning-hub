import { ShieldCheck } from "lucide-react";
import { useSearchParams } from "react-router-dom";
import Breadcrumb from "../../components/ui/Breadcrumb";
import { paths } from "../../routes";
import ApiApprovalInbox from "./ApiApprovalInbox";
import { ApiInterpretationGuide, InternalGovernanceGuide } from "./ApiInterpretationGuide";
import OpenApiAuditLab from "./OpenApiAuditLab";

type GovernanceSection = "guide" | "audit" | "internal" | "inbox";

export default function ApiGovernanceView() {
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedSection = searchParams.get("secao");
  const section: GovernanceSection =
    requestedSection === "audit" || requestedSection === "internal" || requestedSection === "inbox"
      ? requestedSection
      : "guide";
  function selectSection(nextSection: GovernanceSection) {
    const next = new URLSearchParams(searchParams);
    if (nextSection === "guide") next.delete("secao");
    else next.set("secao", nextSection);
    setSearchParams(next, { replace: true });
  }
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
            aria-pressed={section === id} onClick={() => selectSection(id)}>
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
