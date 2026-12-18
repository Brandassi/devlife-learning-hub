import { Check, Layers, Lightbulb, Play, RotateCcw, Shuffle } from "lucide-react";
import { useCallback, useEffect, useMemo, useState, type KeyboardEvent, type ReactNode } from "react";
import AccessibleCodeBlock from "../../components/code/AccessibleCodeBlock";
import JavaPlaygroundConsole from "../../components/code/JavaPlaygroundConsole";
import MeetingBridgeButton from "../../components/mentorship/MeetingBridgeButton";
import Breadcrumb from "../../components/ui/Breadcrumb";
import { paths } from "../../routes";
import {
  getAllCards,
  getCardsByCategory,
  getMasteredCardIds,
  saveCardMastery,
  shuffleCards,
} from "../../services/drillCardsService";
import { buildFlashcardDraft } from "../../services/studyNotesBridge";
import type { DrillCardCategory, DrillCardDifficulty } from "../../types/drillCards";

type CategoryFilter = DrillCardCategory | "all";

const FILTERS: ReadonlyArray<{ value: CategoryFilter; label: string }> = [
  { value: "all", label: "Todas" },
  { value: "syntax", label: "Sintaxe" },
  { value: "control-flow", label: "Fluxo" },
  { value: "exceptions", label: "Exceções" },
  { value: "collections", label: "Collections" },
  { value: "oop-core", label: "OOP" },
];

const DIFFICULTY_LABEL: Record<DrillCardDifficulty, string> = {
  iniciante: "Iniciante",
  intermediario: "Intermediário",
};

const JAVA_KEYWORDS = new Set([
  "abstract", "boolean", "break", "byte", "case", "catch", "char", "class", "continue", "default", "do", "double",
  "else", "enum", "extends", "false", "final", "finally", "float", "for", "if", "implements", "import", "instanceof",
  "int", "interface", "long", "new", "null", "package", "private", "protected", "public", "record", "return", "short",
  "static", "super", "switch", "this", "throw", "throws", "true", "try", "var", "void", "while", "yield",
]);

const JAVA_TOKEN = /(\/\/[^\n]*|\/\*[\s\S]*?\*\/)|("(?:\\.|[^"\\\n])*")|(@\w+)|\b(\d+(?:\.\d+)?[LlFfDd]?)\b|\b([A-Za-z_]\w*)\b/g;

// A small, dependency-free highlighter: enough for the short Java snippets of the deck.
function highlightJava(code: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  let cursor = 0;

  for (const match of code.matchAll(JAVA_TOKEN)) {
    const [text, comment, string, annotation, number, word] = match;
    const start = match.index;
    let tone: string | null = null;

    if (comment) tone = "comment";
    else if (string) tone = "string";
    else if (annotation) tone = "annotation";
    else if (number) tone = "number";
    else if (word && JAVA_KEYWORDS.has(word)) tone = "keyword";
    else if (word && /^[A-Z]/.test(word)) tone = "type";

    if (!tone) continue;
    if (start > cursor) nodes.push(code.slice(cursor, start));
    nodes.push(<span key={start} className={`drill-token drill-token--${tone}`}>{text}</span>);
    cursor = start + text.length;
  }

  if (cursor < code.length) nodes.push(code.slice(cursor));
  return nodes;
}

export default function DrillCardsView() {
  const allIds = useMemo(() => new Set(getAllCards().map((item) => item.id)), []);
  const [category, setCategory] = useState<CategoryFilter>("all");
  const [deck, setDeck] = useState(() => getCardsByCategory("all"));
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [consoleCardId, setConsoleCardId] = useState<string | null>(null);
  const [mastered, setMastered] = useState<Set<string>>(() => getMasteredCardIds());

  const card = deck[index];
  const totalCards = allIds.size;
  const masteredCount = [...mastered].filter((id) => allIds.has(id)).length;
  const percent = totalCards ? Math.round((masteredCount / totalCards) * 100) : 0;
  const isMastered = card ? mastered.has(card.id) : false;

  const goTo = useCallback((next: number) => {
    if (next < 0 || next >= deck.length) return;
    setIndex(next);
    setFlipped(false);
    setConsoleCardId(null);
  }, [deck.length]);

  const selectCategory = (next: CategoryFilter) => {
    setCategory(next);
    setDeck(getCardsByCategory(next));
    setIndex(0);
    setFlipped(false);
    setConsoleCardId(null);
  };

  const shuffleDeck = () => {
    setDeck((current) => shuffleCards(current));
    setIndex(0);
    setFlipped(false);
    setConsoleCardId(null);
  };

  const toggleMastery = () => {
    if (!card) return;
    saveCardMastery(card.id, !mastered.has(card.id));
    setMastered(getMasteredCardIds());
  };

  useEffect(() => {
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const target = event.target;
      if (target instanceof HTMLElement && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))) return;

      if (event.key === "ArrowLeft") goTo(index - 1);
      else if (event.key === "ArrowRight") goTo(index + 1);
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [goTo, index]);

  // Only when the card itself has focus: Space/Enter on the "Desvirar" button already click it.
  const onCardKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget) return;
    if (event.key === " " || event.key === "Enter") {
      event.preventDefault();
      setFlipped((current) => !current);
    }
  };

  const announcement = card
    ? flipped
      ? `Resposta exibida. ${card.answerSummary}`
      : `Card ${index + 1} de ${deck.length}. ${card.categoryLabel}. ${card.question}`
    : "Nenhuma ficha nesta categoria.";

  return (
    <div className="drill-cards-page">
      <Breadcrumb items={[{ label: "Início", to: paths.home }, { label: "Fichas de Treino", to: paths.drillCards }]} />

      <header className="drill-cards-header">
        <div className="drill-cards-header__title">
          <div className="drill-cards-header__icon" aria-hidden="true"><Layers size={24} /></div>
          <div>
            <h1 className="page-title">Fichas de Treino Java</h1>
            <p className="page-subtitle">Memorize a sintaxe essencial com flashcards: leia a pergunta, tente responder e vire a ficha.</p>
          </div>
        </div>
        <div className="drill-cards-header__actions">
          <span className="drill-cards-progress" role="status">
            {masteredCount} de {totalCards} dominadas - {percent}%
          </span>
          <button type="button" className="drill-cards-button" onClick={shuffleDeck} disabled={deck.length < 2}>
            <Shuffle size={16} aria-hidden="true" />
            Embaralhar Baralho
          </button>
        </div>
      </header>

      <div className="drill-cards-filters" role="group" aria-label="Filtrar por categoria">
        {FILTERS.map((filter) => (
          <button
            type="button"
            key={filter.value}
            className={`drill-cards-chip${category === filter.value ? " drill-cards-chip--active" : ""}`}
            aria-pressed={category === filter.value}
            onClick={() => selectCategory(filter.value)}
          >
            {filter.label}
          </button>
        ))}
      </div>

      <p className="visually-hidden" aria-live="polite" aria-atomic="true">{announcement}</p>

      {card ? (
        <>
          <div className="drill-card-viewport">
            <div
              className={`drill-card-flipper${flipped ? " is-flipped" : ""}`}
              data-category={card.category}
              role="group"
              tabIndex={0}
              aria-roledescription="ficha"
              aria-label={`Ficha ${index + 1} de ${deck.length}: ${card.categoryLabel}`}
              onClick={() => setFlipped((current) => !current)}
              onKeyDown={onCardKeyDown}
            >
              <section className="drill-card-face drill-card-front" aria-hidden={flipped} inert={flipped}>
                <div className="drill-card-meta">
                  <span className="drill-card-category">{card.categoryLabel}</span>
                  <span className={`drill-card-level drill-card-level--${card.difficulty}`}>{DIFFICULTY_LABEL[card.difficulty]}</span>
                </div>
                <h2 className="drill-card-question">{card.question}</h2>
                <p className="drill-card-hint">Clique ou pressione Barra de Espaço para virar a ficha</p>
              </section>

              <section className="drill-card-face drill-card-back" aria-hidden={!flipped} inert={!flipped}>
                <div className="drill-card-meta">
                  <span className="drill-card-category">{card.categoryLabel}</span>
                  {isMastered ? <span className="drill-card-level drill-card-level--done">Dominada</span> : null}
                </div>
                <p className="drill-card-answer">{card.answerSummary}</p>
                <AccessibleCodeBlock codeText={card.codeSnippet} label={`Código da ficha ${card.categoryLabel}`}>
                  <pre className="drill-card-code" tabIndex={0} aria-label={`Código da ficha ${card.categoryLabel}`}>
                    <code>{highlightJava(card.codeSnippet)}</code>
                  </pre>
                </AccessibleCodeBlock>
                {/* The console is part of the back face: a click inside it must not flip the card. */}
                <div className="drill-card-playground" onClick={(event) => event.stopPropagation()}>
                  <div className="drill-card-actions">
                    {consoleCardId !== card.id ? (
                      <button type="button" className="drill-cards-button drill-card-run" onClick={() => setConsoleCardId(card.id)}>
                        <Play size={15} aria-hidden="true" />
                        Testar Execução no Console
                      </button>
                    ) : null}
                    <MeetingBridgeButton label="Dúvida de 1:1" buildDraft={() => buildFlashcardDraft(card)} />
                  </div>
                  {consoleCardId === card.id ? (
                    <JavaPlaygroundConsole key={card.id} code={card.codeSnippet} snippetId={card.id} onClose={() => setConsoleCardId(null)} />
                  ) : null}
                </div>
                <p className="drill-card-explanation">{card.explanation}</p>
                {card.practicalTip ? (
                  <div className="drill-card-tip">
                    <Lightbulb size={17} aria-hidden="true" />
                    <p><strong>Dica de ouro:</strong> {card.practicalTip}</p>
                  </div>
                ) : null}
                <button type="button" className="drill-cards-button drill-card-unflip">
                  <RotateCcw size={15} aria-hidden="true" />
                  Desvirar
                </button>
              </section>
            </div>
          </div>

          <nav className="drill-cards-controls" aria-label="Navegação das fichas">
            <button type="button" className="drill-cards-button" onClick={() => goTo(index - 1)} disabled={index === 0}>
              ← Anterior
            </button>
            <span className="drill-cards-counter">Card {index + 1} de {deck.length}</span>
            <button type="button" className="drill-cards-button" onClick={() => goTo(index + 1)} disabled={index === deck.length - 1}>
              Próximo →
            </button>
            <button
              type="button"
              className={`drill-cards-button drill-cards-master${isMastered ? " drill-cards-master--on" : ""}`}
              aria-pressed={isMastered}
              onClick={toggleMastery}
            >
              <Check size={16} aria-hidden="true" />
              Marcar como Dominado
            </button>
          </nav>
        </>
      ) : (
        <div className="drill-cards-empty" role="status">Nenhuma ficha nesta categoria.</div>
      )}
    </div>
  );
}
