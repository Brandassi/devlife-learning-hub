import { CheckCircle2, FileCode2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import AccessibleCodeBlock from "../../components/code/AccessibleCodeBlock";
import Button from "../../components/ui/Button";
import { triggerLessonConfetti } from "../../services/celebrationService";
import {
  API_GOVERNANCE_CONTRACTS, buildContractAuditReport, evaluateGovernanceAudit, GOVERNANCE_AUDITS_STORAGE_KEY,
  GOVERNANCE_RULES, OPENAPI_AUDIT_HISTORY_KEY, auditOpenApiSource, lintGovernanceContract,
  loadAuditedContracts, loadOpenApiAuditHistory, recordOpenApiAuditHistory, recordSuccessfulAudit,
  subscribeToAuditedContracts, syncAuditedContracts,
} from "../../services/apiGovernanceService";
import type {
  GovernanceAnswers, GovernanceDecision, OpenApiAuditResult, StoredContractAudit, StoredOpenApiAudit,
} from "../../services/apiGovernanceService";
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

function auditLevelLabel(level: string): string {
  if (level === "error") return "Erro";
  if (level === "warning") return "Aviso";
  return "Boa prática";
}

function countLabel(count: number, singular: string, plural: string): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

function auditCountSummary(errors: number, warnings: number): string {
  return `${countLabel(errors, "erro", "erros")} · ${countLabel(warnings, "aviso", "avisos")}`;
}

function auditHistoryStatusLabel(audit: StoredOpenApiAudit): string {
  if (audit.status === "invalid-syntax") return "Sintaxe inválida";
  if (audit.status === "invalid-contract") return "Contrato incompleto";
  return audit.score === 100 ? "100% aprovado" : `${audit.score}% conforme`;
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
  const [customSource, setCustomSource] = useState("");
  const [customResult, setCustomResult] = useState<OpenApiAuditResult | null>(null);
  const [customHistory, setCustomHistory] = useState(loadOpenApiAuditHistory);
  const [customSaveError, setCustomSaveError] = useState("");
  const customResultRef = useRef<HTMLDivElement>(null);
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
    void syncAuditedContracts();
    const refresh = () => setAudits(loadAuditedContracts());
    const refreshCustomHistory = () => setCustomHistory(loadOpenApiAuditHistory());
    const unsubscribe = subscribeToAuditedContracts(refresh);
    const storage = (event: StorageEvent) => {
      if (event.key === GOVERNANCE_AUDITS_STORAGE_KEY || event.key === null) refresh();
      if (event.key === OPENAPI_AUDIT_HISTORY_KEY || event.key === null) refreshCustomHistory();
    };
    window.addEventListener("storage", storage);
    return () => { unsubscribe(); window.removeEventListener("storage", storage); };
  }, []);

  useEffect(() => {
    if (customResult) customResultRef.current?.focus();
  }, [customResult]);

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
  function runCustomAudit() {
    const result = auditOpenApiSource(customSource);
    setCustomResult(result);
    setCustomSaveError("");
    if (result.status === "empty") return;
    try {
      recordOpenApiAuditHistory(result);
      setCustomHistory(loadOpenApiAuditHistory());
    } catch (error) {
      console.error("[devlife] Falha ao salvar o histórico da auditoria OpenAPI:", error);
      setCustomSaveError("A auditoria foi executada, mas não foi possível salvar o histórico neste navegador.");
    }
  }
  function loadExample() {
    setCustomSource(contract.yaml);
    setCustomResult(null);
    setCustomSaveError("");
  }
  function resetCustomAudit() {
    setCustomSource("");
    setCustomResult(null);
    setCustomSaveError("");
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
      <p>Cole um contrato OpenAPI em YAML ou JSON para verificar sintaxe e governança. O catálogo abaixo mantém a prática guiada por regras.</p>
    </header>
    <section className="openapi-lab__custom" aria-labelledby="openapi-custom-title">
      <div>
        <h3 id="openapi-custom-title">Auditar um contrato</h3>
        <p id="openapi-custom-help">O contrato colado é analisado neste navegador e não é enviado ao servidor nem guardado no histórico.</p>
      </div>
      <label className="openapi-lab__source-label" htmlFor="openapi-custom-source">Contrato OpenAPI (YAML ou JSON)</label>
      <textarea
        id="openapi-custom-source"
        className="openapi-lab__source"
        value={customSource}
        onChange={(event) => { setCustomSource(event.target.value); setCustomResult(null); setCustomSaveError(""); }}
        placeholder={'openapi: "3.1.0"\ninfo:\n  title: Minha API\n  version: "1.0.0"\npaths: {}'}
        rows={12}
        spellCheck={false}
        aria-describedby="openapi-custom-help"
      />
      <div className="openapi-lab__custom-actions">
        <Button type="button" variant="neutral" onClick={loadExample}>Carregar exemplo</Button>
        <Button type="button" variant="neutral" onClick={resetCustomAudit}>Limpar</Button>
        <Button type="button" variant="primary" onClick={runCustomAudit}>Auditar contrato</Button>
      </div>
      {customSaveError && <p className="openapi-lab__save-error" role="alert">{customSaveError}</p>}
      {customResult && <div
        ref={customResultRef}
        className="openapi-audit-result"
        role="status"
        tabIndex={-1}
        aria-labelledby="openapi-result-title"
      >
        <h4 id="openapi-result-title">
          {customResult.status === "empty"
            ? "Contrato vazio"
            : customResult.status === "audited" && customResult.score === 100
              ? "Contrato 100% aprovado"
              : customResult.status === "audited"
                ? "Auditoria concluída"
                : customResult.status === "invalid-syntax"
                  ? "Sintaxe inválida"
                  : "Contrato OpenAPI incompleto"}
        </h4>
        {customResult.status === "empty" ? <p>{customResult.message}</p> : <>
          <p>{customResult.title} · {customResult.score}% de conformidade · {auditCountSummary(customResult.errors, customResult.warnings)} · {countLabel(customResult.successes, "boa prática", "boas práticas")}.</p>
          {customResult.message && customResult.status !== "audited" && <p className="openapi-audit-result__message">{customResult.message}</p>}
          <ul className="openapi-audit-findings">
            {customResult.findings.map((finding) => <li className="openapi-audit-finding" key={finding.id}>
              <span className={`openapi-audit-finding__level openapi-audit-finding__level--${finding.level}`}>{auditLevelLabel(finding.level)}</span>
              <strong>{finding.title}</strong>
              <p><strong>O que:</strong> {finding.what}</p>
              <p><strong>Por que importa:</strong> {finding.why}</p>
              <p><strong>Como corrigir:</strong> {finding.how}</p>
              {finding.example && <pre tabIndex={0} aria-label={`Exemplo de correção: ${finding.title}`}><code>{finding.example}</code></pre>}
            </li>)}
          </ul>
        </>}
      </div>}
      <section className="openapi-audit-history" aria-labelledby="openapi-history-title">
        <h4 id="openapi-history-title">Histórico recente</h4>
        <p>Até 20 resultados neste navegador, separados por conta. O conteúdo dos contratos não é armazenado.</p>
        {customHistory.length === 0
          ? <p role="status">Nenhuma auditoria de contrato colado ainda.</p>
          : <ol>{customHistory.map((item, index) => <li key={`${item.auditedAt}-${index}`}>
            <strong>{item.contractTitle}</strong>
            <span>{auditHistoryStatusLabel(item)} · {auditCountSummary(item.errors, item.warnings)}</span>
            <time dateTime={item.auditedAt}>{new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" }).format(new Date(item.auditedAt))}</time>
          </li>)}</ol>}
      </section>
    </section>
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
