import { Check, Layers, Lightbulb, Play, RotateCcw, Shuffle } from "lucide-react";
import { useCallback, useEffect, useMemo, useState, type KeyboardEvent, type ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import AccessibleCodeBlock from "../../components/code/AccessibleCodeBlock";
import JavaPlaygroundConsole from "../../components/code/JavaPlaygroundConsole";
import MeetingBridgeButton from "../../components/mentorship/MeetingBridgeButton";
import Breadcrumb from "../../components/ui/Breadcrumb";
import { paths } from "../../routes";
import {
  getAllCards,
  getCardsByCategory,
  getDrillCardsProgress,
  getMasteredCardIds,
  resolveInitialDrillDeckState,
  saveCardMastery,
  saveDrillCardsProgress,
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
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedCardId = searchParams.get("card");
  const allIds = useMemo(() => new Set(getAllCards().map((item) => item.id)), []);
  const [mastered, setMastered] = useState<Set<string>>(() => getMasteredCardIds());
  const [initialState] = useState(() =>
    resolveInitialDrillDeckState(requestedCardId, getDrillCardsProgress(), mastered),
  );
  const [category, setCategory] = useState<CategoryFilter>(initialState.category);
  const [pendingOnly, setPendingOnly] = useState(initialState.pendingOnly);
  const [deck, setDeck] = useState(() => initialState.deck);
  const [index, setIndex] = useState(() => initialState.index);
  const [appliedCardParam, setAppliedCardParam] = useState<string | null>(requestedCardId);
  const [flipped, setFlipped] = useState(false);
  const [consoleCardId, setConsoleCardId] = useState<string | null>(null);
  const [masteryAction, setMasteryAction] = useState<{ cardId: string; previous: boolean } | null>(null);
  const [masteryAnnouncement, setMasteryAnnouncement] = useState("");

  if (requestedCardId !== appliedCardParam) {
    setAppliedCardParam(requestedCardId);
    if (requestedCardId) {
      const nextState = resolveInitialDrillDeckState(
        requestedCardId,
        { cardId: deck[index]?.id ?? "", category, pendingOnly },
        mastered,
      );
      setCategory(nextState.category);
      setPendingOnly(nextState.pendingOnly);
      setDeck(nextState.deck);
      setIndex(nextState.index);
      setFlipped(false);
      setConsoleCardId(null);
    }
  }

  const clearCardQueryParam = useCallback(() => {
    if (!searchParams.has("card")) return;
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current);
        next.delete("card");
        return next;
      },
      { replace: true },
    );
  }, [searchParams, setSearchParams]);

  const card = deck[index];
  const cardId = card?.id;
  const [activeCardId, setActiveCardId] = useState<string | undefined>(cardId);
  if (cardId !== activeCardId) {
    setActiveCardId(cardId);
    if (flipped) setFlipped(false);
    if (consoleCardId !== null) setConsoleCardId(null);
  }
  const totalCards = allIds.size;
  const masteredCount = [...mastered].filter((id) => allIds.has(id)).length;
  const percent = totalCards ? Math.round((masteredCount / totalCards) * 100) : 0;
  const isMastered = card ? mastered.has(card.id) : false;

  const goTo = useCallback((next: number) => {
    if (next < 0 || next >= deck.length) return;
    clearCardQueryParam();
    setIndex(next);
    setFlipped(false);
    setConsoleCardId(null);
  }, [clearCardQueryParam, deck.length]);

  const selectCategory = (next: CategoryFilter) => {
    clearCardQueryParam();
    setCategory(next);
    setDeck(getCardsByCategory(next).filter((item) => !pendingOnly || !mastered.has(item.id)));
    setIndex(0);
    setFlipped(false);
    setConsoleCardId(null);
  };

  const shuffleDeck = () => {
    clearCardQueryParam();
    setDeck((current) => shuffleCards(current));
    setIndex(0);
    setFlipped(false);
    setConsoleCardId(null);
  };

  const toggleMastery = () => {
    if (!card) return;
    const previous = mastered.has(card.id);
    if (!saveCardMastery(card.id, !previous)) {
      setMasteryAnnouncement("Não foi possível salvar o estado de domínio neste navegador.");
      return;
    }
    const nextMastered = getMasteredCardIds();
    setMastered(nextMastered);
    setMasteryAction({ cardId: card.id, previous });
    setMasteryAnnouncement(previous ? `${card.question} removida das dominadas.` : `${card.question} marcada como dominada.`);
    setDeck(getCardsByCategory(category).filter((item) => !pendingOnly || !nextMastered.has(item.id)));
    if (pendingOnly && !previous) {
      setIndex((current) => Math.min(current, Math.max(0, deck.length - 2)));
      setFlipped(false);
      setConsoleCardId(null);
    }
  };

  const undoMastery = () => {
    if (!masteryAction) return;
    if (!saveCardMastery(masteryAction.cardId, masteryAction.previous)) {
      setMasteryAnnouncement("Não foi possível desfazer: o estado não foi salvo neste navegador.");
      return;
    }
    const nextMastered = getMasteredCardIds();
    const nextDeck = getCardsByCategory(category).filter((item) => !pendingOnly || !nextMastered.has(item.id));
    setMastered(nextMastered);
    setDeck(nextDeck);
    const restoredIndex = nextDeck.findIndex((item) => item.id === masteryAction.cardId);
    if (restoredIndex >= 0) setIndex(restoredIndex);
    setMasteryAnnouncement("A última alteração de domínio foi desfeita.");
    setMasteryAction(null);
  };

  const togglePendingOnly = () => {
    clearCardQueryParam();
    const nextPendingOnly = !pendingOnly;
    const nextDeck = getCardsByCategory(category).filter((item) => !nextPendingOnly || !mastered.has(item.id));
    setPendingOnly(nextPendingOnly);
    setDeck(nextDeck);
    setIndex(0);
    setFlipped(false);
    setConsoleCardId(null);
  };

  useEffect(() => {
    if (!cardId) return;
    if (!saveDrillCardsProgress({ cardId, category, pendingOnly })) {
      console.error("[devlife] Não foi possível salvar o ponto de retomada das fichas neste navegador.");
    }
  }, [cardId, category, pendingOnly]);

  useEffect(() => {
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const interactive = "input, textarea, select, button, [contenteditable='true']";
      const target = event.target;
      if (
        document.activeElement instanceof Element && document.activeElement.closest(interactive) ||
        target instanceof Element && target.closest(interactive)
      ) return;

      if (event.key === "ArrowLeft") goTo(index - 1);
      else if (event.key === "ArrowRight") goTo(index + 1);
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [goTo, index]);

  // Only when the card itself has focus: Space/Enter on the "Desvirar" button already click it.
  const onCardKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget) return;
    const interactive = "input, textarea, select, button, [contenteditable='true']";
    if (document.activeElement instanceof Element && document.activeElement.closest(interactive)) return;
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

      <div className="drill-cards-pending-filter" role="group" aria-label="Filtrar por estado de domínio">
        <button
          type="button"
          className={`drill-cards-chip${pendingOnly ? " drill-cards-chip--active" : ""}`}
          aria-pressed={pendingOnly}
          onClick={togglePendingOnly}
        >
          Revisar só pendentes
        </button>
      </div>

      {masteryAction ? (
        <p className="drill-cards-undo" role="status" aria-live="polite">
          {masteryAnnouncement}
          <button type="button" onClick={undoMastery}>Desfazer</button>
        </p>
      ) : (
        <p className="visually-hidden" role="status" aria-live="polite">{masteryAnnouncement}</p>
      )}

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
                <AccessibleCodeBlock key={card.id} codeText={card.codeSnippet} label={`Código da ficha ${card.categoryLabel}`}>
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
                        Simular saída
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
              {isMastered ? "Desmarcar como Dominado" : "Marcar como Dominado"}
            </button>
          </nav>
        </>
      ) : (
        <div className="drill-cards-empty" role="status">
          {pendingOnly && masteredCount === totalCards ? (
            <>
              <p>Você já dominou todas as fichas. Não há itens pendentes para revisar.</p>
              <button type="button" className="drill-cards-button" onClick={togglePendingOnly}>Revisar todas as fichas</button>
            </>
          ) : (
            <>
              <p>{pendingOnly ? "Nenhuma ficha pendente nesta categoria." : "Nenhuma ficha nesta categoria."}</p>
              {pendingOnly && <button type="button" className="drill-cards-button" onClick={togglePendingOnly}>Revisar todas as fichas</button>}
            </>
          )}
        </div>
      )}
    </div>
  );
}
