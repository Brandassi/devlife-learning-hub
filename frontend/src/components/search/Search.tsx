import { useEffect, useRef, useState } from "react";
import type { FormEvent, KeyboardEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAsyncData } from "../../hooks/useAsyncData";
import { useDebouncedValue } from "../../hooks/useDebouncedValue";
import {
  searchActionLabels,
  searchGroupLabels,
  searchTypeLabels,
  plural,
} from "../../i18n/ptBR";
import { getSearchTargetPath, paths } from "../../routes";
import { getKnowledgeInsights } from "../../services/knowledgeService";
import { searchKnowledge } from "../../services/searchService";
import { colors } from "../../theme";
import type {
  ExcerptPart,
  SearchGroup,
  SearchResult,
  SearchResultType,
} from "../../types/Search";
import { conceptStatusMeta } from "../../utils/status";
import Button from "../ui/Button";
import ConceptChip from "../ui/ConceptChip";
import StatusDot from "../ui/StatusDot";

interface SearchProps {
  placeholder?: string;
  autoFocus?: boolean;
  onNavigate?: () => void;
}

const SUGGESTIONS_LIMIT = 5;
// Results shown per category before "Mostrar todos".
const GROUP_LIMIT = 4;

function Excerpt({ parts }: { parts: ExcerptPart[] }) {
  return (
    <p className="search-card__excerpt">
      {parts.map((part, index) =>
        part.match ? (
          <mark key={index}>{part.text}</mark>
        ) : (
          <span key={index}>{part.text}</span>
        ),
      )}
    </p>
  );
}

function ResultAction({ result }: { result: SearchResult }) {
  const label = searchActionLabels[result.type];
  const path = getSearchTargetPath(result.target);

  if (result.target.kind === "external") {
    return (
      <Button
        href={path}
        target="_blank"
        rel="noopener noreferrer"
        size="sm"
        variant="neutral"
        aria-label={`${label}: ${result.title}. Abre em uma nova aba`}
      >
        {label}
      </Button>
    );
  }

  return (
    <Button
      to={path}
      size="sm"
      variant={result.type === "concept" ? "primary" : "neutral"}
      aria-label={`${label}: ${result.title}`}
    >
      {label}
    </Button>
  );
}

function SearchResultCard({
  result,
  active,
  activeRef,
}: {
  result: SearchResult;
  active: boolean;
  activeRef: React.RefObject<HTMLLIElement | null>;
}) {
  const status = result.status ? conceptStatusMeta[result.status] : null;
  const related = result.related ?? [];

  return (
    <li
      ref={active ? activeRef : undefined}
      className={`search__result search-card${active ? " search__result--active" : ""}`}
    >
      <div className="search-card__head">
        <span className="search-card__type" data-type={result.type}>
          {searchTypeLabels[result.type]}
        </span>

        {result.source && (
          <span className="search-card__source">{result.source}</span>
        )}
      </div>

      <h3 className="search-card__title">
        <span>{result.title}</span>

        {result.status && <StatusDot status={result.status} />}

        {status && (
          <span className="search-card__status" style={{ color: status.color }}>
            {status.label}
          </span>
        )}

        {result.area && (
          <span className="search-card__source">{result.area}</span>
        )}
      </h3>

      {result.concept && (
        <p className="search-card__concept">
          {result.otherConcepts > 0 ? "Usado em " : "Conceito: "}
          <Link to={paths.concept(result.concept.id)}>{result.concept.title}</Link>
          {result.otherConcepts > 0 &&
            ` e mais ${result.otherConcepts} ${plural(result.otherConcepts, "conceito", "conceitos")}`}
        </p>
      )}

      {result.excerpt && result.excerpt.length > 0 && (
        <Excerpt parts={result.excerpt} />
      )}

      {related.length > 0 && (
        <div className="search__related">
          <ul className="chip-list" aria-label="Conceitos relacionados">
            {related.map((item) => (
              <li key={item.id}>
                <ConceptChip concept={item} />
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="search-card__actions">
        <ResultAction result={result} />
      </div>
    </li>
  );
}

export default function Search({
  placeholder = "Buscar no conhecimento",
  autoFocus = false,
  onNavigate,
}: SearchProps) {
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const [expanded, setExpanded] = useState<
    Partial<Record<SearchResultType, boolean>>
  >({});
  const trimmedQuery = query.trim();
  const term = useDebouncedValue(trimmedQuery);
  const { data: response, loading } = useAsyncData(searchKnowledge, term);
  const { data: insights } = useAsyncData(getKnowledgeInsights);
  const activeRef = useRef<HTMLLIElement | null>(null);
  const followActive = useRef(false);

  const suggestions = (insights?.mostConnected ?? [])
    .filter((concept) => concept.connections > 0)
    .slice(0, SUGGESTIONS_LIMIT);
  const isPending = trimmedQuery !== "" && (trimmedQuery !== term || loading);
  const hasResults = Boolean(trimmedQuery) && !isPending && response !== undefined;

  // What is on screen, so the arrow keys move through exactly that.
  const shown: SearchGroup[] = hasResults
    ? response.groups.map((group) => ({
        type: group.type,
        results: expanded[group.type]
          ? group.results
          : group.results.slice(0, GROUP_LIMIT),
      }))
    : [];
  const ordered = shown.flatMap((group) => group.results);
  const activeResult = ordered[Math.min(activeIndex, ordered.length - 1)];

  // Only the arrow keys scroll to the active result: typing must not move the page.
  useEffect(() => {
    if (followActive.current) {
      followActive.current = false;
      activeRef.current?.scrollIntoView({ block: "nearest" });
    }
  }, [activeIndex]);

  function handleSubmit(event: FormEvent) {
    event.preventDefault();

    if (isPending || !activeResult) {
      return;
    }

    if (activeResult.target.kind === "external") {
      window.open(activeResult.target.url, "_blank", "noopener,noreferrer");
    } else {
      navigate(getSearchTargetPath(activeResult.target));
      onNavigate?.();
    }
  }

  function handleKeyDown(event: KeyboardEvent) {
    if (ordered.length === 0) {
      return;
    }

    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;

      followActive.current = true;
      setActiveIndex(
        (current) =>
          (Math.min(current, ordered.length - 1) + step + ordered.length) %
          ordered.length,
      );
    }
  }

  const suggestionList = suggestions.length > 0 && (
    <ul className="chip-list" style={{ marginTop: "12px" }}>
      {suggestions.map((item) => (
        <li key={item.id}>
          <button
            type="button"
            className="chip"
            onClick={() => setQuery(item.title)}
          >
            {item.title}
          </button>
        </li>
      ))}
    </ul>
  );

  return (
    <div
      role="search"
      onClick={(event) => {
        if ((event.target as HTMLElement).closest("a:not([target])")) {
          onNavigate?.();
        }
      }}
    >
      <form onSubmit={handleSubmit}>
        <input
          type="search"
          autoFocus={autoFocus}
          value={query}
          onKeyDown={handleKeyDown}
          onChange={(event) => {
            setQuery(event.target.value);
            setActiveIndex(0);
            setExpanded({});
          }}
          placeholder={placeholder}
          aria-label={placeholder}
          className="search__input"
        />
      </form>

      {!query.trim() && suggestions.length > 0 && (
        <div style={{ marginTop: "16px" }}>
          <span className="eyebrow">Experimente explorar</span>
          {suggestionList}
        </div>
      )}

      {isPending && (
        <p className="search__summary" role="status" aria-live="polite">
          Buscando resultados…
        </p>
      )}

      {hasResults && response.total === 0 && (
        <div style={{ marginTop: "16px" }}>
          <p style={{ color: colors.textSecondary }}>Nenhum resultado encontrado</p>

          {suggestions.length > 0 && (
            <>
              <p
                style={{
                  marginTop: "16px",
                  color: colors.textSecondary,
                  fontSize: "14px",
                }}
              >
                Experimente um dos conceitos mais conectados:
              </p>
              {suggestionList}
            </>
          )}
        </div>
      )}

      {hasResults && response.total > 0 && (
        <p className="search__summary" role="status">
          {response.total} {plural(response.total, "resultado", "resultados")}
        </p>
      )}

      {hasResults &&
        response.groups.map((group, index) => {
          const visible = shown[index].results;
          const hidden = group.results.length - visible.length;

          return (
            <section key={group.type} aria-label={searchGroupLabels[group.type]}>
              <h2 className="eyebrow search__group-title">
                {searchGroupLabels[group.type]} ({group.results.length})
              </h2>

              <ul className="search__results">
                {visible.map((result) => (
                  <SearchResultCard
                    key={result.key}
                    result={result}
                    active={result === activeResult}
                    activeRef={activeRef}
                  />
                ))}
              </ul>

              {group.results.length > GROUP_LIMIT && (
                <Button
                  size="sm"
                  variant="neutral"
                  subtle
                  className="search__toggle"
                  aria-expanded={hidden === 0}
                  onClick={() =>
                    setExpanded((state) => ({
                      ...state,
                      [group.type]: !state[group.type],
                    }))
                  }
                >
                  {hidden === 0
                    ? "Mostrar menos"
                    : `Mostrar todos (${group.results.length})`}
                </Button>
              )}
            </section>
          );
        })}
    </div>
  );
}
