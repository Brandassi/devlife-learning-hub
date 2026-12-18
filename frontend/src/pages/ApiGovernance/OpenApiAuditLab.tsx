import { CheckCircle2, FileCode2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import AccessibleCodeBlock from "../../components/code/AccessibleCodeBlock";
import Button from "../../components/ui/Button";
import { triggerLessonConfetti } from "../../services/celebrationService";
import {
  API_GOVERNANCE_CONTRACTS, buildContractAuditReport, evaluateGovernanceAudit, GOVERNANCE_AUDITS_STORAGE_KEY,
  GOVERNANCE_RULES, lintGovernanceContract, loadAuditedContracts, recordSuccessfulAudit,
  subscribeToAuditedContracts,
} from "../../services/apiGovernanceService";
import type { GovernanceAnswers, GovernanceDecision, StoredContractAudit } from "../../services/apiGovernanceService";
import { recordEngineeringActivities } from "../../services/engineeringActivityService";

const CONTRACT_PAGE_SIZE = 4;
type ContractAuditForm = {
  answers: GovernanceAnswers;
  decision: GovernanceDecision | null;
  linterRun: boolean;
  saveError: string;
};
const INITIAL_AUDIT_FORM: ContractAuditForm = {
  answers: {},
  decision: null,
  linterRun: false,
  saveError: "",
};

function normalizeSearch(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("pt-BR")
    .trim();
}

function filterContracts(query: string) {
  const normalized = normalizeSearch(query);
  if (!normalized) return API_GOVERNANCE_CONTRACTS;

  return API_GOVERNANCE_CONTRACTS.filter((item) =>
    normalizeSearch(`${item.id} ${item.title} ${item.squad} ${item.summary}`).includes(normalized),
  );
}

function YamlText({ line }: { line: string }) {
  const match = line.match(/^(\s*(?:-\s*)?)([^:#]+)(:)(.*)$/);
  return match ? <>{match[1]}<span className="openapi-yaml__key">{match[2]}</span>{match[3]}<span className="openapi-yaml__value">{match[4]}</span></> : <>{line}</>;
}

export default function OpenApiAuditLab() {
  const [searchParams, setSearchParams] = useSearchParams();
  const query = searchParams.get("q") ?? "";
  const selectedId = searchParams.get("contrato");
  const matchingContracts = useMemo(() => filterContracts(query), [query]);
  const selectedIndex = matchingContracts.findIndex((item) => item.id === selectedId);
  const requestedLimit = Number.parseInt(searchParams.get("limite") ?? "", 10);
  const visibleCount = Math.max(
    CONTRACT_PAGE_SIZE,
    Number.isSafeInteger(requestedLimit) && requestedLimit > 0
      ? requestedLimit
      : CONTRACT_PAGE_SIZE,
    selectedIndex + 1,
  );
  const visibleContracts = matchingContracts.slice(0, visibleCount);
  const contract =
    matchingContracts.find((item) => item.id === selectedId) ??
    matchingContracts[0] ??
    API_GOVERNANCE_CONTRACTS[0];
  const [auditForms, setAuditForms] = useState<Record<string, ContractAuditForm>>({});
  const { answers, decision, linterRun, saveError } = auditForms[contract.id] ?? INITIAL_AUDIT_FORM;
  const [attempts, setAttempts] = useState<Record<string, number>>({});
  const [audits, setAudits] = useState<Record<string, StoredContractAudit>>(loadAuditedContracts);
  const [openYamlFor, setOpenYamlFor] = useState<string | null>(null);
  const [openChecklistFor, setOpenChecklistFor] = useState<string | null>(null);
  const evaluation = decision ? evaluateGovernanceAudit(contract, answers, decision) : null;
  const lint = lintGovernanceContract(contract);

  function updateSearchParams(
    update: (params: URLSearchParams) => void,
    replace = true,
  ) {
    const next = new URLSearchParams(searchParams);
    update(next);
    setSearchParams(next, { replace });
  }

  function updateAuditForm(update: Partial<ContractAuditForm>) {
    setAuditForms((current) => ({
      ...current,
      [contract.id]: { ...(current[contract.id] ?? INITIAL_AUDIT_FORM), ...update },
    }));
  }

  useEffect(() => {
    const refresh = () => setAudits(loadAuditedContracts());
    const unsubscribe = subscribeToAuditedContracts(refresh);
    const storage = (event: StorageEvent) => { if (event.key === GOVERNANCE_AUDITS_STORAGE_KEY || event.key === null) refresh(); };
    window.addEventListener("storage", storage);
    return () => { unsubscribe(); window.removeEventListener("storage", storage); };
  }, []);

  function selectContract(id: string) {
    updateSearchParams((next) => {
      next.set("contrato", id);
      next.delete("limite");
    }, false);
  }
  function changeQuery(value: string) {
    const firstMatch = filterContracts(value)[0];
    updateSearchParams((next) => {
      if (value) next.set("q", value);
      else next.delete("q");
      if (firstMatch) next.set("contrato", firstMatch.id);
      else next.delete("contrato");
      next.delete("limite");
    });
  }
  function showMoreContracts() {
    updateSearchParams((next) => {
      next.set("limite", String(Math.min(matchingContracts.length, visibleCount + CONTRACT_PAGE_SIZE)));
    });
  }
  function runLinter() {
    updateAuditForm({ linterRun: true });
    try {
      recordEngineeringActivities([`lint.${contract.id}`]);
      updateAuditForm({ saveError: "" });
    } catch (error) {
      console.error("[devlife] Falha ao registrar execução do linter:", error);
      updateAuditForm({ saveError: "O linter foi executado, mas não foi possível registrar a atividade." });
    }
  }
  function submitAudit(choice: GovernanceDecision) {
    const result = evaluateGovernanceAudit(contract, answers, choice);
    updateAuditForm({ decision: choice });
    if (result.missing.length > 0) return;
    const count = (attempts[contract.id] ?? audits[contract.id]?.attempts ?? 0) + 1;
    setAttempts((current) => ({ ...current, [contract.id]: count }));
    if (result.correct) {
      try {
        recordSuccessfulAudit(contract.id, count);
        setAudits(loadAuditedContracts());
        updateAuditForm({ saveError: "" });
      } catch (error) {
        console.error("[devlife] Falha ao salvar a auditoria OpenAPI:", error);
        updateAuditForm({ saveError: "O parecer está correto, mas não foi possível salvá-lo neste navegador." });
      }
      triggerLessonConfetti();
    }
  }
  return <section className="openapi-lab" aria-labelledby="openapi-lab-title">
    <header className="openapi-lab__intro">
      <h2 id="openapi-lab-title">Central de Auditoria OpenAPI</h2>
      <p>Inspecione o YAML e pratique as regras de governança. O linter é uma simulação didática das anotações do catálogo, não uma execução real do Spectral.</p>
    </header>
    <div className="openapi-lab__layout">
      <aside className="openapi-lab__catalog" aria-label="Catálogo de contratos">
        <h3>Índice de contratos ({matchingContracts.length})</h3>
        <label className="openapi-lab__search">
          <span className="visually-hidden">Buscar contrato por nome, squad ou resumo</span>
          <input type="search" value={query} onChange={(event) => changeQuery(event.target.value)} placeholder="Buscar contrato..." />
        </label>
        <p className="openapi-lab__count" aria-live="polite">
          Exibindo {visibleContracts.length} de {matchingContracts.length}
        </p>
        <div className="openapi-lab__list" role="group" aria-label="Selecionar contrato">
          {visibleContracts.map((item) => <button key={item.id} id={`openapi-contract-${item.id}`} type="button"
            className={`openapi-lab__contract${item.id === contract.id ? " openapi-lab__contract--active" : ""}`}
            aria-pressed={item.id === contract.id} onClick={() => selectContract(item.id)}>
            <strong>{item.title}</strong><span>{item.squad}</span>
            <span className={`approval-badge approval-badge--${audits[item.id] ? "approved" : "pending"}`}>{audits[item.id] ? "Auditado com Sucesso" : "Pendente"}</span>
          </button>)}
        </div>
        {matchingContracts.length === 0 && <p className="openapi-lab__empty" role="status">Nenhum contrato corresponde à busca.</p>}
        {visibleContracts.length < matchingContracts.length && (
          <Button type="button" variant="neutral" subtle onClick={showMoreContracts}>Mostrar mais contratos</Button>
        )}
      </aside>
      <div className="openapi-lab__work" hidden={matchingContracts.length === 0}>
        <div className="openapi-lab__toolbar">
          <div><h3>{contract.title}</h3><p>{contract.squad} · {contract.summary}</p></div>
          <Button type="button" variant="primary" onClick={runLinter}>Executar Linter Automático (Spectral)</Button>
        </div>
        {linterRun && <div className="openapi-lab__lint" role="status">
          <span>Erros: <strong>{lint.errors}</strong></span><span>Avisos: <strong>{lint.warnings}</strong></span>
          <span>Sucessos: <strong>{lint.successes}</strong></span><span>Conformidade: <strong>{lint.score}%</strong></span>
        </div>}
        <details
          className="openapi-detail"
          key={`contract-${contract.id}`}
          open={openYamlFor === contract.id}
          onToggle={(event) => setOpenYamlFor(event.currentTarget.open ? contract.id : null)}
        >
          <summary><FileCode2 size={16} aria-hidden="true" /> Ver contrato {contract.id}.openapi.yaml · OpenAPI {contract.version}</summary>
          {openYamlFor === contract.id && (
            <section className="governance-editor" aria-label={`Contrato OpenAPI de ${contract.title}`}>
              <AccessibleCodeBlock codeText={contract.yaml} label={`Contrato YAML ${contract.id}`}>
                <div className="openapi-yaml" role="region" tabIndex={0} aria-label={`Código YAML de ${contract.title}, com numeração de linhas`}>
                  {contract.yaml.replace(/\n$/, "").split("\n").map((line, index) => {
                    const findings = linterRun ? lint.findings.filter((item) => !item.compliant && item.line === index + 1) : [];
                    return <div key={index} className={`openapi-yaml__line${findings.length ? " openapi-yaml__line--error" : ""}`}>
                      <span className="openapi-yaml__number" aria-hidden="true">{index + 1}</span><code><YamlText line={line} /></code>
                      {findings.map((item) => <span className="openapi-yaml__finding" key={item.id}>{item.label}: {item.notes}</span>)}
                    </div>;
                  })}
                </div>
              </AccessibleCodeBlock>
            </section>
          )}
        </details>
        <details
          className="openapi-detail"
          key={`checklist-${contract.id}`}
          open={openChecklistFor === contract.id}
          onToggle={(event) => setOpenChecklistFor(event.currentTarget.open ? contract.id : null)}
        >
          <summary>Checklist de Governança (5 regras)</summary>
          {openChecklistFor === contract.id && <section className="governance-checklist" aria-labelledby="governance-checklist-title">
          <h2 id="governance-checklist-title">Checklist de Governança</h2>
          <p>Para cada regra, indique se o contrato atende ao requisito.</p>
          {GOVERNANCE_RULES.map((rule) => <fieldset className="governance-rule" key={rule.id}>
            <legend><strong>{rule.label}</strong> · {rule.question}</legend>
            <div className="governance-rule__choices">{[true, false].map((value) => <label key={String(value)}>
              <input type="radio" name={`rule-${rule.id}`} checked={answers[rule.id] === value}
                onChange={() => updateAuditForm({ answers: { ...answers, [rule.id]: value }, decision: null })} />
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
            <details className="openapi-lab__report">
              <summary>Visualizar laudo e sugestão YAML</summary>
              <AccessibleCodeBlock codeText={buildContractAuditReport(contract)} label="Laudo e sugestão YAML da auditoria">
                <pre tabIndex={0} aria-label="Laudo e sugestão YAML da auditoria">
                  {buildContractAuditReport(contract)}
                </pre>
              </AccessibleCodeBlock>
            </details>
          </div>}
          </section>}
        </details>
      </div>
    </div>
  </section>;
}
