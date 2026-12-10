import {
  BookMarked,
  CornerDownLeft,
  FileText,
  Moon,
  Palette,
  Search,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { useNavigate } from "react-router-dom";
import { useAsyncData } from "../../hooks/useAsyncData";
import { useAuth } from "../../hooks/useAuth";
import { useDebouncedValue } from "../../hooks/useDebouncedValue";
import { searchTypeLabels } from "../../i18n/ptBR";
import { navigationFor } from "../../platform/experience/navigation";
import { isManager } from "../../platform/identity/permissions";
import { toggleThemePreview, useThemePreview } from "../../platform/theme/themePreview";
import { getSearchTargetPath, paths } from "../../routes";
import { getAllTerms } from "../../services/apprenticeGlossaryService";
import { searchKnowledge } from "../../services/searchService";
import { useCommandBar } from "../search/commandBarContext";
import {
  buildActionItems,
  buildGlossaryItems,
  buildNavigationItems,
  filterPaletteItems,
  flattenSections,
  moveSelection,
  type PaletteGroupId,
  type PaletteItem,
} from "./commandPaletteModel";

const CONTENT_LIMIT = 5;
const RESULTS_ID = "command-palette-results";

const GROUP_ICONS: Record<PaletteGroupId, LucideIcon> = {
  navigation: Search,
  glossary: BookMarked,
  content: FileText,
  actions: Palette,
};

function PaletteDialog({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const { session, mode } = useAuth();
  const corporateTheme = useThemePreview();
  const inputRef = useRef<HTMLInputElement>(null);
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
  const typed = useDebouncedValue(query.trim());
  const { data: knowledge } = useAsyncData(searchKnowledge, learner ? typed : "");
  const contentItems = useMemo<PaletteItem[]>(
    () =>
      (knowledge?.groups ?? [])
        .filter((group) => group.type === "concept" || group.type === "area")
        .flatMap((group) => group.results)
        .slice(0, CONTENT_LIMIT)
        .map((result) => {
          const path = getSearchTargetPath(result.target);

          return {
            id: `content:${result.key}`,
            group: "content",
            label: result.title,
            hint: searchTypeLabels[result.type],
            target: result.target.kind === "external" ? { kind: "external", url: path } : { kind: "route", to: path },
          };
        }),
    [knowledge],
  );

  const sections = useMemo(
    () => filterPaletteItems(baseItems, query, typed ? contentItems : []),
    [baseItems, query, typed, contentItems],
  );
  const flat = useMemo(() => flattenSections(sections), [sections]);
  const selected = Math.min(activeIndex, Math.max(flat.length - 1, 0));
  const optionId = (index: number) => `${baseId}-option-${index}`;

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    document.getElementById(`${baseId}-option-${selected}`)?.scrollIntoView({ block: "nearest" });
  }, [baseId, selected, sections]);

  const run = (item: PaletteItem | undefined) => {
    if (!item) return;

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
      setActiveIndex(moveSelection(selected, event.key === "ArrowDown" ? 1 : -1, flat.length));
    } else if (event.key === "Enter") {
      event.preventDefault();
      run(flat[selected]);
    } else if (event.key === "Tab") {
      // The input is the only stop: focus stays inside the dialog.
      event.preventDefault();
    }
  };

  return (
    <div className="command-palette-backdrop" onMouseDown={onClose}>
      <div
        className="command-palette-modal"
        role="dialog"
        aria-modal="true"
        aria-label="Paleta de comandos"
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
            aria-activedescendant={flat.length > 0 ? optionId(selected) : undefined}
            aria-label="Buscar comandos, páginas e conceitos"
            autoComplete="off"
            spellCheck={false}
            onChange={(event) => {
              setQuery(event.target.value);
              setActiveIndex(0);
            }}
          />
        </div>

        <div id={RESULTS_ID} role="listbox" aria-label="Resultados" className="command-palette-results">
          {sections.map((section) => {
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
                      <span className="command-palette-item__label">{item.label}</span>
                      {item.hint ? <span className="command-palette-item__hint">{item.hint}</span> : null}
                      {active ? <CornerDownLeft size={14} aria-hidden="true" /> : null}
                    </div>
                  );
                })}
              </div>
            );
          })}
          {flat.length === 0 ? (
            <p className="command-palette-empty" role="status">
              Nenhum resultado para “{query.trim()}”.
            </p>
          ) : null}
        </div>

        <p className="visually-hidden" role="status" aria-live="polite">
          {flat.length === 0 ? "Nenhum resultado" : `${flat.length} ${flat.length === 1 ? "resultado" : "resultados"}`}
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
  const { isOpen, open, close } = useCommandBar();
  const { signedIn } = useAuth();
  const returnFocusTo = useRef<HTMLElement | null>(null);
  const wasOpen = useRef(false);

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

  // Focus goes back to whatever had it before the palette opened. A layout effect runs before the
  // dialog's own effect moves the focus into the input.
  useLayoutEffect(() => {
    if (isOpen && !wasOpen.current) {
      returnFocusTo.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    } else if (!isOpen && wasOpen.current) {
      returnFocusTo.current?.focus();
      returnFocusTo.current = null;
    }

    wasOpen.current = isOpen;
  }, [isOpen]);

  return signedIn && isOpen ? <PaletteDialog onClose={close} /> : null;
}
