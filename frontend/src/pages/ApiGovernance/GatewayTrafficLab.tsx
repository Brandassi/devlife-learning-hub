import { useEffect, useRef, useState } from "react";
import { simulateTrafficBurst, TRAFFIC_RETRY_AFTER_SECONDS } from "../../services/gatewayTrafficService";
import type { TrafficTestResult } from "../../services/gatewayTrafficService";
import type { GatewayDraft } from "../../services/internalGovernanceGuide";
import { recordEngineeringActivities } from "../../services/engineeringActivityService";

type TrafficSettings = Pick<GatewayDraft, "rateLimitRpm" | "timeoutMs" | "retryAttempts">;
interface Run {
  result: TrafficTestResult;
  settings: TrafficSettings;
  burstSize: number;
  unstable: boolean;
}

export default function GatewayTrafficLab({ draft }: { draft: GatewayDraft }) {
  const [burstSize, setBurstSize] = useState(60);
  const [unstable, setUnstable] = useState(false);
  const [run, setRun] = useState<Run | null>(null);
  const [shownSeconds, setShownSeconds] = useState(0);
  const [error, setError] = useState("");
  const timer = useRef<number | null>(null);
  useEffect(() => () => { if (timer.current !== null) window.clearInterval(timer.current); }, []);

  const valid = Number.isInteger(draft.rateLimitRpm) && draft.rateLimitRpm > 0 &&
    Number.isFinite(draft.timeoutMs) && draft.timeoutMs >= 1 && draft.timeoutMs <= 5000 &&
    Number.isInteger(draft.retryAttempts) && draft.retryAttempts >= 0 && draft.retryAttempts <= 2;
  const running = run !== null && shownSeconds < run.result.timeline.length;
  const stale = run !== null && (run.settings.rateLimitRpm !== draft.rateLimitRpm ||
    run.settings.timeoutMs !== draft.timeoutMs || run.settings.retryAttempts !== draft.retryAttempts ||
    run.burstSize !== burstSize || run.unstable !== unstable);

  function start() {
    if (timer.current !== null) window.clearInterval(timer.current);
    try {
      const settings = { rateLimitRpm: draft.rateLimitRpm, timeoutMs: draft.timeoutMs, retryAttempts: draft.retryAttempts };
      const result = simulateTrafficBurst({ ...settings, burstSize, upstreamFailureRate: unstable ? 0.85 : 0, durationSeconds: 60 });
      setRun({ result, settings, burstSize, unstable });
      setShownSeconds(0);
      setError("");
      let second = 0;
      timer.current = window.setInterval(() => {
        second++;
        setShownSeconds(second);
        if (second >= result.timeline.length && timer.current !== null) {
          window.clearInterval(timer.current);
          timer.current = null;
          try {
            recordEngineeringActivities(result.circuitOpenRequests > 0 ? ["studio.stress", "studio.circuit"] : ["studio.stress"]);
          } catch (cause) {
            console.error("[devlife] Falha ao registrar o teste de tráfego:", cause);
            setError("O teste foi concluído, mas não foi possível registrar a atividade.");
          }
        }
      }, 50);
    } catch (cause) {
      console.error("[devlife] Falha ao simular tráfego:", cause);
      setError("Não foi possível executar o teste. Verifique a configuração e tente novamente.");
    }
  }

  const visible = run?.result.timeline.slice(0, shownSeconds) ?? [];
  const total = visible.reduce((sum, point) => sum + point.success + point.throttled + point.error, 0);
  const success = visible.reduce((sum, point) => sum + point.success, 0);
  const throttled = visible.reduce((sum, point) => sum + point.throttled, 0);
  const errors = visible.reduce((sum, point) => sum + point.error, 0);
  const maxPerSecond = Math.max(1, ...run?.result.timeline.map((point) => point.success + point.throttled + point.error) ?? []);

  return (
    <section className="traffic-lab" aria-labelledby="traffic-lab-title">
      <header><h4 id="traffic-lab-title">Laboratório de Teste de Carga &amp; Resiliência (Stress Test)</h4>
        <p>Simulação local, sem chamadas reais: distribui a carga uniformemente por 60 segundos simulados, reproduzidos em alguns segundos.</p></header>
      <div className="traffic-lab__controls">
        <label>Perfil de tráfego
          <select className="gateway-editor__input" value={burstSize} onChange={(event) => setBurstSize(Number(event.target.value))}>
            <option value={60}>Rajada Moderada (60 req/min)</option>
            <option value={300}>Pico de Campanha (300 req/min)</option>
            <option value={1200}>Black Friday Extrema (1200 req/min)</option>
          </select>
        </label>
        <label>Cenário de upstream
          <select className="gateway-editor__input" value={unstable ? "unstable" : "healthy"} onChange={(event) => setUnstable(event.target.value === "unstable")}>
            <option value="healthy">Upstream Saudável</option>
            <option value="unstable">Upstream Instável (com lentidão e timeout)</option>
          </select>
        </label>
      </div>
      <p className="traffic-lab__caption">Usa a cota do módulo 3 e o timeout e retries do módulo 2. Bucket inicia cheio, repõe RPM/60 tokens por segundo; chamadas e retries são processados em ordem simulada, sem modelar concorrência real.</p>
      {!valid && <p className="traffic-lab__warning">Informe cota RPM inteira positiva e timeout entre 1 e 5000 ms, com 0 a 2 retries, para executar.</p>}
      <button type="button" className="traffic-lab__run" onClick={start} disabled={!valid || running}>Disparar Teste de Carga</button>
      {error && <p role="alert" className="traffic-lab__warning">{error}</p>}
      {run && <>
        <div className="traffic-lab__progress">
          <label htmlFor="traffic-progress">{running ? "Simulando tráfego" : "Simulação concluída"}: {shownSeconds} / 60 s</label>
          <progress id="traffic-progress" value={shownSeconds} max={60} />
          {stale && <p className="traffic-lab__warning">A configuração mudou: os resultados abaixo pertencem ao teste anterior. Execute novamente para atualizá-los.</p>}
        </div>
        <div className="traffic-lab__metrics">
          <div className="traffic-lab__metric traffic-lab__metric--success"><span>Concluídas · HTTP 200</span><strong>{success}</strong></div>
          <div className="traffic-lab__metric traffic-lab__metric--throttle"><span>Rate limit · HTTP 429</span><strong>{throttled}</strong></div>
          <div className="traffic-lab__metric traffic-lab__metric--error"><span>Falhas / circuito · HTTP 503</span><strong>{errors}</strong></div>
          <div className="traffic-lab__metric"><span>Latência média</span><strong>{running ? "—" : `${run.result.avgLatencyMs} ms`}</strong></div>
        </div>
        <p className="traffic-lab__caption">{total} de {run.result.totalRequests} requisições simuladas{!running && ` · P95: ${run.result.p95LatencyMs} ms · duração: ${run.result.durationMs} ms`}. {!running && "As latências incluem respostas imediatas 429 e 503."}</p>
        <div className="traffic-lab__chart" role="img" aria-label={`Distribuição por segundo: ${success} sucessos, ${throttled} limitadas e ${errors} falhas.`}>
          {run.result.timeline.map((point, index) => {
            const active = index < shownSeconds;
            return <div key={point.second} className="traffic-lab__bar" title={`${point.second}s: ${point.success} sucesso, ${point.throttled} 429, ${point.error} 503`}>
              {active && <><span className="traffic-lab__bar-error" style={{ height: `${point.error / maxPerSecond * 100}%` }} />
                <span className="traffic-lab__bar-throttle" style={{ height: `${point.throttled / maxPerSecond * 100}%` }} />
                <span className="traffic-lab__bar-success" style={{ height: `${point.success / maxPerSecond * 100}%` }} /></>}
            </div>;
          })}
        </div>
        <div className="traffic-lab__chart-labels"><span>1 s</span><span>30 s</span><span>60 s</span></div>
        <p className="traffic-lab__caption">Verde: 200 · Laranja: 429 · Vermelho: 503</p>
        <details className="traffic-lab__table">
          <summary>Ver distribuição por segundo em texto</summary>
          <ol>{visible.map((point) => <li key={point.second}>{point.second} s: {point.success} sucesso, {point.throttled} limitadas, {point.error} falhas.</li>)}</ol>
        </details>
        {!running && <div className="traffic-lab__verdict"><strong>Parecer didático do Gateway</strong>
          <p>{run.result.throttledRequests > 0 ? `O rate limit reteve ${run.result.throttledRequests} requisições (429, Retry-After: ${TRAFFIC_RETRY_AFTER_SECONDS}), reduzindo a pressão no upstream.` : "A cota não precisou rejeitar requisições neste cenário."}</p>
          <p>{run.result.circuitBrokenRequests > 0 ? `${run.result.upstreamTimeoutRequests} requisições falharam por timeout e ${run.result.circuitOpenRequests} foram rejeitadas imediatamente pelo circuito aberto. O circuito abre após 6 timeouts consecutivos e permanece aberto até o fim do teste.` : "Não houve falhas de upstream ou rejeições do circuito neste teste."} O modelo é ilustrativo e não comprova o comportamento de um Gateway real.</p>
        </div>}
      </>}
    </section>
  );
}
