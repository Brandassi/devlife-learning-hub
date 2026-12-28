import { BookMarked, Lightbulb, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import Breadcrumb from "../../components/ui/Breadcrumb";
import AccessibleCodeBlock from "../../components/code/AccessibleCodeBlock";
import { paths } from "../../routes";
import {
  deleteCustomTerm,
  getAllTerms,
} from "../../services/apprenticeGlossaryService";
import type { GlossaryTerm } from "../../types/glossary";
import AddTermModal from "./AddTermModal";

const GLOSSARY_PAGE_SIZE = 6;
const MODAL_CLOSE_CLICK_SHIELD_MS = 400;
const QUERY_SYNC_DEBOUNCE_MS = 150;

function normalize(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("pt-BR")
    .trim();
}

function matches(item: GlossaryTerm, query: string, category: string | null): boolean {
  if (category && item.category !== category) return false;
  if (!query) return true;
  const searchable = normalize([
    item.term,
    item.category,
    item.simpleDefinition,
    item.everydayAnalogy,
    item.technicalContext,
    item.codeSnippet ?? "",
    ...(item.tags ?? []),
  ].join(" "));
  return searchable.includes(query);
}

export default function GlossaryView() {
  const [searchParams, setSearchParams] = useSearchParams();
  const urlQuery = searchParams.get("q") ?? "";
  const [queryInput, setQueryInput] = useState(urlQuery);
  const query = queryInput;
  const selectedCategory = searchParams.get("categoria");
  const selectedTermId = searchParams.get("termo");
  const [allTerms, setAllTerms] = useState<GlossaryTerm[]>(() => getAllTerms());
  const [modalOpen, setModalOpen] = useState(false);
  const [termToEdit, setTermToEdit] = useState<GlossaryTerm | undefined>();
  const [termToDelete, setTermToDelete] = useState<GlossaryTerm | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const openerRef = useRef<HTMLButtonElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const isComposingRef = useRef(false);
  const querySyncTimerRef = useRef<number | undefined>(undefined);
  const modalCloseShieldUntilRef = useRef(0);

  useEffect(() => {
    if (document.activeElement !== searchInputRef.current && urlQuery !== queryInput) {
      setQueryInput(urlQuery);
    }
  }, [queryInput, urlQuery]);

  useEffect(() => () => window.clearTimeout(querySyncTimerRef.current), []);

  const categories = useMemo(() => [...new Set(allTerms.map((item) => item.category))], [allTerms]);
  const terms = useMemo(
    () => allTerms.filter((item) => matches(item, normalize(query), selectedCategory)),
    [allTerms, query, selectedCategory],
  );
  const selectedTermIndex = terms.findIndex((item) => item.id === selectedTermId);
  const requestedLimit = Number.parseInt(searchParams.get("limite") ?? "", 10);
  const visibleCount = Math.max(
    GLOSSARY_PAGE_SIZE,
    Number.isSafeInteger(requestedLimit) && requestedLimit > 0
      ? requestedLimit
      : GLOSSARY_PAGE_SIZE,
    selectedTermIndex + 1,
  );
  const visibleTerms = terms.slice(0, visibleCount);

  function updateSearchParams(
    update: (params: URLSearchParams) => void,
    replace = true,
  ) {
    const next = new URLSearchParams(searchParams);
    update(next);
    setSearchParams(next, { replace });
  }

  function syncQueryToUrl(value: string) {
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current);
        if (value) next.set("q", value);
        else next.delete("q");
        next.delete("termo");
        next.delete("limite");
        return next;
      },
      { replace: true },
    );
  }

  function scheduleQueryUrlSync(value: string) {
    window.clearTimeout(querySyncTimerRef.current);
    querySyncTimerRef.current = window.setTimeout(() => {
      querySyncTimerRef.current = undefined;
      if (!isComposingRef.current) {
        syncQueryToUrl(value);
      }
    }, QUERY_SYNC_DEBOUNCE_MS);
  }

  function changeQuery(value: string) {
    setQueryInput(value);
    if (!isComposingRef.current) {
      scheduleQueryUrlSync(value);
    }
  }

  function changeCategory(category: string | null) {
    updateSearchParams((next) => {
      if (category) next.set("categoria", category);
      else next.delete("categoria");
      next.delete("termo");
      next.delete("limite");
    });
  }

  function toggleTerm(id: string) {
    updateSearchParams(
      (next) => {
        if (next.get("termo") === id) next.delete("termo");
        else next.set("termo", id);
      },
      false,
    );
  }

  function showMoreTerms() {
    updateSearchParams((next) => {
      next.set("limite", String(Math.min(terms.length, visibleCount + GLOSSARY_PAGE_SIZE)));
    });
  }

  useEffect(() => {
    if (selectedTermId) {
      document.getElementById(`glossary-term-${selectedTermId}`)?.scrollIntoView({ block: "start" });
    }
  }, [selectedTermId]);

  const closeModal = () => {
    modalCloseShieldUntilRef.current = Date.now() + MODAL_CLOSE_CLICK_SHIELD_MS;
    setModalOpen(false);
    setTermToEdit(undefined);
    window.setTimeout(() => openerRef.current?.focus(), 0);
  };

  const guardPostModalInteraction = (event: { preventDefault: () => void; stopPropagation: () => void }) => {
    if (!modalOpen && Date.now() < modalCloseShieldUntilRef.current) {
      event.preventDefault();
      event.stopPropagation();
    }
  };

  const handleSaved = (created: GlossaryTerm) => {
    setAllTerms(getAllTerms());
    setAnnouncement(`${termToEdit ? "Conceito atualizado" : "Conceito cadastrado"}: "${created.term}".`);
    closeModal();
  };

  const handleDelete = (item: GlossaryTerm) => {
    if (!deleteCustomTerm(item.id)) {
      setAnnouncement(`Não foi possível excluir o conceito "${item.term}".`);
      return;
    }

    setAllTerms(getAllTerms());
    const remaining = getAllTerms();
    updateSearchParams((next) => {
      if (next.get("termo") === item.id) next.delete("termo");
      if (next.get("categoria") && !remaining.some((term) => term.category === next.get("categoria"))) {
        next.delete("categoria");
      }
    });
    setAnnouncement(`Conceito "${item.term}" excluído.`);
    setTermToDelete(null);
  };

  return (
    <div
      className="glossary-page"
      onClickCapture={guardPostModalInteraction}
      onMouseDownCapture={guardPostModalInteraction}
    >
      <Breadcrumb items={[{ label: "Início", to: paths.home }, { label: "Glossário do Aprendiz", to: paths.glossary }]} />
      <header className="glossary-hero">
        <div className="glossary-hero__icon" aria-hidden="true"><BookMarked size={25} /></div>
        <div>
          <span className="glossary-eyebrow">DICIONÁRIO DE T.I. E ARQUITETURA</span>
          <h1 className="page-title">Glossário do Aprendiz</h1>
          <p className="page-subtitle">Termos de engenharia explicados com calma, exemplos do dia a dia e conexões com o que você pratica na DevLife. Dúvidas fazem parte do aprendizado.</p>
        </div>
      </header>

      <section className="glossary-controls" aria-label="Buscar termos">
        <div className="glossary-toolbar">
          <label className="glossary-search">
            <Search size={19} aria-hidden="true" />
            <span className="visually-hidden">Buscar por termo, explicação ou palavra-chave</span>
            <input
              ref={searchInputRef}
              type="search"
              value={query}
              onCompositionStart={() => {
                isComposingRef.current = true;
              }}
              onCompositionEnd={(event) => {
                isComposingRef.current = false;
                scheduleQueryUrlSync(event.currentTarget.value);
              }}
              onChange={(event) => changeQuery(event.target.value)}
              placeholder="Buscar um termo ou palavra-chave…"
            />
          </label>
          <button type="button" ref={openerRef} className="glossary-add-button" onClick={() => { setTermToEdit(undefined); setModalOpen(true); }}>
            <Plus size={17} aria-hidden="true" />
            Novo Conceito
          </button>
        </div>
        <div className="glossary-filters" role="group" aria-label="Filtrar por categoria">
          <button type="button" className={`glossary-filter${selectedCategory === null ? " glossary-filter--active" : ""}`}
            aria-pressed={selectedCategory === null} onClick={() => changeCategory(null)}>Todas</button>
          {categories.map((category) => (
            <button type="button" key={category}
              className={`glossary-filter${selectedCategory === category ? " glossary-filter--active" : ""}`}
              aria-pressed={selectedCategory === category}
              onClick={() => changeCategory(selectedCategory === category ? null : category)}>{category}</button>
          ))}
        </div>
        <p className="glossary-result-count" aria-live="polite">
          Exibindo {visibleTerms.length} de {terms.length} termos encontrados
        </p>
        {visibleTerms.length > 0 && (
          <nav className="glossary-index" aria-label="Índice dos termos exibidos">
            {visibleTerms.map((item) => (
              <button
                type="button"
                key={item.id}
                aria-pressed={selectedTermId === item.id}
                onClick={() => toggleTerm(item.id)}
              >
                {item.term}
              </button>
            ))}
          </nav>
        )}
        <p className="visually-hidden" role="status" aria-live="polite">{announcement}</p>
      </section>

      {terms.length ? (
        <div className="glossary-grid">
          {visibleTerms.map((item) => {
            const expanded = selectedTermId === item.id;

            return (
            <article className="glossary-card" id={`glossary-term-${item.id}`} key={item.id}>
              <header className="glossary-card__header">
                <h2>{item.term}</h2>
                <div className="glossary-card__badges">
                  <span>{item.category}</span>
                  {item.isCustom ? <span className="glossary-badge--custom">Autoral</span> : null}
                </div>
                {item.isCustom ? (
                  <div className="glossary-card__actions">
                    <button type="button" className="glossary-card__edit-btn" aria-label={`Editar conceito: ${item.term}`}
                      onClick={() => { setTermToEdit(item); setModalOpen(true); }}>
                      <Pencil size={16} aria-hidden="true" />
                    </button>
                    <button type="button" className="glossary-card__delete-btn" aria-label={`Excluir conceito: ${item.term}`}
                      onClick={() => setTermToDelete(item)}>
                      <Trash2 size={16} aria-hidden="true" />
                    </button>
                  </div>
                ) : null}
                <button
                  type="button"
                  className="glossary-card__toggle"
                  aria-expanded={expanded}
                  aria-controls={`glossary-details-${item.id}`}
                  onClick={() => toggleTerm(item.id)}
                >
                  {expanded ? "Recolher detalhes" : "Ver detalhes"}
                </button>
              </header>
              {termToDelete?.id === item.id && (
                <div className="glossary-card__delete-confirm" role="status" aria-live="polite">
                  <p>Excluir o conceito autoral “{item.term}”? Essa ação não pode ser desfeita.</p>
                  <div>
                    <button type="button" onClick={() => handleDelete(item)}>Confirmar exclusão</button>
                    <button type="button" onClick={() => setTermToDelete(null)}>Cancelar</button>
                  </div>
                </div>
              )}
              <div className="glossary-card__details" id={`glossary-details-${item.id}`} hidden={!expanded}>
                {expanded && <>
              <div className="glossary-card__section">
                <h3>Em palavras simples</h3>
                <p>{item.simpleDefinition}</p>
              </div>
              <div className="glossary-card__analogy">
                <Lightbulb size={17} aria-hidden="true" />
                <div><h3>Uma analogia</h3><p>{item.everydayAnalogy}</p></div>
              </div>
              {item.codeSnippet ? (
                <AccessibleCodeBlock codeText={item.codeSnippet} label={`Exemplo de código: ${item.term}`}>
                  <pre className="glossary-card__code" tabIndex={0} aria-label={`Exemplo de código: ${item.term}`}>
                    <code>{item.codeSnippet}</code>
                  </pre>
                </AccessibleCodeBlock>
              ) : null}
              <footer className="glossary-card__context">
                <strong>{item.isCustom ? "Onde vejo no dia a dia" : "Onde aparece na DevLife"}</strong>
                <p>{item.technicalContext}</p>
              </footer>
              {item.tags?.length ? (
                <ul className="glossary-card__tags" aria-label="Palavras-chave">
                  {item.tags.map((tag) => <li key={tag}>{tag}</li>)}
                </ul>
              ) : null}
                </>}
              </div>
            </article>
            );
          })}
        </div>
      ) : (
        <div className="glossary-empty" role="status">
          <h2>Nenhum termo encontrado</h2>
          <p>Tente outra palavra ou escolha uma categoria diferente.</p>
          <button
            type="button"
            className="glossary-filter"
            onClick={() => {
              window.clearTimeout(querySyncTimerRef.current);
              setQueryInput("");
              updateSearchParams((next) => {
                next.delete("q");
                next.delete("categoria");
                next.delete("termo");
                next.delete("limite");
              });
            }}
          >
            Limpar filtros
          </button>
        </div>
      )}

      {visibleTerms.length < terms.length && (
        <button type="button" className="glossary-show-more" onClick={showMoreTerms}>
          Mostrar mais {Math.min(GLOSSARY_PAGE_SIZE, terms.length - visibleTerms.length)} termos
        </button>
      )}

      {modalOpen ? <AddTermModal categories={categories} onClose={closeModal} onCreated={handleSaved} termToEdit={termToEdit} /> : null}
    </div>
  );
}
