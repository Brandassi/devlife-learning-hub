import {
  Check,
  CheckCircle2,
  Eye,
  Layers,
  LayoutGrid,
  Lightbulb,
  Play,
  RotateCcw,
  Search,
  Shuffle,
  X,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { flushSync } from "react-dom";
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
import type { DrillCard, DrillCardCategory, DrillCardDifficulty } from "../../types/drillCards";

type CategoryFilter = DrillCardCategory | "all";
type DrillViewMode = "focus" | "grid";

const EDITABLE_CONTROLS = "input, textarea, select, [contenteditable='true']";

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

function normalizeSearch(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("pt-BR")
    .trim();
}

function matchesCardSearch(card: DrillCard, normalizedQuery: string): boolean {
  if (!normalizedQuery) return true;
  const haystack = normalizeSearch(
    [
      card.categoryLabel,
      card.question,
      card.answerSummary,
      card.codeSnippet,
      card.explanation,
      card.practicalTip ?? "",
    ].join(" "),
  );
  return haystack.includes(normalizedQuery);
}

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
  const allCards = useMemo(() => getAllCards(), []);
  const allIds = useMemo(() => new Set(allCards.map((item) => item.id)), [allCards]);
  const [mastered, setMastered] = useState<Set<string>>(() => getMasteredCardIds());
  const [initialState] = useState(() =>
    resolveInitialDrillDeckState(requestedCardId, getDrillCardsProgress(), mastered),
  );
  const [category, setCategory] = useState<CategoryFilter>(initialState.category);
  const [pendingOnly, setPendingOnly] = useState(initialState.pendingOnly);
  const [searchQuery, setSearchQuery] = useState("");
  const [viewMode, setViewMode] = useState<DrillViewMode>("focus");
  const [baseDeck, setBaseDeck] = useState(() => initialState.deck);
  const [index, setIndex] = useState(() => initialState.index);
  const [appliedCardParam, setAppliedCardParam] = useState<string | null>(requestedCardId);
  const [flipped, setFlipped] = useState(false);
  const [consoleCardId, setConsoleCardId] = useState<string | null>(null);
  const [masteryAction, setMasteryAction] = useState<{ cardId: string; previous: boolean } | null>(null);
  const [masteryAnnouncement, setMasteryAnnouncement] = useState("");
  const frontHeadingRef = useRef<HTMLHeadingElement>(null);
  const backHeadingRef = useRef<HTMLHeadingElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  if (requestedCardId !== appliedCardParam) {
    setAppliedCardParam(requestedCardId);
    if (requestedCardId) {
      const nextState = resolveInitialDrillDeckState(
        requestedCardId,
        { cardId: baseDeck[index]?.id ?? "", category, pendingOnly },
        mastered,
      );
      setCategory(nextState.category);
      setPendingOnly(nextState.pendingOnly);
      setSearchQuery("");
      setViewMode("focus");
      setBaseDeck(nextState.deck);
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

  const normalizedQuery = useMemo(() => normalizeSearch(searchQuery), [searchQuery]);
  const deck = useMemo(
    () => (normalizedQuery ? baseDeck.filter((item) => matchesCardSearch(item, normalizedQuery)) : baseDeck),
    [baseDeck, normalizedQuery],
  );
  const safeIndex = deck.length === 0 ? 0 : Math.min(index, deck.length - 1);

  const card = deck[safeIndex];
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

  const categoryCounts = useMemo(() => {
    const map = new Map<CategoryFilter, { mastered: number; total: number }>();
    map.set("all", { mastered: masteredCount, total: totalCards });
    for (const filter of FILTERS) {
      if (filter.value === "all") continue;
      const items = allCards.filter((item) => item.category === filter.value);
      const done = items.filter((item) => mastered.has(item.id)).length;
      map.set(filter.value, { mastered: done, total: items.length });
    }
    return map;
  }, [allCards, mastered, masteredCount, totalCards]);

  const deckMasteredCount = useMemo(
    () => deck.filter((item) => mastered.has(item.id)).length,
    [deck, mastered],
  );
  const sessionProgressPercent = deck.length > 0 ? Math.round(((safeIndex + 1) / deck.length) * 100) : 0;

  const setCardFlipped = useCallback((nextFlipped: boolean) => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    flushSync(() => {
      setFlipped(nextFlipped);
    });
    const targetHeading = nextFlipped ? backHeadingRef.current : frontHeadingRef.current;
    targetHeading?.focus({ preventScroll: true });
  }, []);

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
    setBaseDeck(getCardsByCategory(next).filter((item) => !pendingOnly || !mastered.has(item.id)));
    setIndex(0);
    setFlipped(false);
    setConsoleCardId(null);
  };

  const shuffleDeck = () => {
    clearCardQueryParam();
    setBaseDeck((current) => shuffleCards(current));
    setIndex(0);
    setFlipped(false);
    setConsoleCardId(null);
  };

  const toggleMastery = useCallback(() => {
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
    setBaseDeck(getCardsByCategory(category).filter((item) => !pendingOnly || !nextMastered.has(item.id)));
    if (pendingOnly && !previous) {
      setIndex((current) => Math.min(current, Math.max(0, deck.length - 2)));
      setFlipped(false);
      setConsoleCardId(null);
    }
  }, [card, category, deck.length, mastered, pendingOnly]);

  const undoMastery = () => {
    if (!masteryAction) return;
    if (!saveCardMastery(masteryAction.cardId, masteryAction.previous)) {
      setMasteryAnnouncement("Não foi possível desfazer: o estado não foi salvo neste navegador.");
      return;
    }
    const nextMastered = getMasteredCardIds();
    const nextDeck = getCardsByCategory(category).filter((item) => !pendingOnly || !nextMastered.has(item.id));
    setMastered(nextMastered);
    setBaseDeck(nextDeck);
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
    setBaseDeck(nextDeck);
    setIndex(0);
    setFlipped(false);
    setConsoleCardId(null);
  };

  const clearSearch = () => {
    setSearchQuery("");
    setIndex(0);
    searchInputRef.current?.focus();
  };

  const openCardFromGrid = (targetIndex: number) => {
    clearCardQueryParam();
    flushSync(() => {
      setIndex(targetIndex);
      setFlipped(false);
      setConsoleCardId(null);
      setViewMode("focus");
    });
    frontHeadingRef.current?.focus({ preventScroll: false });
  };

  useEffect(() => {
    if (!cardId) return;
    if (!saveDrillCardsProgress({ cardId, category, pendingOnly })) {
      console.error("[devlife] Não foi possível salvar o ponto de retomada das fichas neste navegador.");
    }
  }, [cardId, category, pendingOnly]);

  useEffect(() => {
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      const target = event.target;
      if (
        (document.activeElement instanceof Element && document.activeElement.closest(EDITABLE_CONTROLS)) ||
        (target instanceof Element && target.closest(EDITABLE_CONTROLS))
      ) {
        return;
      }

      if (event.key === "/") {
        event.preventDefault();
        searchInputRef.current?.focus();
        return;
      }

      if (viewMode !== "focus" || !card) return;

      if (event.key === "ArrowLeft") {
        event.preventDefault();
        goTo(safeIndex - 1);
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        goTo(safeIndex + 1);
      } else if (event.key === "f" || event.key === "F") {
        event.preventDefault();
        setCardFlipped(!flipped);
      } else if (event.key === "m" || event.key === "M") {
        event.preventDefault();
        toggleMastery();
      } else if (event.key === " ") {
        const buttonOrLink = "button, a[href], summary, [role='button']";
        if (
          (document.activeElement instanceof Element && document.activeElement.closest(buttonOrLink)) ||
          (target instanceof Element && target.closest(buttonOrLink))
        ) {
          return;
        }
        event.preventDefault();
        setCardFlipped(!flipped);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [card, flipped, goTo, safeIndex, setCardFlipped, toggleMastery, viewMode]);

  // Only when the card container itself has focus: nested controls keep their own Enter/Space behavior.
  const onCardKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget) return;
    const interactive = "input, textarea, select, button, [contenteditable='true']";
    if (document.activeElement instanceof Element && document.activeElement.closest(interactive)) return;
    if (event.key === " " || event.key === "Enter") {
      event.preventDefault();
      setCardFlipped(!flipped);
    }
  };

  const announcement = card
    ? flipped
      ? `Resposta exibida. ${card.answerSummary}`
      : `Card ${safeIndex + 1} de ${deck.length}. ${card.categoryLabel}. ${card.question}`
    : "Nenhuma ficha nesta categoria.";

  return (
    <div className="drill-cards-page">
      <Breadcrumb items={[{ label: "Início", to: paths.home }, { label: "Fichas de Treino", to: paths.drillCards }]} />

      <header className="drill-cards-header">
        <div className="drill-cards-header__title">
          <div className="drill-cards-header__icon" aria-hidden="true"><Layers size={24} /></div>
          <div>
            <h1 className="page-title">Fichas de Treino Java</h1>
            <p className="page-subtitle">Memorize a sintaxe essencial com flashcards: leia a pergunta, formule sua resposta e revele o código comentado.</p>
          </div>
        </div>
        <div className="drill-cards-header__actions">
          <span className="drill-cards-progress" role="status">
            {masteredCount} de {totalCards} dominadas · {percent}%
          </span>
          <button type="button" className="drill-cards-button" onClick={shuffleDeck} disabled={deck.length < 2}>
            <Shuffle size={16} aria-hidden="true" />
            Embaralhar Baralho
          </button>
        </div>
      </header>

      <section className="drill-cards-toolbar" aria-label="Busca, modo de visão e filtros das fichas">
        <div className="drill-cards-toolbar__top">
          <div className="drill-cards-search">
            <Search size={17} aria-hidden="true" />
            <label className="visually-hidden" htmlFor="drill-cards-search-input">
              Buscar ficha por pergunta, resposta ou código
            </label>
            <input
              ref={searchInputRef}
              id="drill-cards-search-input"
              type="search"
              value={searchQuery}
              onChange={(event) => {
                setSearchQuery(event.target.value);
                setIndex(0);
              }}
              placeholder="Buscar pergunta, conceito ou trecho Java…"
            />
            {searchQuery ? (
              <button
                type="button"
                className="drill-cards-search__clear"
                aria-label="Limpar busca de fichas"
                title="Limpar busca"
                onClick={clearSearch}
              >
                <X size={15} aria-hidden="true" />
              </button>
            ) : (
              <kbd className="drill-cards-search__hint" aria-hidden="true">/</kbd>
            )}
          </div>

          <div className="drill-view-toggle" role="group" aria-label="Modo de exibição do baralho">
            <button
              type="button"
              className={`drill-cards-button drill-view-toggle__btn${viewMode === "focus" ? " drill-view-toggle__btn--active" : ""}`}
              aria-pressed={viewMode === "focus"}
              onClick={() => setViewMode("focus")}
            >
              <Layers size={15} aria-hidden="true" />
              Modo Foco
            </button>
            <button
              type="button"
              className={`drill-cards-button drill-view-toggle__btn${viewMode === "grid" ? " drill-view-toggle__btn--active" : ""}`}
              aria-pressed={viewMode === "grid"}
              onClick={() => setViewMode("grid")}
            >
              <LayoutGrid size={15} aria-hidden="true" />
              Visão Geral ({deck.length})
            </button>
          </div>
        </div>

        <div className="drill-cards-filter-bar">
          <div className="drill-cards-filters" role="group" aria-label="Filtrar por categoria">
            {FILTERS.map((filter) => {
              const counts = categoryCounts.get(filter.value) ?? { mastered: 0, total: 0 };
              return (
                <button
                  type="button"
                  key={filter.value}
                  className={`drill-cards-chip${category === filter.value ? " drill-cards-chip--active" : ""}`}
                  aria-pressed={category === filter.value}
                  onClick={() => selectCategory(filter.value)}
                >
                  <span>{filter.label}</span>
                  <span className="drill-cards-chip__count">
                    {counts.mastered}/{counts.total}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="drill-cards-pending-filter" role="group" aria-label="Filtrar por estado de domínio">
            <button
              type="button"
              className={`drill-cards-chip${pendingOnly ? " drill-cards-chip--active" : ""}`}
              aria-pressed={pendingOnly}
              onClick={togglePendingOnly}
            >
              <span>Revisar só pendentes</span>
              <span className="drill-cards-chip__count">{totalCards - masteredCount}</span>
            </button>
          </div>
        </div>
      </section>

      {masteryAction ? (
        <p className="drill-cards-undo" role="status" aria-live="polite">
          <span>{masteryAnnouncement}</span>
          <button type="button" onClick={undoMastery}>Desfazer</button>
        </p>
      ) : (
        <p className="visually-hidden" role="status" aria-live="polite">{masteryAnnouncement}</p>
      )}

      <p className="visually-hidden" aria-live="polite" aria-atomic="true">{announcement}</p>

      {card ? (
        viewMode === "grid" ? (
          <section className="drill-overview" aria-labelledby="drill-overview-heading">
            <div className="drill-overview__head">
              <h2 id="drill-overview-heading">
                Índice rápido do baralho ({deck.length} {deck.length === 1 ? "ficha" : "fichas"})
              </h2>
              <span>Selecione qualquer ficha para abrir direto no Modo Foco</span>
            </div>
            <div className="drill-overview-grid">
              {deck.map((item, cardIdx) => {
                const itemMastered = mastered.has(item.id);
                const isCurrent = cardIdx === safeIndex;
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`drill-grid-card${isCurrent ? " drill-grid-card--current" : ""}`}
                    data-category={item.category}
                    onClick={() => openCardFromGrid(cardIdx)}
                  >
                    <div className="drill-grid-card__top">
                      <span className="drill-card-category">{item.categoryLabel}</span>
                      {itemMastered ? (
                        <span className="drill-card-level drill-card-level--done">
                          <CheckCircle2 size={12} aria-hidden="true" />
                          Dominada
                        </span>
                      ) : (
                        <span className={`drill-card-level drill-card-level--${item.difficulty}`}>
                          {DIFFICULTY_LABEL[item.difficulty]}
                        </span>
                      )}
                    </div>
                    <h3 className="drill-grid-card__title">{item.question}</h3>
                    <p className="drill-grid-card__summary">{item.answerSummary}</p>
                    <span className="drill-grid-card__index">
                      Ficha #{cardIdx + 1} · Abrir no foco →
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        ) : (
          <>
            <div className="drill-session-bar" aria-label="Progresso da sessão de estudo">
              <div className="drill-session-bar__meta">
                <strong>Ficha {safeIndex + 1} de {deck.length}</strong>
                <span className="drill-session-bar__sub">
                  {deckMasteredCount} {deckMasteredCount === 1 ? "dominada" : "dominadas"} neste filtro
                </span>
                <span className="drill-session-bar__shortcuts" aria-hidden="true">
                  Espaço / F virar · ← → navegar · M dominar
                </span>
              </div>
              <div
                className="drill-session-bar__track"
                role="progressbar"
                aria-label="Posição na sessão de fichas"
                aria-valuemin={1}
                aria-valuemax={deck.length}
                aria-valuenow={safeIndex + 1}
              >
                <span style={{ width: `${sessionProgressPercent}%` }} />
              </div>
            </div>

            <div className="drill-card-viewport">
              <div
                className={`drill-card-flipper${flipped ? " is-flipped" : ""}`}
                data-category={card.category}
                role="group"
                tabIndex={0}
                aria-roledescription="ficha"
                aria-label={`Ficha ${safeIndex + 1} de ${deck.length}: ${card.categoryLabel}`}
                onKeyDown={onCardKeyDown}
              >
                <section
                  className="drill-card-face drill-card-front"
                  aria-hidden={flipped}
                  inert={flipped}
                  onClick={() => setCardFlipped(true)}
                >
                  <div className="drill-card-meta">
                    <span className="drill-card-category">{card.categoryLabel}</span>
                    <div className="drill-card-meta__right">
                      {isMastered ? <span className="drill-card-level drill-card-level--done">Dominada</span> : null}
                      <span className={`drill-card-level drill-card-level--${card.difficulty}`}>
                        {DIFFICULTY_LABEL[card.difficulty]}
                      </span>
                    </div>
                  </div>
                  <h2 ref={frontHeadingRef} tabIndex={-1} className="drill-card-question">
                    {card.question}
                  </h2>
                  <div className="drill-card-front__footer">
                    <span className="drill-card-hint">
                      Clique na frente ou pressione <kbd>Espaço</kbd> / <kbd>F</kbd> para revelar a resposta
                    </span>
                    <button
                      type="button"
                      className="drill-cards-button drill-card-reveal"
                      onClick={(event) => {
                        event.stopPropagation();
                        setCardFlipped(true);
                      }}
                    >
                      <Eye size={15} aria-hidden="true" />
                      Revelar resposta
                    </button>
                  </div>
                </section>

                <section
                  className="drill-card-face drill-card-back"
                  aria-hidden={!flipped}
                  inert={!flipped}
                >
                  <div className="drill-card-meta">
                    <span className="drill-card-category">{card.categoryLabel}</span>
                    <div className="drill-card-meta__right">
                      <span className={`drill-card-level drill-card-level--${card.difficulty}`}>
                        {DIFFICULTY_LABEL[card.difficulty]}
                      </span>
                      {isMastered ? <span className="drill-card-level drill-card-level--done">Dominada</span> : null}
                    </div>
                  </div>
                  <h2 ref={backHeadingRef} tabIndex={-1} className="drill-card-answer">
                    {card.answerSummary}
                  </h2>
                  <AccessibleCodeBlock key={card.id} codeText={card.codeSnippet} label={`Código da ficha ${card.categoryLabel}`}>
                    <pre className="drill-card-code" tabIndex={0} aria-label={`Código da ficha ${card.categoryLabel}`}>
                      <code>{highlightJava(card.codeSnippet)}</code>
                    </pre>
                  </AccessibleCodeBlock>
                  <div className="drill-card-playground">
                    <div className="drill-card-actions">
                      {consoleCardId !== card.id ? (
                        <button
                          type="button"
                          className="drill-cards-button drill-card-run"
                          onClick={() => setConsoleCardId(card.id)}
                        >
                          <Play size={15} aria-hidden="true" />
                          Simular saída
                        </button>
                      ) : null}
                      <MeetingBridgeButton label="Dúvida de 1:1" buildDraft={() => buildFlashcardDraft(card)} />
                    </div>
                    {consoleCardId === card.id ? (
                      <JavaPlaygroundConsole
                        key={card.id}
                        code={card.codeSnippet}
                        snippetId={card.id}
                        onClose={() => setConsoleCardId(null)}
                      />
                    ) : null}
                  </div>
                  <p className="drill-card-explanation">{card.explanation}</p>
                  {card.practicalTip ? (
                    <div className="drill-card-tip">
                      <Lightbulb size={17} aria-hidden="true" />
                      <p><strong>Dica de ouro:</strong> {card.practicalTip}</p>
                    </div>
                  ) : null}
                  <div className="drill-card-back__footer">
                    <button
                      type="button"
                      className="drill-cards-button drill-card-unflip"
                      onClick={() => setCardFlipped(false)}
                    >
                      <RotateCcw size={15} aria-hidden="true" />
                      ← Ver pergunta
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
                  </div>
                </section>
              </div>
            </div>

            <nav className="drill-cards-controls" aria-label="Navegação das fichas">
              <button
                type="button"
                className="drill-cards-button"
                onClick={() => goTo(safeIndex - 1)}
                disabled={safeIndex === 0}
              >
                ← Anterior
              </button>
              <span className="drill-cards-counter">Card {safeIndex + 1} de {deck.length}</span>
              <button
                type="button"
                className="drill-cards-button"
                onClick={() => goTo(safeIndex + 1)}
                disabled={safeIndex >= deck.length - 1}
              >
                Próximo →
              </button>
              {!flipped && (
                <button
                  type="button"
                  className={`drill-cards-button drill-cards-master${isMastered ? " drill-cards-master--on" : ""}`}
                  aria-pressed={isMastered}
                  onClick={toggleMastery}
                >
                  <Check size={16} aria-hidden="true" />
                  {isMastered ? "Desmarcar como Dominado" : "Marcar como Dominado"}
                </button>
              )}
            </nav>
          </>
        )
      ) : (
        <div className="drill-cards-empty" role="status">
          {searchQuery ? (
            <>
              <p>Nenhuma ficha corresponde à busca “{searchQuery}”.</p>
              <div className="drill-cards-empty__actions">
                <button type="button" className="drill-cards-button" onClick={clearSearch}>
                  Limpar busca
                </button>
                {pendingOnly && (
                  <button type="button" className="drill-cards-button" onClick={togglePendingOnly}>
                    Revisar todas as fichas
                  </button>
                )}
              </div>
            </>
          ) : pendingOnly && masteredCount === totalCards ? (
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
