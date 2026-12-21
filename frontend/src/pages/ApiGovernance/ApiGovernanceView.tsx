import { ShieldCheck } from "lucide-react";
import { useSearchParams } from "react-router-dom";
import Breadcrumb from "../../components/ui/Breadcrumb";
import { paths } from "../../routes";
import { ApiInterpretationGuide } from "./ApiInterpretationGuide";
import OpenApiAuditLab from "./OpenApiAuditLab";

type GovernanceSection = "guide" | "audit";

export default function ApiGovernanceView() {
  const [searchParams, setSearchParams] = useSearchParams();
  const section: GovernanceSection = searchParams.get("secao") === "audit" ? "audit" : "guide";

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
        <span className="eyebrow"><ShieldCheck size={15} aria-hidden="true" /> OpenAPI</span>
        <h1 className="page-title">Auditoria de APIs</h1>
        <p className="page-subtitle">Aprenda a interpretar APIs e pratique a auditoria de contratos OpenAPI.</p>
      </header>

      <nav className="api-guide__navigation" aria-label="Seções da auditoria OpenAPI">
        {([
          ["guide", "Guia prático"],
          ["audit", "Auditoria de especificações"],
        ] as const).map(([id, label]) => (
          <button key={id} type="button" className={`incident-filter__button${section === id ? " incident-filter__button--active" : ""}`}
            aria-pressed={section === id} onClick={() => selectSection(id)}>
            {label}
          </button>
        ))}
      </nav>

      {section === "guide" ? <ApiInterpretationGuide /> : <OpenApiAuditLab />}
    </div>
  );
}
