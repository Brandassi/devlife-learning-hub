import { API_REVIEW_CHECKS, API_STUDY_CASES } from "../../services/apiInterpretationGuide";
import AccessibleCodeBlock from "../../components/code/AccessibleCodeBlock";
import { ApiGuideTopics } from "./ApiGuideTopics";
export { GatewayStudio as InternalGovernanceGuide } from "./GatewayStudio";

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

      <section aria-labelledby="api-topics-title">
        <h2 id="api-topics-title">Os quatro pilares para ler uma API</h2>
        <p>Escolha um cartão para abrir a explicação completa logo abaixo da grade.</p>
        <ApiGuideTopics />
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
                <div className="api-guide__code">
                  <h4>Requisição</h4>
                  <AccessibleCodeBlock codeText={item.request} label={`Requisição HTTP do caso ${item.level}`}>
                    <pre tabIndex={0} aria-label={`Requisição HTTP do caso ${item.level}`}><code>{item.request}</code></pre>
                  </AccessibleCodeBlock>
                </div>
                <div className="api-guide__code">
                  <h4>Resposta</h4>
                  <AccessibleCodeBlock codeText={item.response} label={`Resposta HTTP do caso ${item.level}`}>
                    <pre tabIndex={0} aria-label={`Resposta HTTP do caso ${item.level}`}><code>{item.response}</code></pre>
                  </AccessibleCodeBlock>
                </div>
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
