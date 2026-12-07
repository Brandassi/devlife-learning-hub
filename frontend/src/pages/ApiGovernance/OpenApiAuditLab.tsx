import { CheckCircle2, FileCode2 } from "lucide-react";
import { useEffect, useState } from "react";
import Button from "../../components/ui/Button";
import { triggerLessonConfetti } from "../../services/celebrationService";
import {
  API_GOVERNANCE_CONTRACTS, buildContractAuditReport, evaluateGovernanceAudit, GOVERNANCE_AUDITS_STORAGE_KEY,
  GOVERNANCE_RULES, lintGovernanceContract, loadAuditedContracts, recordSuccessfulAudit,
  subscribeToAuditedContracts,
} from "../../services/apiGovernanceService";
import type { GovernanceAnswers, GovernanceDecision, StoredContractAudit } from "../../services/apiGovernanceService";
import { recordEngineeringActivities } from "../../services/engineeringActivityService";

function YamlText({ line }: { line: string }) {
  const match = line.match(/^(\s*(?:-\s*)?)([^:#]+)(:)(.*)$/);
  return match ? <>{match[1]}<span className="openapi-yaml__key">{match[2]}</span>{match[3]}<span className="openapi-yaml__value">{match[4]}</span></> : <>{line}</>;
}

export default function OpenApiAuditLab() {
  const [selectedId, setSelectedId] = useState(API_GOVERNANCE_CONTRACTS[0].id);
  const [answers, setAnswers] = useState<GovernanceAnswers>({});
  const [decision, setDecision] = useState<GovernanceDecision | null>(null);
  const [attempts, setAttempts] = useState<Record<string, number>>({});
  const [audits, setAudits] = useState<Record<string, StoredContractAudit>>(loadAuditedContracts);
  const [linterRun, setLinterRun] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [copyState, setCopyState] = useState<"idle" | "copied" | "error">("idle");
  const contract = API_GOVERNANCE_CONTRACTS.find((item) => item.id === selectedId) ?? API_GOVERNANCE_CONTRACTS[0];
  const evaluation = decision ? evaluateGovernanceAudit(contract, answers, decision) : null;
  const lint = lintGovernanceContract(contract);

  useEffect(() => {
    const refresh = () => setAudits(loadAuditedContracts());
    const unsubscribe = subscribeToAuditedContracts(refresh);
    const storage = (event: StorageEvent) => { if (event.key === GOVERNANCE_AUDITS_STORAGE_KEY || event.key === null) refresh(); };
    window.addEventListener("storage", storage);
    return () => { unsubscribe(); window.removeEventListener("storage", storage); };
  }, []);

  function selectContract(id: string) {
    setSelectedId(id); setAnswers({}); setDecision(null); setLinterRun(false); setCopyState("idle"); setSaveError("");
  }
  function runLinter() {
    setLinterRun(true);
    try {
      recordEngineeringActivities([`lint.${contract.id}`]);
      setSaveError("");
    } catch (error) {
      console.error("[devlife] Falha ao registrar execução do linter:", error);
      setSaveError("O linter foi executado, mas não foi possível registrar a atividade.");
    }
  }
  function submitAudit(choice: GovernanceDecision) {
    const result = evaluateGovernanceAudit(contract, answers, choice);
    setDecision(choice);
    if (result.missing.length > 0) return;
    const count = (attempts[contract.id] ?? audits[contract.id]?.attempts ?? 0) + 1;
    setAttempts((current) => ({ ...current, [contract.id]: count }));
    if (result.correct) {
      try {
        recordSuccessfulAudit(contract.id, count);
        setAudits(loadAuditedContracts());
        setSaveError("");
      } catch (error) {
        console.error("[devlife] Falha ao salvar a auditoria OpenAPI:", error);
        setSaveError("O parecer está correto, mas não foi possível salvá-lo neste navegador.");
      }
      triggerLessonConfetti();
    }
  }
  async function copyReport() {
    try {
      if (!navigator.clipboard?.writeText) throw new Error("Área de transferência indisponível.");
      await navigator.clipboard.writeText(buildContractAuditReport(contract));
      setCopyState("copied");
    } catch (error) {
      console.error("[devlife] Falha ao copiar o laudo:", error);
      setCopyState("error");
    }
  }

  return <section className="openapi-lab" aria-labelledby="openapi-lab-title">
    <header className="openapi-lab__intro">
      <h2 id="openapi-lab-title">Central de Auditoria OpenAPI</h2>
      <p>Inspecione o YAML e pratique as regras de governança. O linter é uma simulação didática das anotações do catálogo, não uma execução real do Spectral.</p>
    </header>
    <div className="openapi-lab__layout">
      <aside className="openapi-lab__catalog" aria-label="Catálogo de contratos">
        <h3>Contratos ({API_GOVERNANCE_CONTRACTS.length})</h3>
        <div className="openapi-lab__list" role="group" aria-label="Selecionar contrato">
          {API_GOVERNANCE_CONTRACTS.map((item) => <button key={item.id} type="button"
            className={`openapi-lab__contract${item.id === selectedId ? " openapi-lab__contract--active" : ""}`}
            aria-pressed={item.id === selectedId} onClick={() => selectContract(item.id)}>
            <strong>{item.title}</strong><span>{item.squad}</span>
            <span className={`approval-badge approval-badge--${audits[item.id] ? "approved" : "pending"}`}>{audits[item.id] ? "Auditado com Sucesso" : "Pendente"}</span>
          </button>)}
        </div>
      </aside>
      <div className="openapi-lab__work">
        <div className="openapi-lab__toolbar">
          <div><h3>{contract.title}</h3><p>{contract.squad} · {contract.summary}</p></div>
          <Button type="button" variant="primary" onClick={runLinter}>Executar Linter Automático (Spectral)</Button>
        </div>
        {linterRun && <div className="openapi-lab__lint" role="status">
          <span>Erros: <strong>{lint.errors}</strong></span><span>Avisos: <strong>{lint.warnings}</strong></span>
          <span>Sucessos: <strong>{lint.successes}</strong></span><span>Conformidade: <strong>{lint.score}%</strong></span>
        </div>}
        <section className="governance-editor" aria-label={`Contrato OpenAPI de ${contract.title}`}>
          <div className="governance-editor__bar"><FileCode2 size={16} aria-hidden="true" /><span>{contract.id}.openapi.yaml</span><span>OpenAPI {contract.version}</span></div>
          <div className="openapi-yaml" tabIndex={0} aria-label="Código YAML com numeração de linhas">
            {contract.yaml.replace(/\n$/, "").split("\n").map((line, index) => {
              const findings = linterRun ? lint.findings.filter((item) => !item.compliant && item.line === index + 1) : [];
              return <div key={index} className={`openapi-yaml__line${findings.length ? " openapi-yaml__line--error" : ""}`}>
                <span className="openapi-yaml__number" aria-hidden="true">{index + 1}</span><code><YamlText line={line} /></code>
                {findings.map((item) => <span className="openapi-yaml__finding" key={item.id}>{item.label}: {item.notes}</span>)}
              </div>;
            })}
          </div>
        </section>
        <section className="governance-checklist" aria-labelledby="governance-checklist-title">
          <h2 id="governance-checklist-title">Checklist de Governança</h2>
          <p>Para cada regra, indique se o contrato atende ao requisito.</p>
          {GOVERNANCE_RULES.map((rule) => <fieldset className="governance-rule" key={rule.id}>
            <legend><strong>{rule.label}</strong> · {rule.question}</legend>
            <div className="governance-rule__choices">{[true, false].map((value) => <label key={String(value)}>
              <input type="radio" name={`rule-${rule.id}`} checked={answers[rule.id] === value}
                onChange={() => { setAnswers((current) => ({ ...current, [rule.id]: value })); setDecision(null); }} />
              {value ? "Atende" : "Não atende"}
            </label>)}</div>
          </fieldset>)}
          <div className="governance-actions">
            <Button type="button" variant="success" onClick={() => submitAudit("approve")}>Aprovar Contrato</Button>
            <Button type="button" variant="neutral" onClick={() => submitAudit("reject")}>Solicitar Ajustes (Reprovar)</Button>
          </div>
          {saveError && <p className="daily-incident__error" role="alert">{saveError}</p>}
          {evaluation && <div className={`governance-feedback${evaluation.correct ? " governance-feedback--correct" : ""}`} role="status">
            {evaluation.missing.length > 0 ? <p>Responda todas as regras antes de emitir o parecer: {evaluation.missing.map((rule) => rule.label).join(", ")}.</p> : <>
              <strong>{evaluation.correct ? <><CheckCircle2 size={17} aria-hidden="true" /> Parecer correto!</> : "Revise sua auditoria."}</strong>
              <p>Parecer esperado: {evaluation.expectedDecision === "approve" ? "aprovar contrato" : "solicitar ajustes"}.</p>
              <ul>{GOVERNANCE_RULES.map((rule) => <li key={rule.id}><strong>{rule.label}: {contract.rules[rule.id].compliant ? "atende" : "não atende"}.</strong> {contract.rules[rule.id].notes}</li>)}</ul>
            </>}
          </div>}
          {(evaluation?.correct || audits[contract.id]) && <div>
            <Button type="button" variant="neutral" onClick={() => void copyReport()}>{copyState === "copied" ? "Copiado!" : "Copiar Laudo de Auditoria de Contrato"}</Button>
            {copyState === "copied" && <p role="status">Laudo copiado.</p>}
            {copyState === "error" && <p className="daily-incident__error" role="alert">Não foi possível copiar o laudo. Verifique a permissão da área de transferência.</p>}
            <details className="openapi-lab__report"><summary>Visualizar laudo e sugestão YAML</summary><pre>{buildContractAuditReport(contract)}</pre></details>
          </div>}
        </section>
      </div>
    </div>
  </section>;
}
