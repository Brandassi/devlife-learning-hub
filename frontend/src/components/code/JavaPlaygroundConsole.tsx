import { ChevronDown, ChevronUp, Eraser, Play, Terminal, X } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { runJava, type JavaRunResult } from "../../services/javaRunnerService";

interface JavaPlaygroundConsoleProps {
  code: string;
  // The card the snippet comes from; picks its console when the code cannot be interpreted.
  snippetId?: string;
  onClose: () => void;
}

interface ConsoleLine {
  type: "stdout" | "stderr";
  text: string;
}

function toLines(result: JavaRunResult): ConsoleLine[] {
  return result.logs.flatMap((entry) => entry.text.split("\n").map((text) => ({ type: entry.type, text })));
}

// A DevTools-style console under a code block. The run is simulated: see javaRunnerService.
export default function JavaPlaygroundConsole({ code, snippetId, onClose }: JavaPlaygroundConsoleProps) {
  const bodyId = useId();
  const rootRef = useRef<HTMLElement>(null);
  const [result, setResult] = useState<JavaRunResult | null>(() => runJava(code, { id: snippetId }));
  const [minimized, setMinimized] = useState(false);
  const lines = useMemo(() => (result ? toLines(result) : []), [result]);

  // Opens inside a scrollable card: bring the console into view.
  useEffect(() => {
    rootRef.current?.scrollIntoView({ block: "nearest" });
  }, []);

  const run = () => {
    setResult(runJava(code, { id: snippetId }));
    setMinimized(false);
  };

  return (
    <section ref={rootRef} className="java-console" aria-label="Saída simulada de Java">
      <header className="java-console__header">
        <Terminal size={15} aria-hidden="true" />
        <h3 className="java-console__title">Console didático (simulado)</h3>
        <div className="java-console__actions">
          <button type="button" className="java-console__button java-console__button--run" onClick={run} aria-label="Simular saída novamente">
            <Play size={14} aria-hidden="true" />
            <span>Simular saída</span>
          </button>
          <button type="button" className="java-console__button" onClick={() => setResult(null)} aria-label="Limpar console">
            <Eraser size={14} aria-hidden="true" />
            <span>Limpar</span>
          </button>
          <button
            type="button"
            className="java-console__button java-console__button--icon"
            onClick={() => setMinimized((current) => !current)}
            aria-expanded={!minimized}
            aria-controls={bodyId}
            aria-label={minimized ? "Expandir console" : "Minimizar console"}
          >
            {minimized ? <ChevronUp size={15} aria-hidden="true" /> : <ChevronDown size={15} aria-hidden="true" />}
          </button>
          <button type="button" className="java-console__button java-console__button--icon" onClick={onClose} aria-label="Fechar console">
            <X size={15} aria-hidden="true" />
          </button>
        </div>
      </header>

      <div id={bodyId} hidden={minimized}>
        <p className="java-console__notice" role="note">
          Saída simulada didática: não executa um ambiente real nem altera sistemas.
        </p>
        <pre className="java-console__output" role="log" aria-live="polite" tabIndex={0} aria-label="Saída do console">
          {lines.length > 0 ? (
            lines.map((line, index) => (
              <span key={index} className={`java-console__line java-console__line--${line.type}`}>
                <span className="java-console__gutter" aria-hidden="true">{index + 1}</span>
                <code>{line.text === "" ? " " : line.text}</code>
              </span>
            ))
          ) : (
            <span className="java-console__empty">
              {result ? "(sem saída)" : "Console limpo. Use Simular saída para ver a demonstração novamente."}
            </span>
          )}
        </pre>

        {result ? (
          <footer className="java-console__status">
            <span className="java-console__badge">{result.executionTimeMs}ms</span>
            <span className={`java-console__badge ${result.hasError ? "java-console__badge--error" : "java-console__badge--ok"}`}>
              {result.hasError ? "EXIT CODE 1" : "COMPLETED (exit code 0)"}
            </span>
            <span className="java-console__note">Simulação didática · não executa ambiente real</span>
          </footer>
        ) : null}
      </div>
    </section>
  );
}
