import { CheckCircle2, FileCode2, ShieldCheck } from "lucide-react";
import { useState } from "react";
import Breadcrumb from "../../components/ui/Breadcrumb";
import Button from "../../components/ui/Button";
import { paths } from "../../routes";
import { triggerLessonConfetti } from "../../services/celebrationService";
import {
  API_GOVERNANCE_CONTRACTS,
  evaluateGovernanceAudit,
  GOVERNANCE_RULES,
  recordSuccessfulAudit,
} from "../../services/apiGovernanceService";
import type { GovernanceAnswers, GovernanceDecision } from "../../services/apiGovernanceService";
import ApiApprovalInbox from "./ApiApprovalInbox";
import { ApiInterpretationGuide, InternalGovernanceGuide } from "./ApiInterpretationGuide";

type GovernanceSection = "guide" | "audit" | "internal" | "inbox";

export default function ApiGovernanceView() {
  const [section, setSection] = useState<GovernanceSection>("guide");
  const [selectedId, setSelectedId] = useState(API_GOVERNANCE_CONTRACTS[0].id);
  const [answers, setAnswers] = useState<GovernanceAnswers>({});
  const [decision, setDecision] = useState<GovernanceDecision | null>(null);
  const [auditAttempts, setAuditAttempts] = useState<Record<string, number>>({});
  const [auditSaveError, setAuditSaveError] = useState("");
  const contract = API_GOVERNANCE_CONTRACTS.find((item) => item.id === selectedId) ?? API_GOVERNANCE_CONTRACTS[0];
  const evaluation = decision ? evaluateGovernanceAudit(contract, answers, decision) : null;

  function selectContract(id: string) {
    setSelectedId(id);
    setAnswers({});
    setDecision(null);
  }

  function submitAudit(choice: GovernanceDecision) {
    const result = evaluateGovernanceAudit(contract, answers, choice);
    setDecision(choice);
    // Só um parecer completo conta como tentativa; pareceres com regras sem resposta não entram.
    if (result.missing.length > 0) return;
    const attempts = (auditAttempts[contract.id] ?? 0) + 1;
    setAuditAttempts((current) => ({ ...current, [contract.id]: attempts }));
    if (result.correct) {
      try {
        recordSuccessfulAudit(contract.id, attempts);
        setAuditSaveError("");
      } catch (error) {
        console.error("[devlife] Falha ao salvar a auditoria OpenAPI:", error);
        setAuditSaveError("O parecer está correto, mas não foi possível salvá-lo neste navegador.");
      }
      triggerLessonConfetti();
    }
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
            aria-pressed={section === id} onClick={() => setSection(id)}>
            {label}
          </button>
        ))}
      </nav>

      {section === "guide" && <ApiInterpretationGuide />}
      {section === "internal" && <InternalGovernanceGuide />}
      {section === "inbox" && <ApiApprovalInbox />}
      <div className="governance-audit" hidden={section !== "audit"}>
      <div className="governance-contracts" role="group" aria-label="Selecionar contrato">
        {API_GOVERNANCE_CONTRACTS.map((item) => (
          <button key={item.id} type="button" className={`incident-filter__button${item.id === selectedId ? " incident-filter__button--active" : ""}`}
            aria-pressed={item.id === selectedId} onClick={() => selectContract(item.id)}>
            {item.title}
          </button>
        ))}
      </div>

      <section className="governance-editor" aria-label={`Contrato OpenAPI de ${contract.title}`}>
        <div className="governance-editor__bar">
          <FileCode2 size={16} aria-hidden="true" />
          <span>{contract.id}.openapi.yaml</span>
          <span>OpenAPI 3.0</span>
        </div>
        <pre tabIndex={0}><code>{contract.yaml}</code></pre>
      </section>

      <section className="governance-checklist" aria-labelledby="governance-checklist-title">
        <h2 id="governance-checklist-title">Checklist de Governança</h2>
        <p>{contract.description} Para cada regra, indique se o contrato atende ao requisito.</p>
        {GOVERNANCE_RULES.map((rule) => (
          <fieldset className="governance-rule" key={rule.id}>
            <legend><strong>{rule.label}</strong> · {rule.question}</legend>
            <div className="governance-rule__choices">
              {[true, false].map((value) => (
                <label key={String(value)}>
                  <input type="radio" name={`rule-${rule.id}`} checked={answers[rule.id] === value}
                    onChange={() => { setAnswers((current) => ({ ...current, [rule.id]: value })); setDecision(null); }} />
                  {value ? "Atende" : "Não atende"}
                </label>
              ))}
            </div>
          </fieldset>
        ))}
        <div className="governance-actions">
          <Button type="button" variant="success" onClick={() => submitAudit("approve")}>Aprovar Contrato</Button>
          <Button type="button" variant="neutral" onClick={() => submitAudit("reject")}>Solicitar Ajustes (Reprovar)</Button>
        </div>
        {auditSaveError && <p className="daily-incident__error" role="alert">{auditSaveError}</p>}
        {evaluation && (
          <div className={`governance-feedback${evaluation.correct ? " governance-feedback--correct" : ""}`} role="status">
            {evaluation.missing.length > 0 ? (
              <p>Responda todas as regras antes de emitir o parecer: {evaluation.missing.map((rule) => rule.label).join(", ")}.</p>
            ) : (
              <>
                <strong>{evaluation.correct ? <><CheckCircle2 size={17} aria-hidden="true" /> Parecer correto!</> : "Revise sua auditoria."}</strong>
                <p>Parecer esperado: {evaluation.expectedDecision === "approve" ? "aprovar contrato" : "solicitar ajustes"}.</p>
                <ul>
                  {GOVERNANCE_RULES.map((rule) => (
                    <li key={rule.id}>
                      <strong>{rule.label}: {contract.rules[rule.id].compliant ? "atende" : "não atende"}.</strong>{" "}
                      {contract.rules[rule.id].explanation}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        )}
      </section>
      </div>
    </div>
  );
}
