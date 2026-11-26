import { useState } from "react";
import {
  API_REVIEW_CHECKS,
  API_STUDY_CASES,
  HTTP_HEADERS,
  HTTP_METHODS,
  HTTP_STATUSES,
} from "../../services/apiInterpretationGuide";
import ProgressBar from "../../components/ui/ProgressBar";
import {
  EMPTY_GATEWAY_DRAFT,
  evaluateGatewayDraft,
  GATEWAY_BREADCRUMBS,
  GATEWAY_FIELDS,
  GATEWAY_GROUPS,
  GATEWAY_SQUADS,
  GATEWAY_STEP_GUIDES,
  GATEWAY_STEPS,
  GATEWAY_VISIBILITIES,
} from "../../services/internalGovernanceGuide";
import type { GatewayDraft, GatewayField, GatewayFieldId } from "../../services/internalGovernanceGuide";

export function ApiInterpretationGuide() {
  return (
    <div className="api-guide">
      <section className="api-guide__intro">
        <h2>Como interpretar uma API</h2>
        <p>Uma API é um acordo: o cliente envia uma requisição e o serviço devolve uma resposta. Leia os exemplos fictícios abaixo como um roteiro para investigar esse acordo.</p>
        <div className="api-guide__anatomy">
          <div><strong>1. Método</strong><span>O que se deseja fazer, como consultar ou criar.</span></div>
          <div><strong>2. Endereço</strong><span>O caminho identifica o recurso; parâmetros após ? refinam a consulta.</span></div>
          <div><strong>3. Headers</strong><span>Metadados como formato, credencial e identificador de rastreio.</span></div>
          <div><strong>4. Corpo e resposta</strong><span>Dados enviados ou recebidos e o código HTTP que informa o resultado.</span></div>
        </div>
      </section>

      <section aria-labelledby="api-methods-title">
        <h2 id="api-methods-title">Métodos HTTP</h2>
        <p>Abra cada cartão para ver um exemplo. O método é o verbo da operação.</p>
        <div className="api-guide__grid">
          {HTTP_METHODS.map((item) => (
            <details className="api-guide__card" key={item.method}>
              <summary><span className={`api-method api-method--${item.method.toLowerCase()}`}>{item.method}</span> {item.description}</summary>
              <code className="api-guide__example">{item.example}</code>
            </details>
          ))}
        </div>
      </section>

      <section aria-labelledby="api-status-title">
        <h2 id="api-status-title">Códigos de resposta</h2>
        <p>O código ajuda a distinguir sucesso, erro na requisição e falha do serviço.</p>
        <div className="api-guide__grid">
          {HTTP_STATUSES.map((item) => (
            <details className="api-guide__card" key={item.code}>
              <summary><strong>{item.code} · {item.name}</strong></summary>
              <p>{item.description}</p>
            </details>
          ))}
        </div>
      </section>

      <section aria-labelledby="api-headers-title">
        <h2 id="api-headers-title">Headers: informações no envelope</h2>
        <div className="api-guide__grid">
          {HTTP_HEADERS.map((item) => (
            <article className="api-guide__card" key={item.name}>
              <h3>{item.name}</h3><p>{item.description}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="api-guide__intro" aria-labelledby="api-checks-title">
        <h2 id="api-checks-title">Guia anti-erros</h2>
        <p>Use esta lista para levantar dúvidas e compare com as políticas reais da sua equipe.</p>
        <ul>{API_REVIEW_CHECKS.map((check) => <li key={check}>{check}</li>)}</ul>
      </section>

      <section aria-labelledby="api-cases-title">
        <h2 id="api-cases-title">Casos de estudo comentados</h2>
        <div className="api-guide__cases">
          {API_STUDY_CASES.map((item) => (
            <article className="api-guide__case" key={item.level}>
              <span className="api-guide__level">{item.level}</span>
              <h3>{item.title}</h3>
              <p>{item.context}</p>
              <div className="api-guide__case-endpoint">
                <span className={`api-method api-method--${item.method.toLowerCase()}`}>{item.method}</span>
                <code>{item.endpoint}</code>
              </div>
              <div className="api-guide__exchange">
                <div className="api-guide__code"><h4>Requisição</h4><pre tabIndex={0}><code>{item.request}</code></pre></div>
                <div className="api-guide__code"><h4>Resposta</h4><pre tabIndex={0}><code>{item.response}</code></pre></div>
              </div>
              <h4>Como interpretar</h4>
              <ul>{item.interpretation.map((line) => <li key={line}>{line}</li>)}</ul>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}

function MockControl({ field }: { field: GatewayField }) {
  if (field.control === "textarea") {
    return <span className="gateway-mock__control gateway-mock__control--area">{field.placeholder}</span>;
  }
  if (field.control === "group") {
    return (
      <span className="gateway-mock__control gateway-mock__control--chips">
        {field.options?.map((option) => <span className="gateway-mock__chip" key={option}>{option}</span>)}
      </span>
    );
  }
  return (
    <span className={`gateway-mock__control${field.control === "select" ? " gateway-mock__control--select" : ""}`}>
      <span className={field.control === "text" ? "gateway-mock__placeholder" : undefined}>{field.placeholder}</span>
      {field.control === "select" && <span aria-hidden="true">▾</span>}
    </span>
  );
}

type GatewayMode = "consult" | "practice";
type GatewayStepId = 1 | 2 | 4;

const STATUS_LABELS = { empty: "Pendente", ok: "Conforme", warning: "Atenção", error: "Corrigir" } as const;

function PracticeControl({
  field, draft, onChange,
}: { field: GatewayField; draft: GatewayDraft; onChange: (patch: Partial<GatewayDraft>) => void }) {
  const id = `gateway-practice-${field.id}`;
  const describedBy = `${id}-feedback`;
  const common = { id, "aria-describedby": describedBy, className: "gateway-mock__input" };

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
        <span className="gateway-mock__pair" role="group" aria-label="Responsáveis">
          <select id={id} aria-describedby={describedBy} className="gateway-mock__input" aria-label="Group" value={draft.group}
            onChange={(event) => onChange({ group: event.target.value })}>
            <option value="">Group</option>
            {GATEWAY_GROUPS.map((group) => <option key={group} value={group}>{group}</option>)}
          </select>
          <select aria-describedby={describedBy} className="gateway-mock__input" aria-label="Grupo de Squad" value={draft.squad}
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

function StepPreview({ stepId }: { stepId: 2 | 4 }) {
  const guide = GATEWAY_STEP_GUIDES.find((item) => item.stepId === stepId);
  if (!guide) {
    return null;
  }
  return (
    <div className="gateway-step-preview">
      <h3>{guide.title}</h3>
      <p>{guide.intro}</p>
      <div className="gateway-step-preview__topics">
        {guide.topics.map((topic) => (
          <section key={topic.title}><h4>{topic.title}</h4><p>{topic.text}</p></section>
        ))}
      </div>
      <div className="api-guide__code"><h4>Exemplo ilustrativo</h4><pre tabIndex={0}><code>{guide.example}</code></pre></div>
      <div className="gateway-legend__content">
        <section className="gateway-legend__warning"><h4>⚠️ Erro comum que a Governança reprova</h4><p>{guide.commonMistake}</p></section>
        <section className="gateway-legend__rule"><h4>🛡️ Regra de ouro de segurança / boas práticas</h4><p>{guide.goldenRule}</p></section>
      </div>
    </div>
  );
}

export function InternalGovernanceGuide() {
  const [activeId, setActiveId] = useState<GatewayFieldId>(GATEWAY_FIELDS[0].id);
  const [mode, setMode] = useState<GatewayMode>("consult");
  const [step, setStep] = useState<GatewayStepId>(1);
  const [draft, setDraft] = useState<GatewayDraft>(EMPTY_GATEWAY_DRAFT);
  const evaluation = evaluateGatewayDraft(draft);
  const practicing = mode === "practice";

  function updateDraft(patch: Partial<GatewayDraft>) {
    setDraft((current) => ({ ...current, ...patch }));
  }

  return (
    <section className="api-guide" aria-labelledby="internal-guide-title">
      <div className="api-guide__intro">
        <h2 id="internal-guide-title">Plataforma Interna de Governança</h2>
        <p>
          Guia visual da tela <strong>Dashboard &gt; Apis &gt; Criar</strong>. A reprodução é ilustrativa e baseada na
          descrição da tela; os exemplos e as regras do simulador são didáticos e fictícios. Confirme opções e regras
          na ferramenta e nas políticas vigentes.
        </p>
        <div className="api-guide__navigation" role="group" aria-label="Modo do guia">
          {([
            ["consult", "Modo Consulta / Legenda"],
            ["practice", "Modo Praticar Preenchimento"],
          ] as const).map(([id, label]) => (
            <button key={id} type="button" className={`incident-filter__button${mode === id ? " incident-filter__button--active" : ""}`}
              aria-pressed={mode === id} onClick={() => setMode(id)}>
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="gateway-mock" aria-label="Reprodução ilustrativa da tela Criar API">
        <nav className="gateway-mock__breadcrumbs" aria-label="Breadcrumbs da ferramenta">
          {GATEWAY_BREADCRUMBS.map((crumb, index) => (
            <span key={crumb} className={index === GATEWAY_BREADCRUMBS.length - 1 ? "gateway-mock__crumb--current" : undefined}>
              {index > 0 && <span aria-hidden="true"> › </span>}
              {crumb}
            </span>
          ))}
        </nav>

        <div className="gateway-mock__body">
          <ol className="gateway-mock__steps" aria-label="Etapas da criação">
            {GATEWAY_STEPS.map((item) => {
              const explorable = item.id === 1 || item.id === 2 || item.id === 4;
              const active = item.id === step;
              const content = (
                <>
                  <span className="gateway-mock__step-number">{item.id}</span>
                  {item.label}
                </>
              );
              return (
                <li key={item.id} aria-current={active ? "step" : undefined}>
                  {explorable ? (
                    <button type="button" className={`gateway-mock__step${active ? " gateway-mock__step--active" : ""}`}
                      onClick={() => setStep(item.id as GatewayStepId)}>
                      {content}
                    </button>
                  ) : (
                    <span className="gateway-mock__step" title="Etapa não detalhada neste guia">{content}</span>
                  )}
                </li>
              );
            })}
          </ol>

          {step === 1 ? (
            <div className="gateway-mock__form">
              <h3>General Info</h3>
              <p className="gateway-mock__instruction">
                {practicing ? "Preencha os campos: a conformidade é avaliada em tempo real." : "Selecione um campo para ver sua legenda."}
              </p>

              {practicing && (
                <div className="gateway-compliance">
                  <strong>Conformidade com a Governança: {evaluation.percent}%</strong>
                  <ProgressBar value={evaluation.percent} label="Conformidade com a Governança" />
                  <span>{evaluation.compliantCount} de {GATEWAY_FIELDS.length} campos conformes</span>
                  <button type="button" className="incident-filter__clear" onClick={() => setDraft(EMPTY_GATEWAY_DRAFT)}>Reiniciar preenchimento</button>
                </div>
              )}

              {GATEWAY_FIELDS.map((field) => {
                const active = activeId === field.id;
                if (!practicing) {
                  return (
                    <button key={field.id} type="button" className={`gateway-mock__field${active ? " gateway-mock__field--active" : ""}`}
                      aria-pressed={active} onClick={() => setActiveId(field.id)}>
                      <span className="gateway-mock__label">
                        {field.label} <span className={`gateway-mock__badge${field.badge === "Obrigatório" ? " gateway-mock__badge--required" : ""}`}>{field.badge}</span>
                      </span>
                      <MockControl field={field} />
                      <span className="gateway-mock__hint">{field.hint}</span>
                    </button>
                  );
                }
                const result = evaluation.fields[field.id];
                return (
                  <div key={field.id} className={`gateway-mock__field gateway-mock__field--${result.status}${active ? " gateway-mock__field--active" : ""}`}
                    onFocus={() => setActiveId(field.id)}>
                    <label className="gateway-mock__label" htmlFor={`gateway-practice-${field.id}`}>
                      {field.label} <span className={`gateway-mock__badge${field.badge === "Obrigatório" ? " gateway-mock__badge--required" : ""}`}>{field.badge}</span>
                    </label>
                    <PracticeControl field={field} draft={draft} onChange={updateDraft} />
                    <div id={`gateway-practice-${field.id}-feedback`} className={`gateway-feedback gateway-feedback--${result.status}`} aria-live="polite">
                      <strong>{STATUS_LABELS[result.status]}</strong>
                      <ul>{result.messages.map((message) => <li key={message}>{message}</li>)}</ul>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="gateway-mock__form">
              <StepPreview stepId={step} />
            </div>
          )}
        </div>
      </div>

      {step === 1 && (
        <div className="gateway-legend" aria-label="Legenda dos campos">
          {GATEWAY_FIELDS.map((field, index) => {
            const open = activeId === field.id;
            return (
              <article className={`gateway-legend__card${open ? " gateway-legend__card--open" : ""}`} key={field.id}>
                <h3>
                  <button type="button" aria-expanded={open} aria-controls={open ? `gateway-legend-${field.id}` : undefined} onClick={() => setActiveId(field.id)}>
                    <span className="api-guide__number">{index + 1}</span> {field.label}
                  </button>
                </h3>
                {open && (
                  <div id={`gateway-legend-${field.id}`} className="gateway-legend__content">
                    <section><h4>O que é este campo?</h4><p>{field.whatIs}</p></section>
                    <section>
                      <h4>O que preencher na prática (exemplos Casas Bahia)</h4>
                      <ul>{field.practice.map((item) => <li key={item}>{item}</li>)}</ul>
                    </section>
                    <section className="gateway-legend__warning"><h4>⚠️ Erro comum que a Governança reprova</h4><p>{field.commonMistake}</p></section>
                    <section className="gateway-legend__rule"><h4>🛡️ Regra de ouro de segurança / boas práticas</h4><p>{field.goldenRule}</p></section>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
