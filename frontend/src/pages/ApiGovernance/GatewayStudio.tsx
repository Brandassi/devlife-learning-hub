import { useState } from "react";
import type { ReactNode } from "react";
import { Activity, ClipboardCheck, KeyRound, Layers, Server } from "lucide-react";
import AccessibleCodeBlock from "../../components/code/AccessibleCodeBlock";
import ProgressBar from "../../components/ui/ProgressBar";
import GatewayTrafficLab from "./GatewayTrafficLab";
import { recordEngineeringActivities } from "../../services/engineeringActivityService";
import {
  buildGatewayTechSheet,
  EMPTY_GATEWAY_DRAFT,
  evaluateGatewayDraft,
  GATEWAY_CONSUMER_APPS,
  GATEWAY_CREDENTIAL_TYPES,
  GATEWAY_FIELDS,
  GATEWAY_GROUPS,
  GATEWAY_MODULES,
  GATEWAY_SCOPE_SUGGESTIONS,
  GATEWAY_SQUADS,
  GATEWAY_STATUS_LABELS,
  GATEWAY_STEP_GUIDES,
  GATEWAY_VISIBILITIES,
  gatewayReviewStatus,
  SCOPE_PATTERN,
} from "../../services/internalGovernanceGuide";
import type {
  GatewayCredentialType,
  GatewayDraft,
  GatewayEvaluation,
  GatewayField,
  GatewayFieldResult,
  GatewayFieldStatus,
  GatewayModuleId,
  GatewayStepKey,
} from "../../services/internalGovernanceGuide";

type GatewayMode = "consult" | "practice";
type GatewayStepId = 1 | 2 | 3 | 4 | 5;

const STEP_INDICATOR_LABELS: Record<GatewayFieldStatus, string> = { empty: "Pendente", ok: "Conforme", warning: "Atenção", error: "Atenção" };
const STATUS_LABELS = GATEWAY_STATUS_LABELS;
const STEP_TITLES: Record<GatewayStepId, string> = {
  1: GATEWAY_MODULES[0].label,
  2: GATEWAY_MODULES[1].label,
  3: GATEWAY_MODULES[2].label,
  4: GATEWAY_MODULES[3].label,
  5: GATEWAY_MODULES[4].label,
};
const MODULE_ICONS = { identity: Layers, upstream: Server, traffic: Activity, security: KeyRound, review: ClipboardCheck };

function stepStatus(evaluation: GatewayEvaluation, step: GatewayStepId): GatewayFieldStatus {
  return step === 5 ? gatewayReviewStatus(evaluation) : evaluation.steps[step].status;
}

function StepFeedback({ id, result }: { id: string; result: GatewayFieldResult }) {
  return (
    <div id={id} className={`gateway-feedback gateway-feedback--${result.status}`} aria-live="polite">
      <strong>{STATUS_LABELS[result.status]}</strong>
      <ul>{result.messages.map((message) => <li key={message}>{message}</li>)}</ul>
    </div>
  );
}

type DraftPatch = (patch: Partial<GatewayDraft>) => void;

function numberFrom(value: string): number {
  return value === "" ? 0 : Number(value);
}

function UpstreamStep({ draft, result, onChange }: { draft: GatewayDraft; result: GatewayFieldResult; onChange: DraftPatch }) {
  const feedbackId = "gateway-practice-upstream-feedback";
  return (
    <>
      <div className={`gateway-editor__field gateway-editor__field--${result.status}`}>
        <label className="gateway-editor__label" htmlFor="gateway-upstream-url">
          URL do upstream <span className="gateway-editor__badge gateway-editor__badge--required">Obrigatório</span>
        </label>
        <input id="gateway-upstream-url" className="gateway-editor__input" type="text" value={draft.upstreamUrl} autoComplete="off" spellCheck={false}
          placeholder="http://ms-checkout-pedidos.checkout.svc.cluster.local:8080" aria-describedby={feedbackId}
          onChange={(event) => onChange({ upstreamUrl: event.target.value })} />
        <span className="gateway-editor__hint">Use o endereço interno do cluster, terminado em .svc.cluster.local.</span>
      </div>
      <div className="gateway-editor__row">
        <div className="gateway-editor__field">
          <label className="gateway-editor__label" htmlFor="gateway-upstream-timeout">Timeout <span className="gateway-editor__badge">Recomendado ≤ 3000 ms</span></label>
          <span className="gateway-editor__unit-input">
            <input id="gateway-upstream-timeout" className="gateway-editor__input" type="number" min={0} step={100} inputMode="numeric"
              value={draft.timeoutMs} aria-describedby={feedbackId} onChange={(event) => onChange({ timeoutMs: numberFrom(event.target.value) })} />
            <span className="gateway-editor__unit" aria-hidden="true">ms</span>
          </span>
        </div>
        <div className="gateway-editor__field">
          <label className="gateway-editor__label" htmlFor="gateway-upstream-retry">Tentativas de retry <span className="gateway-editor__badge">Máximo 2</span></label>
          <span className="gateway-editor__unit-input">
            <input id="gateway-upstream-retry" className="gateway-editor__input" type="number" min={0} step={1} inputMode="numeric"
              value={draft.retryAttempts} aria-describedby={feedbackId} onChange={(event) => onChange({ retryAttempts: numberFrom(event.target.value) })} />
            <span className="gateway-editor__unit" aria-hidden="true">x</span>
          </span>
        </div>
      </div>
      <div className="gateway-editor__field">
        <label className="gateway-editor__label" htmlFor="gateway-upstream-health">Healthcheck <span className="gateway-editor__badge">Recomendado</span></label>
        <input id="gateway-upstream-health" className="gateway-editor__input" type="text" value={draft.healthcheckPath} autoComplete="off" spellCheck={false}
          placeholder="/actuator/health" aria-describedby={feedbackId} onChange={(event) => onChange({ healthcheckPath: event.target.value })} />
      </div>
      <StepFeedback id={feedbackId} result={result} />
    </>
  );
}

function toggleItem(list: readonly string[], item: string): string[] {
  return list.includes(item) ? list.filter((entry) => entry !== item) : [...list, item];
}

function AppStep({ draft, result, onChange }: { draft: GatewayDraft; result: GatewayFieldResult; onChange: DraftPatch }) {
  const feedbackId = "gateway-practice-app-feedback";
  return (
    <>
      <fieldset className={`gateway-editor__field gateway-editor__field--${result.status} gateway-editor__fieldset`}>
        <legend className="gateway-editor__label">Aplicações consumidoras <span className="gateway-editor__badge gateway-editor__badge--required">Obrigatório</span></legend>
        <div className="gateway-chip-options">
          {GATEWAY_CONSUMER_APPS.map((app) => {
            const selected = draft.consumerApps.includes(app);
            return (
              <label key={app} className={`gateway-chip-option${selected ? " gateway-chip-option--selected" : ""}`}>
                <input type="checkbox" checked={selected} aria-describedby={feedbackId}
                  onChange={() => onChange({ consumerApps: toggleItem(draft.consumerApps, app) })} />
                {app}
              </label>
            );
          })}
        </div>
        <span className="gateway-editor__hint">Marque somente quem realmente vai chamar a API.</span>
      </fieldset>
      <div className="gateway-editor__field">
        <label className="gateway-editor__label" htmlFor="gateway-app-rpm">Cota (rate limit) <span className="gateway-editor__badge">Ex.: 300</span></label>
        <span className="gateway-editor__unit-input">
          <input id="gateway-app-rpm" className="gateway-editor__input" type="number" min={0} step={50} inputMode="numeric" placeholder="300"
            value={draft.rateLimitRpm || ""} aria-describedby={feedbackId} onChange={(event) => onChange({ rateLimitRpm: numberFrom(event.target.value) })} />
          <span className="gateway-editor__unit" aria-hidden="true">RPM</span>
        </span>
      </div>
      <StepFeedback id={feedbackId} result={result} />
    </>
  );
}

function CredentialStep({ draft, result, onChange }: { draft: GatewayDraft; result: GatewayFieldResult; onChange: DraftPatch }) {
  const feedbackId = "gateway-practice-credential-feedback";
  const [customScope, setCustomScope] = useState("");
  const suggestions = GATEWAY_SCOPE_SUGGESTIONS.filter((scope) => !draft.scopes.includes(scope));

  function addScope(scope: string) {
    const value = scope.trim();
    if (value !== "" && !draft.scopes.includes(value)) {
      onChange({ scopes: [...draft.scopes, value] });
    }
    setCustomScope("");
  }

  return (
    <>
      <div className={`gateway-editor__field gateway-editor__field--${result.status}`}>
        <label className="gateway-editor__label" htmlFor="gateway-credential-type">Tipo de credencial <span className="gateway-editor__badge gateway-editor__badge--required">Obrigatório</span></label>
        <select id="gateway-credential-type" className="gateway-editor__input" value={draft.credentialType} aria-describedby={feedbackId}
          onChange={(event) => onChange({ credentialType: event.target.value as GatewayCredentialType })}>
          <option value="">Selecione</option>
          {GATEWAY_CREDENTIAL_TYPES.map((type) => <option key={type} value={type}>{type}</option>)}
        </select>
      </div>
      <div className="gateway-editor__field">
        <span className="gateway-editor__label" id="gateway-scopes-label">Escopos <span className="gateway-editor__badge">acao:recurso</span></span>
        <ul className="gateway-tags" aria-labelledby="gateway-scopes-label">
          {draft.scopes.length === 0 && <li className="gateway-editor__hint">Nenhum escopo selecionado.</li>}
          {draft.scopes.map((scope) => (
            <li key={scope} className={`gateway-tag${SCOPE_PATTERN.test(scope) ? "" : " gateway-tag--invalid"}`}>
              <code>{scope}</code>
              <button type="button" aria-label={`Remover escopo ${scope}`} onClick={() => onChange({ scopes: draft.scopes.filter((item) => item !== scope) })}>×</button>
            </li>
          ))}
        </ul>
        {suggestions.length > 0 && (
          <div className="gateway-chip-options" role="group" aria-label="Escopos sugeridos">
            {suggestions.map((scope) => (
              <button key={scope} type="button" className="gateway-chip-option" onClick={() => addScope(scope)}>+ {scope}</button>
            ))}
          </div>
        )}
        <div className="gateway-scope-add">
          <input className="gateway-editor__input" type="text" value={customScope} autoComplete="off" spellCheck={false} placeholder="escopo personalizado, ex.: read:pedidos"
            aria-label="Adicionar escopo personalizado" aria-describedby={feedbackId} onChange={(event) => setCustomScope(event.target.value)}
            onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); addScope(customScope); } }} />
          <button type="button" className="incident-filter__button" onClick={() => addScope(customScope)}>Adicionar</button>
        </div>
      </div>
      <StepFeedback id={feedbackId} result={result} />
    </>
  );
}

function ReviewStep({ draft, evaluation }: { draft: GatewayDraft; evaluation: GatewayEvaluation }) {
  const [copyState, setCopyState] = useState<"idle" | "copied" | "error">("idle");
  const text = (value: string) => (value.trim() === "" ? <em>Não informado</em> : value);
  const list = (values: readonly string[]) => (values.length === 0 ? <em>Não informado</em> : values.join(", "));
  const sections: { key: GatewayStepKey; rows: [string, ReactNode][] }[] = [
    {
      key: 1,
      rows: [
        ["Nome", text(draft.name)], ["Descrição", text(draft.description)], ["Escopo", text(draft.scope)], ["Fluxo", text(draft.flow)],
        ["Group", text(draft.group)], ["Squad", text(draft.squad)], ["Visibilidade", text(draft.visibility)],
      ],
    },
    {
      key: 2,
      rows: [
        ["URL", text(draft.upstreamUrl)], ["Timeout", `${draft.timeoutMs} ms`], ["Retry", `${draft.retryAttempts} tentativa(s)`], ["Healthcheck", text(draft.healthcheckPath)],
      ],
    },
    { key: 3, rows: [["Consumidores", list(draft.consumerApps)], ["Cota", draft.rateLimitRpm > 0 ? `${draft.rateLimitRpm} RPM` : <em>Não informado</em>]] },
    { key: 4, rows: [["Tipo", text(draft.credentialType)], ["Escopos", list(draft.scopes)]] },
  ];

  async function copySheet() {
    try {
      if (typeof navigator === "undefined" || !navigator.clipboard?.writeText) {
        throw new Error("clipboard indisponível");
      }
      await navigator.clipboard.writeText(buildGatewayTechSheet(draft));
      recordEngineeringActivities(gatewayReviewStatus(evaluation) === "ok" ? ["studio.sheet", "studio.review"] : ["studio.sheet"]);
      setCopyState("copied");
      window.setTimeout(() => setCopyState("idle"), 2500);
    } catch {
      setCopyState("error");
    }
  }

  return (
    <div className="gateway-spec-sheet">
      <div className={`gateway-spec-sheet__summary gateway-spec-sheet__summary--${gatewayReviewStatus(evaluation)}`}>
        <strong>Resultado da revisão: {STATUS_LABELS[gatewayReviewStatus(evaluation)]}</strong>
        <span>Conformidade global: {evaluation.percent}%</span>
        <span>{gatewayReviewStatus(evaluation) === "ok" ? "Tudo conforme: pronta para enviar à aprovação." : "Revise as etapas sinalizadas antes de publicar."}</span>
      </div>
      <div className="gateway-spec-sheet__grid">
        {sections.map(({ key, rows }) => {
          const step = evaluation.steps[key];
          return (
            <section key={key} className={`gateway-spec-sheet__card gateway-spec-sheet__card--${step.status}`} aria-label={`Resumo do módulo ${STEP_TITLES[key]}`}>
              <header>
                <h4>{key}. {STEP_TITLES[key]}</h4>
                <span className={`gateway-seal gateway-seal--${step.status}`}>{STATUS_LABELS[step.status]}</span>
              </header>
              <dl>
                {rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
              </dl>
              {step.status !== "ok" && <ul className="gateway-spec-sheet__notes">{step.messages.slice(0, 3).map((message) => <li key={message}>{message}</li>)}</ul>}
            </section>
          );
        })}
      </div>
      <div className="gateway-spec-sheet__actions">
        <button type="button" className="incident-filter__button incident-filter__button--active" onClick={() => void copySheet()}>
          Copiar Ficha Técnica da API
        </button>
        <span role="status" aria-live="polite" className="gateway-spec-sheet__copy-state">
          {copyState === "copied" && "Ficha técnica copiada."}
          {copyState === "error" && "Não foi possível copiar. Tente novamente em um navegador com acesso à área de transferência."}
        </span>
      </div>
    </div>
  );
}

function PracticeControl({
  field, draft, onChange,
}: { field: GatewayField; draft: GatewayDraft; onChange: (patch: Partial<GatewayDraft>) => void }) {
  const id = `gateway-practice-${field.id}`;
  const describedBy = `${id}-feedback`;
  const common = { id, "aria-describedby": describedBy, className: "gateway-editor__input" };

  switch (field.id) {
    case "name":
      return <input {...common} type="text" value={draft.name} placeholder={field.placeholder} autoComplete="off" spellCheck={false}
        onChange={(event) => onChange({ name: event.target.value })} />;
    case "description":
      return <textarea {...common} rows={3} value={draft.description} placeholder={field.placeholder}
        onChange={(event) => onChange({ description: event.target.value })} />;
    case "scope":
      return (
        <select {...common} value={draft.scope} onChange={(event) => onChange({ scope: event.target.value })}>
          <option value="">Selecione</option>
          <option value="Interno">Interno</option>
          <option value="Externo">Externo</option>
        </select>
      );
    case "flow":
      return (
        <select {...common} value={draft.flow} onChange={(event) => onChange({ flow: event.target.value })}>
          <option value="">Selecione</option>
          <option value="Proxy">Proxy</option>
          <option value="Orquestração">Orquestração</option>
        </select>
      );
    case "owners":
      return (
        <span className="gateway-editor__pair" role="group" aria-label="Responsáveis">
          <select id={id} aria-describedby={describedBy} className="gateway-editor__input" aria-label="Group" value={draft.group}
            onChange={(event) => onChange({ group: event.target.value })}>
            <option value="">Group</option>
            {GATEWAY_GROUPS.map((group) => <option key={group} value={group}>{group}</option>)}
          </select>
          <select aria-describedby={describedBy} className="gateway-editor__input" aria-label="Grupo de Squad" value={draft.squad}
            onChange={(event) => onChange({ squad: event.target.value })}>
            <option value="">Grupo de Squad</option>
            {GATEWAY_SQUADS.map((squad) => <option key={squad} value={squad}>{squad}</option>)}
          </select>
        </span>
      );
    case "visibility":
      return (
        <select {...common} value={draft.visibility} onChange={(event) => onChange({ visibility: event.target.value })}>
          <option value="">Selecione</option>
          {GATEWAY_VISIBILITIES.map((visibility) => <option key={visibility} value={visibility}>{visibility}</option>)}
        </select>
      );
  }
}

function StudyModule({ stepId }: { stepId: GatewayStepId }) {
  const guide = GATEWAY_STEP_GUIDES[stepId - 1];
  return (
    <div className="gateway-study">
      <h3>{guide.title}</h3>
      <div className="gateway-study__grid">
        <section><h4>Por que essa regra existe?</h4><p>{guide.intro}</p></section>
        <section><h4>Risco em produção se ignorar</h4><p>{guide.commonMistake}</p></section>
        <section><h4>Padrão recomendado pela engenharia</h4><p>{guide.goldenRule}</p></section>
      </div>
      <div className="gateway-study__topics">
        {guide.topics.map((topic) => <section key={topic.title}><h4>{topic.title}</h4><p>{topic.text}</p></section>)}
      </div>
      <div className="api-guide__code">
        <h4>Exemplo ilustrativo</h4>
        <AccessibleCodeBlock codeText={guide.example} label="Exemplo ilustrativo de configuração do gateway">
          <pre tabIndex={0} aria-label="Exemplo ilustrativo de configuração do gateway"><code>{guide.example}</code></pre>
        </AccessibleCodeBlock>
      </div>
      {stepId === 1 && (
        <div className="gateway-study__fields">
          <h4>Referência dos campos de identidade</h4>
          {GATEWAY_FIELDS.map((field) => (
            <details key={field.id}>
              <summary>{field.label}</summary>
              <p>{field.whatIs}</p>
              <p>{field.hint}</p>
              <p>Exemplo: {field.placeholder}</p>
              <h5>Na prática</h5>
              <ul>{field.practice.map((item) => <li key={item}>{item}</li>)}</ul>
              <h5>Erro comum</h5><p>{field.commonMistake}</p>
              <h5>Regra de ouro</h5><p>{field.goldenRule}</p>
            </details>
          ))}
        </div>
      )}
    </div>
  );
}

export function GatewayStudio() {
  const [mode, setMode] = useState<GatewayMode>("consult");
  const [activeId, setActiveId] = useState<GatewayModuleId>("identity");
  const [draft, setDraft] = useState<GatewayDraft>(EMPTY_GATEWAY_DRAFT);
  const [activityError, setActivityError] = useState("");
  const evaluation = evaluateGatewayDraft(draft);
  const activeModule = GATEWAY_MODULES.find((item) => item.id === activeId) ?? GATEWAY_MODULES[0];
  const step = activeModule.number;
  const practicing = mode === "practice";
  const compliantSteps = Object.values(evaluation.steps).filter((item) => item.status === "ok").length;

  function updateDraft(patch: Partial<GatewayDraft>) {
    const next = { ...draft, ...patch };
    setDraft(next);
    const steps = evaluateGatewayDraft(next).steps;
    const ids = ([1, 2, 3, 4] as const).filter((number) => steps[number].status === "ok").map((number) => `module.${number}`);
    if (ids.length > 0) {
      try {
        recordEngineeringActivities(ids);
        setActivityError("");
      } catch (error) {
        console.error("[devlife] Falha ao registrar módulos do Gateway:", error);
        setActivityError("Não foi possível registrar o progresso dos módulos neste navegador.");
      }
    }
  }

  return (
    <section className="gateway-studio" aria-labelledby="gateway-studio-title">
      <header className="gateway-studio__header">
        <div>
          <span className="gateway-studio__eyebrow">DEVLIFE / LAB DE ENGENHARIA</span>
          <h2 id="gateway-studio-title">Estúdio de Configuração de Gateway</h2>
          <p>Projete uma API em cinco módulos, explore decisões de arquitetura e avalie a governança em tempo real. Este laboratório é didático; confirme as políticas vigentes antes de publicar.</p>
          <div className="gateway-studio__modes" role="group" aria-label="Modo do estúdio">
            {([
              ["consult", "Modo Estudo / Boas Práticas"],
              ["practice", "Modo Praticar Pipeline"],
            ] as const).map(([id, label]) => (
              <button key={id} type="button" className={`gateway-studio__mode${mode === id ? " gateway-studio__mode--active" : ""}`}
                aria-pressed={mode === id} onClick={() => setMode(id)}>{label}</button>
            ))}
          </div>
        </div>
        <div className="gateway-studio__score">
          <span>CONFORMIDADE GLOBAL</span>
          <strong>{evaluation.percent}<small>%</small></strong>
          <ProgressBar value={evaluation.percent} label="Conformidade com a Governança" />
          <span>{compliantSteps} de 4 módulos de dados conformes</span>
          <button type="button" className="incident-filter__clear" onClick={() => setDraft(EMPTY_GATEWAY_DRAFT)}>Reiniciar preenchimento</button>
        </div>
      </header>
      {activityError && <p role="alert">{activityError}</p>}

      <nav aria-label="Módulos de configuração de Gateway">
        <div className="gateway-studio__pipeline-heading"><h3>Pipeline de engenharia</h3><span>Selecione um módulo para explorar</span></div>
        <div className="gateway-pipeline-grid">
          {GATEWAY_MODULES.map((item) => {
            const Icon = MODULE_ICONS[item.id];
            const status = stepStatus(evaluation, item.number);
            return (
              <button key={item.id} type="button" className={`gateway-module-card${item.id === activeId ? " gateway-module-card--active" : ""}`}
                aria-current={item.id === activeId ? "step" : undefined} onClick={() => setActiveId(item.id)}>
                <span className="gateway-module-card__top"><Icon size={21} aria-hidden="true" /><span>0{item.number}</span></span>
                <strong>{item.label}</strong>
                <span className={`gateway-step-status gateway-step-status--${status}`}>{STEP_INDICATOR_LABELS[status]}</span>
              </button>
            );
          })}
        </div>
      </nav>

      <section className="gateway-editor-pane" aria-labelledby="gateway-module-title">
        <header className="gateway-editor-pane__header">
          <span>MÓDULO 0{step} / {practicing ? "CONFIGURAÇÃO" : "BASE DE CONHECIMENTO"}</span>
          <h3 id="gateway-module-title">{activeModule.label}</h3>
          <p>{practicing ? step === 5 ? "Revise as decisões técnicas e copie a ficha." : "Configure o módulo e acompanhe os resultados da validação." : "Entenda o contexto, os riscos e os padrões recomendados."}</p>
        </header>
        {practicing ? (
          <div className="gateway-editor__form">
            {step === 1 && GATEWAY_FIELDS.map((field) => {
              const result = evaluation.fields[field.id];
              return (
                <div key={field.id} className={`gateway-editor__field gateway-editor__field--${result.status}`}>
                  <label className="gateway-editor__label" htmlFor={`gateway-practice-${field.id}`}>
                    {field.label} <span className={`gateway-editor__badge${field.badge === "Obrigatório" ? " gateway-editor__badge--required" : ""}`}>{field.badge}</span>
                  </label>
                  <PracticeControl field={field} draft={draft} onChange={updateDraft} />
                  <StepFeedback id={`gateway-practice-${field.id}-feedback`} result={result} />
                </div>
              );
            })}
            {step === 2 && <UpstreamStep draft={draft} result={evaluation.steps[2]} onChange={updateDraft} />}
            {step === 3 && <><AppStep draft={draft} result={evaluation.steps[3]} onChange={updateDraft} /><GatewayTrafficLab draft={draft} /></>}
            {step === 4 && <CredentialStep draft={draft} result={evaluation.steps[4]} onChange={updateDraft} />}
            {step === 5 && <ReviewStep draft={draft} evaluation={evaluation} />}
          </div>
        ) : <StudyModule stepId={step} />}
        <div className="gateway-wizard__footer">
          <button type="button" className="incident-filter__button" disabled={step === 1} onClick={() => setActiveId(GATEWAY_MODULES[step - 2].id)}>← Módulo anterior</button>
          <span className="gateway-wizard__position">Módulo {step} de {GATEWAY_MODULES.length}</span>
          <button type="button" className="incident-filter__button incident-filter__button--active" disabled={step === 5}
            onClick={() => { const next = GATEWAY_MODULES.find((item) => item.number === step + 1); if (next) setActiveId(next.id); }}>Próximo módulo →</button>
        </div>
      </section>
    </section>
  );
}
