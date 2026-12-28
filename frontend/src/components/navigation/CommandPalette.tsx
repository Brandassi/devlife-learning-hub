import {
  BookMarked,
  CornerDownLeft,
  FileText,
  Moon,
  Palette,
  Search,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { useNavigate } from "react-router-dom";
import { useDialogFocus } from "../../hooks/useDialogFocus";
import { useAsyncData } from "../../hooks/useAsyncData";
import { useAuth } from "../../hooks/useAuth";
import { useDebouncedValue } from "../../hooks/useDebouncedValue";
import { navigationFor } from "../../platform/experience/navigation";
import { isManager } from "../../platform/identity/permissions";
import { toggleThemePreview, useThemePreview } from "../../platform/theme/themePreview";
import { paths } from "../../routes";
import { getAllTerms } from "../../services/apprenticeGlossaryService";
import { searchKnowledge } from "../../services/searchService";
import type { ExcerptPart } from "../../types/Search";
import { useCommandBar } from "../search/commandBarContext";
import {
  buildActionItems,
  buildGlossaryItems,
  buildKnowledgeItems,
  buildNavigationItems,
  derivePaletteSearchState,
  filterPaletteItems,
  flattenSections,
  highlightQuery,
  moveSelection,
  type PaletteGroupId,
  type PaletteItem,
} from "./commandPaletteModel";

const RESULTS_ID = "command-palette-results";

const GROUP_ICONS: Record<PaletteGroupId, LucideIcon> = {
  navigation: Search,
  glossary: BookMarked,
  content: FileText,
  actions: Palette,
};

function HighlightedText({ text, query }: { text: string; query: string }) {
  return (
    <>
      {highlightQuery(text, query).map((part, index) =>
        part.match ? <mark key={index}>{part.text}</mark> : <span key={index}>{part.text}</span>,
      )}
    </>
  );
}

function HighlightedExcerpt({ parts }: { parts: ExcerptPart[] }) {
  return (
    <>
      {parts.map((part, index) =>
        part.match ? <mark key={index}>{part.text}</mark> : <span key={index}>{part.text}</span>,
      )}
    </>
  );
}

function PaletteDialog({
  onClose,
  onSelect,
}: {
  onClose: () => void;
  onSelect: () => void;
}) {
  const navigate = useNavigate();
  const { session, mode } = useAuth();
  const corporateTheme = useThemePreview();
  const inputRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const baseId = useId();
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const learner = !isManager(session);

  const navigationEntries = useMemo(
    () => navigationFor(mode ?? undefined, session).flatMap((group) => group.items),
    [mode, session],
  );
  const iconByRoute = useMemo(
    () => new Map<string, LucideIcon>(navigationEntries.map((entry) => [`navigation:${entry.to}`, entry.icon])),
    [navigationEntries],
  );
  const baseItems = useMemo(
    () => [
      ...buildNavigationItems(navigationEntries),
      ...buildGlossaryItems(getAllTerms(), paths.glossary),
      ...buildActionItems(corporateTheme),
    ],
    [navigationEntries, corporateTheme],
  );

  // Lessons and areas from the knowledge search; the manager has no access to those pages.
  const trimmedQuery = query.trim();
  const typed = useDebouncedValue(trimmedQuery);
  const { data: knowledge, loading: knowledgeLoading } = useAsyncData(
    searchKnowledge,
    learner ? typed : "",
  );
  const isQueryPending =
    trimmedQuery !== "" &&
    (trimmedQuery !== typed || (learner && knowledgeLoading));
  const contentItems = useMemo<PaletteItem[]>(
    () => buildKnowledgeItems(knowledge?.groups ?? []),
    [knowledge],
  );

  const sections = useMemo(
    () => filterPaletteItems(baseItems, query, !isQueryPending && typed ? contentItems : []),
    [baseItems, query, isQueryPending, typed, contentItems],
  );
  const flat = useMemo(() => flattenSections(sections), [sections]);
  const searchState = derivePaletteSearchState({
    query,
    debouncedQuery: typed,
    learner,
    knowledgeLoading,
    resultCount: flat.length,
  });
  const selected = Math.min(activeIndex, Math.max(flat.length - 1, 0));
  const optionId = (index: number) => `${baseId}-option-${index}`;

  useDialogFocus(dialogRef, onClose, true, inputRef);

  useEffect(() => {
    document.getElementById(`${baseId}-option-${selected}`)?.scrollIntoView({ block: "nearest" });
  }, [baseId, selected, sections]);

  const run = (item: PaletteItem | undefined) => {
    if (!item || searchState.isSearching) return;

    onSelect();
    onClose();

    if (item.target.kind === "route") {
      navigate(item.target.to);
    } else if (item.target.kind === "external") {
      window.open(item.target.url, "_blank", "noopener,noreferrer");
    } else if (item.target.actionId === "toggle-theme") {
      toggleThemePreview();
    } else {
      toggleThemePreview(!corporateTheme);
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (searchState.isSearching) return;
      setActiveIndex(moveSelection(selected, event.key === "ArrowDown" ? 1 : -1, flat.length));
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (!searchState.canExecuteSelection) return;
      run(flat[selected]);
    } else if (event.key === "Tab") {
      // The input is the only stop: focus stays inside the dialog.
      event.preventDefault();
    }
  };

  return (
    <div className="command-palette-backdrop" onMouseDown={onClose}>
      <div
        ref={dialogRef}
        className="command-palette-modal"
        role="dialog"
        aria-modal="true"
        aria-label="Paleta de comandos"
        tabIndex={-1}
        onMouseDown={(event) => event.stopPropagation()}
        onKeyDown={onKeyDown}
      >
        <div className="command-palette-search">
          <Search size={18} aria-hidden="true" />
          <input
            ref={inputRef}
            type="search"
            className="command-palette-input"
            placeholder="Digite um comando, página ou conceito..."
            value={query}
            role="combobox"
            aria-expanded="true"
            aria-autocomplete="list"
            aria-controls={RESULTS_ID}
            aria-activedescendant={!searchState.isSearching && flat.length > 0 ? optionId(selected) : undefined}
            aria-label="Buscar comandos, páginas e conceitos"
            autoComplete="off"
            spellCheck={false}
            onChange={(event) => {
              setQuery(event.target.value);
              setActiveIndex(0);
            }}
          />
        </div>

        <div
          id={RESULTS_ID}
          role="listbox"
          aria-label="Resultados"
          aria-busy={searchState.isSearching || undefined}
          className="command-palette-results"
        >
          {searchState.isSearching && (
            <p className="command-palette-loading command-palette-empty" role="status">
              Buscando resultados para “{searchState.trimmedQuery}”…
            </p>
          )}
          {!searchState.isSearching && sections.map((section) => {
            const headingId = `${baseId}-group-${section.group}`;
            const Icon = GROUP_ICONS[section.group];

            return (
              <div key={section.group} className="command-palette-group" role="group" aria-labelledby={headingId}>
                <p className="command-palette-group__title" id={headingId}>{section.label}</p>
                {section.items.map((item) => {
                  const index = flat.indexOf(item);
                  const active = index === selected;
                  const ItemIcon = (section.group === "navigation" ? iconByRoute.get(item.id) : undefined)
                    ?? (item.id === "actions:toggle-theme" ? Moon : Icon);

                  return (
                    <div
                      key={item.id}
                      id={optionId(index)}
                      role="option"
                      aria-selected={active}
                      className={`command-palette-item${active ? " command-palette-item--active" : ""}`}
                      onMouseMove={() => active || setActiveIndex(index)}
                      onClick={() => run(item)}
                    >
                      <ItemIcon size={16} aria-hidden="true" />
                      <span className="command-palette-item__body">
                        <span className="command-palette-item__label">
                          <HighlightedText text={item.label} query={typed} />
                        </span>
                        {item.excerpt ? (
                          <span className="command-palette-item__excerpt">
                            <HighlightedExcerpt parts={item.excerpt} />
                          </span>
                        ) : item.description ? (
                          <span className="command-palette-item__excerpt">
                            <HighlightedText text={item.description} query={typed} />
                          </span>
                        ) : null}
                      </span>
                      <span className="command-palette-item__type">{item.typeLabel}</span>
                      {item.hint ? <span className="command-palette-item__hint">{item.hint}</span> : null}
                      {active ? <CornerDownLeft size={14} aria-hidden="true" /> : null}
                    </div>
                  );
                })}
              </div>
            );
          })}
          {searchState.showEmptyState ? (
            <p className="command-palette-empty" role="status">
              Não encontrei resultados para “{query.trim()}”. Tente buscar por outro termo.
            </p>
          ) : null}
        </div>

        <p className="visually-hidden" role="status" aria-live="polite">
          {searchState.liveStatusText}
        </p>

        <footer className="command-palette-footer" aria-hidden="true">
          <span><kbd>↑</kbd><kbd>↓</kbd> para navegar</span>
          <span><kbd>↵</kbd> para selecionar</span>
          <span><kbd>esc</kbd> para fechar</span>
        </footer>
      </div>
    </div>
  );
}

// The global command palette: Ctrl/Cmd + K opens it on any page of the signed-in app.
export default function CommandPalette() {
  const { isOpen, open, close, notifySelection } = useCommandBar();
  const { signedIn } = useAuth();

  useEffect(() => {
    if (!signedIn) return undefined;

    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        if (isOpen) close();
        else open();
      } else if (event.key === "Escape" && isOpen) {
        close();
      }
    };

    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [signedIn, isOpen, open, close]);

  return signedIn && isOpen ? <PaletteDialog onClose={close} onSelect={notifySelection} /> : null;
}
