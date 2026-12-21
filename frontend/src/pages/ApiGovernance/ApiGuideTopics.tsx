import { Check, Code2, FileCheck2, Gauge, ShieldAlert, X } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useRef, useState } from "react";
import type { KeyboardEvent, ReactElement } from "react";
import AccessibleCodeBlock from "../../components/code/AccessibleCodeBlock";
import {
  API_GUIDE_TOPICS,
  DEFAULT_API_GUIDE_TOPIC,
  HTTP_HEADERS,
  HTTP_METHODS,
  HTTP_STATUS_CONTRASTS,
  HTTP_STATUS_FAMILIES,
  RFC_7807_PROBLEM_DETAILS,
  selectApiGuideTopic,
} from "../../services/apiInterpretationGuide";
import type { ApiGuideTopicId } from "../../services/apiInterpretationGuide";

const TOPIC_ICONS: Record<ApiGuideTopicId, LucideIcon> = {
  "http-methods": Code2,
  "http-status-codes": Gauge,
  "http-headers": FileCheck2,
  "rfc-7807": ShieldAlert,
};

const tabId = (id: ApiGuideTopicId) => `api-guide-tab-${id}`;
const panelId = (id: ApiGuideTopicId) => `api-guide-panel-${id}`;
const titleId = (id: ApiGuideTopicId) => `api-guide-tab-title-${id}`;

function MethodsDetail() {
  return (
    <>
      <p>Cada verbo diz ao serviço o que fazer com o recurso. Pense na ficha de atendimento de uma loja: ler, entregar uma nova, trocar, corrigir uma linha ou arquivar.</p>
      <div className="api-guide-table-wrap">
        <table className="api-guide-table">
          <caption className="visually-hidden">Verbos HTTP, o que fazem, a analogia da ficha de atendimento, idempotência e exemplo</caption>
          <thead>
            <tr>
              <th scope="col">Verbo</th>
              <th scope="col">Ação no sistema</th>
              <th scope="col">Ficha de atendimento</th>
              <th scope="col">Idempotente?</th>
              <th scope="col">Exemplo Casas Bahia</th>
            </tr>
          </thead>
          <tbody>
            {HTTP_METHODS.map((item) => (
              <tr key={item.method}>
                <th scope="row" data-label="Verbo"><span className={`api-method api-method--${item.method.toLowerCase()}`}>{item.method}</span></th>
                <td data-label="Ação no sistema">{item.action}</td>
                <td data-label="Ficha de atendimento">{item.analogy}</td>
                <td data-label="Idempotente?">
                  <span className={`api-guide-flag api-guide-flag--${item.idempotent ? "yes" : "no"}`}>
                    {item.idempotent ? <Check size={13} aria-hidden="true" /> : <X size={13} aria-hidden="true" />}
                    {item.idempotent ? "Sim" : item.method === "PATCH" ? "Não por padrão" : "Não"}
                  </span>
                  <small>{item.idempotencyNote}</small>
                </td>
                <td data-label="Exemplo Casas Bahia"><code>{item.example}</code></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="api-guide-note"><strong>Idempotente</strong> significa que repetir a mesma chamada deixa o sistema no mesmo estado de chamá-la uma vez. É o que torna seguro tentar de novo quando a resposta se perde.</p>
    </>
  );
}

function StatusDetail() {
  return (
    <>
      <p>O primeiro dígito conta quem precisa agir. Comece sempre por ele antes de ler o número inteiro.</p>
      <div className="api-guide-families">
        {HTTP_STATUS_FAMILIES.map((family) => (
          <section className={`api-guide-family api-guide-family--${family.id}`} key={family.id} aria-labelledby={`api-guide-family-${family.id}`}>
            <h3 id={`api-guide-family-${family.id}`}><span className="api-guide-family__badge">{family.id}</span> {family.title}</h3>
            <p>{family.summary}</p>
            <p className="api-guide-family__who">{family.whoActs}</p>
            <ul>
              {family.codes.map((item) => (
                <li key={item.code}><strong>{item.code} · {item.name}</strong><span>{item.description}</span></li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      <h3 className="api-guide-detail__subtitle">Pares que mais confundem</h3>
      <div className="api-guide-contrasts">
        {HTTP_STATUS_CONTRASTS.map((item) => (
          <article className="api-guide-contrast" key={item.id}>
            <h4>{item.title}</h4>
            <div className="api-guide-contrast__pair">
              {[item.left, item.right].map((side) => (
                <div key={side.code}>
                  <strong>{side.code} · {side.label}</strong>
                  <span>{side.text}</span>
                </div>
              ))}
            </div>
            <p className="api-guide-note">{item.tip}</p>
          </article>
        ))}
      </div>
    </>
  );
}

function HeadersDetail() {
  return (
    <>
      <p>Headers são metadados na frente da chamada. O API Gateway lê estes cinco antes de entregar a requisição ao serviço.</p>
      <div className="api-guide-headers">
        {HTTP_HEADERS.map((item) => (
          <article className="api-guide-header" key={item.name}>
            <h3><code>{item.name}</code></h3>
            <span className="api-guide-header__direction">{item.direction}</span>
            <p>{item.description}</p>
            <p><strong>No API Gateway:</strong> {item.gateway}</p>
            <code className="api-guide-header__example">{item.example}</code>
          </article>
        ))}
      </div>
      <p className="api-guide-note">Os valores acima são inventados. Nunca copie um token real para exemplos, tickets ou logs.</p>
    </>
  );
}

function ProblemDetailsDetail() {
  const guide = RFC_7807_PROBLEM_DETAILS;

  return (
    <>
      <p>{guide.intro} O tipo de mídia é <code>{guide.contentType}</code>.</p>
      <div className="api-guide-table-wrap">
        <table className="api-guide-table api-guide-table--fields">
          <caption className="visually-hidden">Campos do corpo de erro da RFC 7807</caption>
          <thead>
            <tr><th scope="col">Campo</th><th scope="col">Tipo</th><th scope="col">Para que serve</th></tr>
          </thead>
          <tbody>
            {guide.fields.map((field) => (
              <tr key={field.name}>
                <th scope="row" data-label="Campo"><code>{field.name}</code></th>
                <td data-label="Tipo">{field.type}</td>
                <td data-label="Para que serve">{field.description}{field.extension ? " (extensão recomendada, fora dos campos que a RFC define)" : ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="api-guide__code api-guide-snippet">
        <h4>Resposta 422 comentada</h4>
        <AccessibleCodeBlock
          codeText={guide.snippet.map((line) => `${line.code}${line.comment ? `  // ${line.comment}` : ""}`).join("\n")}
          label="Resposta 422 comentada"
        >
          <pre tabIndex={0} aria-label="Resposta HTTP 422 comentada">
            <code>{guide.snippet.map((line) => (
              <span className="api-guide-snippet__line" key={line.code}>
                <span>{line.code}</span>
                {line.comment && <span className="api-guide-snippet__comment">{`  // ${line.comment}`}</span>}
                {"\n"}
              </span>
            ))}</code>
          </pre>
        </AccessibleCodeBlock>
      </div>
      <div className="api-guide-rule" role="note">
        <ShieldAlert size={18} aria-hidden="true" />
        <div>
          <p><strong>{guide.goldenRule}</strong></p>
          <p>O cliente nunca deve ver:</p>
          <ul>{guide.neverExpose.map((item) => <li key={item}>{item}</li>)}</ul>
        </div>
      </div>
    </>
  );
}

const DETAILS: Record<ApiGuideTopicId, () => ReactElement> = {
  "http-methods": MethodsDetail,
  "http-status-codes": StatusDetail,
  "http-headers": HeadersDetail,
  "rfc-7807": ProblemDetailsDetail,
};

// The four cards and, right under them, the detail of the selected one. The detail has its own pane so that opening a
// card never changes the height of the grid above it.
export function ApiGuideTopics({ initialTopic = DEFAULT_API_GUIDE_TOPIC }: { initialTopic?: ApiGuideTopicId }) {
  const [selected, setSelected] = useState<ApiGuideTopicId>(selectApiGuideTopic(initialTopic).id);
  const tabs = useRef<Record<string, HTMLButtonElement | null>>({});
  const topic = selectApiGuideTopic(selected);
  const Detail = DETAILS[topic.id];

  function move(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const last = API_GUIDE_TOPICS.length - 1;
    const next =
      event.key === "ArrowRight" || event.key === "ArrowDown" ? (index === last ? 0 : index + 1)
      : event.key === "ArrowLeft" || event.key === "ArrowUp" ? (index === 0 ? last : index - 1)
      : event.key === "Home" ? 0
      : event.key === "End" ? last
      : null;

    if (next === null) {
      return;
    }

    event.preventDefault();
    const target = API_GUIDE_TOPICS[next];

    setSelected(target.id);
    tabs.current[target.id]?.focus();
  }

  return (
    <div className="api-guide-topics">
      <div className="api-guide-cards-grid" role="tablist" aria-label="Tópicos do guia de interpretação de APIs">
        {API_GUIDE_TOPICS.map((item, index) => {
          const Icon = TOPIC_ICONS[item.id];
          const isSelected = item.id === topic.id;

          return (
            <button
              key={item.id}
              ref={(element) => { tabs.current[item.id] = element; }}
              type="button"
              role="tab"
              id={tabId(item.id)}
              className={`api-guide-card${isSelected ? " api-guide-card--selected" : ""}`}
              aria-selected={isSelected}
              aria-controls={isSelected ? panelId(item.id) : undefined}
              tabIndex={isSelected ? 0 : -1}
              onClick={() => setSelected(item.id)}
              onKeyDown={(event) => move(event, index)}
            >
              <span className="api-guide-card__top">
                <span className="api-guide-card__number" aria-hidden="true">{item.number}</span>
                <span className="api-guide-card__icon" aria-hidden="true"><Icon size={20} /></span>
                <span className="api-guide-card__state" aria-hidden="true">{isSelected ? "Selecionado" : "Abrir"}</span>
              </span>
              <span className="api-guide-card__title" id={titleId(item.id)}>{item.title}</span>
              <span className="api-guide-card__summary">{item.summary}</span>
            </button>
          );
        })}
      </div>

      <div
        className="api-guide-detail-pane"
        role="tabpanel"
        id={panelId(topic.id)}
        aria-labelledby={titleId(topic.id)}
        data-topic={topic.id}
        tabIndex={0}
      >
        <h3 className="api-guide-detail-pane__title"><span aria-hidden="true">{topic.number}.</span> {topic.title}</h3>
        <div key={topic.id} className="api-guide-detail">
          <Detail />
        </div>
      </div>
    </div>
  );
}
