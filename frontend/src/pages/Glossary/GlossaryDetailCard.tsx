import { Check, ChevronLeft, ChevronRight, Copy, Lightbulb, X } from "lucide-react";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import AccessibleCodeBlock from "../../components/code/AccessibleCodeBlock";
import { useDialogFocus } from "../../hooks/useDialogFocus";
import type { GlossaryTerm } from "../../types/glossary";
import { categoryAccent, isEditableTarget } from "./glossaryUi";

type GlossaryDetailStyle = CSSProperties & {
  "--glossary-accent": string;
};

interface GlossaryDetailCardProps {
  item: GlossaryTerm;
  position: number;
  total: number;
  previous: GlossaryTerm | null;
  next: GlossaryTerm | null;
  onNavigate: (item: GlossaryTerm) => void;
  onClose: () => void;
  onTagSelect: (tag: string) => void;
}

export default function GlossaryDetailCard({
  item,
  position,
  total,
  previous,
  next,
  onNavigate,
  onClose,
  onTagSelect,
}: GlossaryDetailCardProps) {
  const dialogRef = useRef<HTMLElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const [entered, setEntered] = useState(false);
  const [copiedTermId, setCopiedTermId] = useState<string | null>(null);
  const [failedTermId, setFailedTermId] = useState<string | null>(null);
  const statusTimerRef = useRef<number | undefined>(undefined);
  const style: GlossaryDetailStyle = { "--glossary-accent": categoryAccent(item.category) };
  const copyState = copiedTermId === item.id ? "copied" : failedTermId === item.id ? "error" : "idle";

  useDialogFocus(dialogRef, onClose, true, closeButtonRef);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => setEntered(true));
    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(statusTimerRef.current);
    };
  }, []);

  useEffect(() => {
    bodyRef.current?.scrollTo({ top: 0 });
  }, [item.id]);

  useEffect(() => {
    const handleKeys = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (isEditableTarget(event.target)) return;
      if (event.key === "ArrowLeft" && previous) {
        event.preventDefault();
        onNavigate(previous);
      } else if (event.key === "ArrowRight" && next) {
        event.preventDefault();
        onNavigate(next);
      }
    };

    window.addEventListener("keydown", handleKeys);
    return () => window.removeEventListener("keydown", handleKeys);
  }, [next, onNavigate, previous]);

  async function copySummary() {
    const summary = [
      `${item.term} — ${item.category}`,
      `Em palavras simples: ${item.simpleDefinition}`,
      `Uma analogia: ${item.everydayAnalogy}`,
      `Onde aparece na DevLife: ${item.technicalContext}`,
    ].join("\n");

    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error("A área de transferência não está disponível.");
      }
      await navigator.clipboard.writeText(summary);
      setFailedTermId(null);
      setCopiedTermId(item.id);
    } catch {
      setCopiedTermId(null);
      setFailedTermId(item.id);
    }
    window.clearTimeout(statusTimerRef.current);
    statusTimerRef.current = window.setTimeout(() => {
      setCopiedTermId(null);
      setFailedTermId(null);
    }, 2200);
  }

  return (
    <div
      className="glossary-drawer"
      data-open={entered ? "true" : "false"}
      role="presentation"
      style={style}
    >
      <div
        className="glossary-drawer__backdrop"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside
        ref={dialogRef}
        id="glossary-detail-card"
        className="glossary-detail"
        data-open={entered ? "true" : "false"}
        role="dialog"
        aria-modal="true"
        aria-labelledby="glossary-detail-title"
        tabIndex={-1}
      >
        <header className="glossary-detail__header">
          <div className="glossary-detail__heading">
            <div className="glossary-detail__badges">
              <span className="glossary-detail__category">{item.category}</span>
              {item.isCustom ? <span className="glossary-badge--custom">Autoral</span> : null}
            </div>
            <h2 id="glossary-detail-title">{item.term}</h2>
          </div>
          <button
            ref={closeButtonRef}
            type="button"
            className="glossary-detail__close"
            onClick={onClose}
            aria-label="Fechar detalhes"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </header>

        <nav className="glossary-detail__nav" aria-label="Navegar entre termos">
          <button
            type="button"
            onClick={() => previous && onNavigate(previous)}
            disabled={!previous}
            aria-label={previous ? `Termo anterior: ${previous.term}` : "Não há termo anterior"}
          >
            <ChevronLeft size={16} aria-hidden="true" />
            Anterior
          </button>
          <span aria-live="polite">
            {position > 0 ? `${position} de ${total}` : "Fora dos resultados"}
          </span>
          <button
            type="button"
            onClick={() => next && onNavigate(next)}
            disabled={!next}
            aria-label={next ? `Próximo termo: ${next.term}` : "Não há próximo termo"}
          >
            Próximo
            <ChevronRight size={16} aria-hidden="true" />
          </button>
        </nav>

        <div ref={bodyRef} className="glossary-detail__body">
          <div className="glossary-detail__content" key={item.id}>
            <section className="glossary-card__section">
              <h3>Em palavras simples</h3>
              <p>{item.simpleDefinition}</p>
            </section>
            <section className="glossary-card__analogy">
              <Lightbulb size={19} aria-hidden="true" />
              <div>
                <h3>Uma analogia</h3>
                <p>{item.everydayAnalogy}</p>
              </div>
            </section>
            {item.codeSnippet ? (
              <AccessibleCodeBlock codeText={item.codeSnippet} label={`Exemplo de código: ${item.term}`}>
                <pre className="glossary-card__code" tabIndex={0} aria-label={`Exemplo de código: ${item.term}`}>
                  <code>{item.codeSnippet}</code>
                </pre>
              </AccessibleCodeBlock>
            ) : null}
            <section className="glossary-card__context">
              <strong>{item.isCustom ? "Onde vejo no dia a dia" : "Onde aparece na DevLife"}</strong>
              <p>{item.technicalContext}</p>
            </section>
          </div>
        </div>

        <footer className="glossary-detail__footer">
          {item.tags?.length ? (
            <div className="glossary-detail__tags-group">
              <span className="glossary-detail__tags-label">Palavras-chave</span>
              <ul className="glossary-card__tags" aria-label="Filtrar por palavra-chave">
                {item.tags.map((tag) => (
                  <li key={tag}>
                    <button type="button" onClick={() => onTagSelect(tag)}>
                      {tag}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          <div className="glossary-detail__actions">
            <span className="glossary-detail__shortcut-hint" aria-hidden="true">
              Use ← → para navegar · ESC para fechar
            </span>
            <button
              type="button"
              className="glossary-detail__copy"
              onClick={() => void copySummary()}
              aria-live="polite"
            >
              {copyState === "copied" ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
              {copyState === "copied" ? "Resumo copiado" : copyState === "error" ? "Falha ao copiar" : "Copiar resumo"}
            </button>
          </div>
        </footer>
      </aside>
    </div>
  );
}
