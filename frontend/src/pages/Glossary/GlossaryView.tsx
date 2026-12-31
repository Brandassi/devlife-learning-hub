import { BookMarked, Pencil, Plus, Search, Trash2, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { useSearchParams } from "react-router-dom";
import Breadcrumb from "../../components/ui/Breadcrumb";
import { paths } from "../../routes";
import {
  deleteCustomTerm,
  getAllTerms,
} from "../../services/apprenticeGlossaryService";
import type { GlossaryTerm } from "../../types/glossary";
import AddTermModal from "./AddTermModal";
import GlossaryDetailCard from "./GlossaryDetailCard";
import { categoryAccent, isEditableTarget } from "./glossaryUi";

const MODAL_CLOSE_CLICK_SHIELD_MS = 400;
const QUERY_SYNC_DEBOUNCE_MS = 150;
const STAGGER_LIMIT = 12;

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

type GlossaryCardStyle = CSSProperties & {
  "--glossary-accent": string;
  "--glossary-index": number;
};

export default function GlossaryView() {
  const [searchParams, setSearchParams] = useSearchParams();
  const urlQuery = searchParams.get("q") ?? "";
  const [queryInput, setQueryInput] = useState(urlQuery);
  const selectedCategory = searchParams.get("categoria");
  const selectedTermId = searchParams.get("termo");
  const [allTerms, setAllTerms] = useState<GlossaryTerm[]>(() => getAllTerms());
  const [modalOpen, setModalOpen] = useState(false);
  const [termToEdit, setTermToEdit] = useState<GlossaryTerm | undefined>();
  const [termToDelete, setTermToDelete] = useState<GlossaryTerm | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const searchInputRef = useRef<HTMLInputElement>(null);
  const modalOpenerRef = useRef<HTMLButtonElement>(null);
  const detailOpenerRef = useRef<HTMLButtonElement>(null);
  const isComposingRef = useRef(false);
  const querySyncTimerRef = useRef<number | undefined>(undefined);
  const modalCloseShieldUntilRef = useRef(0);

  useEffect(() => {
    if (document.activeElement !== searchInputRef.current && urlQuery !== queryInput) {
      setQueryInput(urlQuery);
    }
  }, [queryInput, urlQuery]);

  useEffect(() => () => window.clearTimeout(querySyncTimerRef.current), []);

  useEffect(() => {
    if (modalOpen) return;
    const handleSlashShortcut = (event: KeyboardEvent) => {
      if (event.key !== "/" || event.ctrlKey || event.metaKey || event.altKey) return;
      if (isEditableTarget(event.target)) return;
      event.preventDefault();
      if (selectedTermId) {
        setSearchParams((current) => {
          const next = new URLSearchParams(current);
          next.delete("termo");
          return next;
        }, { replace: true });
      }
      window.setTimeout(() => searchInputRef.current?.focus(), 0);
    };

    window.addEventListener("keydown", handleSlashShortcut);
    return () => window.removeEventListener("keydown", handleSlashShortcut);
  }, [modalOpen, selectedTermId, setSearchParams]);

  const categories = useMemo(() => [...new Set(allTerms.map((item) => item.category))], [allTerms]);
  const query = normalize(queryInput);
  const terms = useMemo(
    () => allTerms.filter((item) => matches(item, query, selectedCategory)),
    [allTerms, query, selectedCategory],
  );
  const detail = selectedTermId
    ? allTerms.find((item) => item.id === selectedTermId) ?? null
    : null;
  const detailPosition = detail ? terms.findIndex((item) => item.id === detail.id) : -1;
  const detailPrevious = detailPosition > 0 ? terms[detailPosition - 1] : null;
  const detailNext = detailPosition >= 0 ? terms[detailPosition + 1] ?? null : null;

  function updateSearchParams(
    update: (params: URLSearchParams) => void,
    replace = true,
  ) {
    setSearchParams((current) => {
      const next = new URLSearchParams(current);
      update(next);
      return next;
    }, { replace });
  }

  function syncQueryToUrl(value: string) {
    setSearchParams((current) => {
      const next = new URLSearchParams(current);
      if (value) next.set("q", value);
      else next.delete("q");
      next.delete("termo");
      next.delete("limite");
      return next;
    }, { replace: true });
  }

  function scheduleQueryUrlSync(value: string) {
    window.clearTimeout(querySyncTimerRef.current);
    querySyncTimerRef.current = window.setTimeout(() => {
      querySyncTimerRef.current = undefined;
      if (!isComposingRef.current) syncQueryToUrl(value);
    }, QUERY_SYNC_DEBOUNCE_MS);
  }

  function changeQuery(value: string) {
    setQueryInput(value);
    setTermToDelete(null);
    if (!isComposingRef.current) scheduleQueryUrlSync(value);
  }

  function changeCategory(category: string | null) {
    setTermToDelete(null);
    updateSearchParams((next) => {
      if (category) next.set("categoria", category);
      else next.delete("categoria");
      next.delete("termo");
      next.delete("limite");
    });
  }

  function openDetail(item: GlossaryTerm, opener: HTMLButtonElement) {
    detailOpenerRef.current = opener;
    updateSearchParams((next) => {
      next.set("termo", item.id);
      next.delete("limite");
    }, false);
  }

  function closeDetail() {
    updateSearchParams((next) => next.delete("termo"));
    window.setTimeout(() => {
      const opener = detailOpenerRef.current;
      (opener?.isConnected ? opener : searchInputRef.current)?.focus();
    }, 0);
  }

  function navigateDetail(item: GlossaryTerm) {
    const trigger = document.getElementById(`glossary-term-trigger-${item.id}`);
    if (trigger instanceof HTMLButtonElement) detailOpenerRef.current = trigger;
    updateSearchParams((next) => next.set("termo", item.id), false);
  }

  function selectTag(tag: string) {
    window.clearTimeout(querySyncTimerRef.current);
    isComposingRef.current = false;
    setQueryInput(tag);
    setSearchParams((current) => {
      const next = new URLSearchParams(current);
      next.set("q", tag);
      next.delete("termo");
      next.delete("limite");
      return next;
    }, { replace: true });
    setAnnouncement(`Glossário filtrado por "${tag}".`);
    window.setTimeout(() => searchInputRef.current?.focus(), 0);
  }

  function clearSearch() {
    window.clearTimeout(querySyncTimerRef.current);
    isComposingRef.current = false;
    setQueryInput("");
    setSearchParams((current) => {
      const next = new URLSearchParams(current);
      next.delete("q");
      next.delete("termo");
      next.delete("limite");
      return next;
    }, { replace: true });
    searchInputRef.current?.focus();
  }

  const closeModal = () => {
    modalCloseShieldUntilRef.current = Date.now() + MODAL_CLOSE_CLICK_SHIELD_MS;
    setModalOpen(false);
    setTermToEdit(undefined);
    window.setTimeout(() => modalOpenerRef.current?.focus(), 0);
  };

  const guardPostModalInteraction = (event: { preventDefault: () => void; stopPropagation: () => void }) => {
    if (!modalOpen && Date.now() < modalCloseShieldUntilRef.current) {
      event.preventDefault();
      event.stopPropagation();
    }
  };

  const handleSaved = (saved: GlossaryTerm) => {
    setAllTerms(getAllTerms());
    setAnnouncement(`${termToEdit ? "Conceito atualizado" : "Conceito cadastrado"}: "${saved.term}".`);
    closeModal();
  };

  const handleDelete = (item: GlossaryTerm) => {
    if (!deleteCustomTerm(item.id)) {
      setAnnouncement(`Não foi possível excluir o conceito "${item.term}".`);
      return;
    }

    const remaining = getAllTerms();
    setAllTerms(remaining);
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

      <section className="glossary-controls glossary-controls-container" aria-label="Buscar termos">
        <div className="glossary-toolbar">
          <div className="glossary-search">
            <Search size={19} aria-hidden="true" />
            <label className="visually-hidden" htmlFor="glossary-search-input">
              Buscar por termo, explicação ou palavra-chave
            </label>
            <input
              ref={searchInputRef}
              id="glossary-search-input"
              type="search"
              value={queryInput}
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
            {queryInput ? (
              <button
                type="button"
                className="glossary-search__clear"
                aria-label="Limpar busca"
                title="Limpar busca"
                onClick={clearSearch}
              >
                <X size={16} aria-hidden="true" />
              </button>
            ) : (
              <kbd className="glossary-search__hint" aria-hidden="true">/</kbd>
            )}
          </div>
          <button
            type="button"
            ref={modalOpenerRef}
            className="glossary-add-button"
            onClick={() => {
              setTermToEdit(undefined);
              setModalOpen(true);
            }}
          >
            <Plus size={17} aria-hidden="true" />
            Novo Conceito
          </button>
        </div>
        <div className="glossary-controls__filters-row">
          <div className="glossary-filters" role="group" aria-label="Filtrar por categoria">
            <button
              type="button"
              className={`glossary-filter${selectedCategory === null ? " glossary-filter--active" : ""}`}
              aria-pressed={selectedCategory === null}
              onClick={() => changeCategory(null)}
            >
              Todas
            </button>
            {categories.map((category) => (
              <button
                type="button"
                key={category}
                className={`glossary-filter${selectedCategory === category ? " glossary-filter--active" : ""}`}
                aria-pressed={selectedCategory === category}
                onClick={() => changeCategory(selectedCategory === category ? null : category)}
              >
                {category}
              </button>
            ))}
          </div>
          <p className="glossary-result-count" aria-live="polite">
            Mostrando {terms.length} de {allTerms.length} termos
          </p>
        </div>
        <p className="visually-hidden" role="status" aria-live="polite">{announcement}</p>
      </section>

      {terms.length > 0 ? (
        <div className="glossary-grid" key={selectedCategory ?? "all"}>
          {terms.map((item, index) => {
            const style: GlossaryCardStyle = {
              "--glossary-accent": categoryAccent(item.category),
              "--glossary-index": Math.min(index, STAGGER_LIMIT),
            };
            const deleting = termToDelete?.id === item.id;
            const isSelected = selectedTermId === item.id;

            return (
              <article
                className="glossary-card"
                data-active={isSelected ? "true" : undefined}
                id={`glossary-term-${item.id}`}
                key={item.id}
                style={style}
              >
                <div className="glossary-card__meta">
                  <span className="glossary-card__category">{item.category}</span>
                  {item.isCustom ? <span className="glossary-badge--custom">Autoral</span> : null}
                </div>
                <h2 className="glossary-card__title">
                  <button
                    type="button"
                    id={`glossary-term-trigger-${item.id}`}
                    className="glossary-card__trigger"
                    aria-haspopup="dialog"
                    aria-controls="glossary-detail-card"
                    onClick={(event) => openDetail(item, event.currentTarget)}
                  >
                    {item.term}
                  </button>
                </h2>
                <p className="glossary-card__summary">{item.simpleDefinition}</p>
                {item.isCustom ? (
                  <div className="glossary-card__actions">
                    <button
                      type="button"
                      className="glossary-card__edit-btn"
                      aria-label={`Editar conceito: ${item.term}`}
                      onClick={(event) => {
                        event.stopPropagation();
                        modalOpenerRef.current = event.currentTarget;
                        setTermToEdit(item);
                        setModalOpen(true);
                      }}
                    >
                      <Pencil size={16} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="glossary-card__delete-btn"
                      aria-label={`Excluir conceito: ${item.term}`}
                      onClick={(event) => {
                        event.stopPropagation();
                        setTermToDelete(item);
                      }}
                    >
                      <Trash2 size={16} aria-hidden="true" />
                    </button>
                  </div>
                ) : null}
                {deleting ? (
                  <div className="glossary-card__delete-confirm" role="group" aria-label={`Confirmar exclusão de ${item.term}`}>
                    <p>Excluir o conceito autoral “{item.term}”? Essa ação não pode ser desfeita.</p>
                    <div>
                      <button type="button" onClick={() => handleDelete(item)}>Confirmar exclusão</button>
                      <button type="button" onClick={() => setTermToDelete(null)}>Cancelar</button>
                    </div>
                  </div>
                ) : null}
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
              isComposingRef.current = false;
              setQueryInput("");
              updateSearchParams((next) => {
                next.delete("q");
                next.delete("categoria");
                next.delete("termo");
                next.delete("limite");
              });
              searchInputRef.current?.focus();
            }}
          >
            Limpar filtros
          </button>
        </div>
      )}

      {detail && !modalOpen ? (
        <GlossaryDetailCard
          item={detail}
          position={detailPosition + 1}
          total={terms.length}
          previous={detailPrevious}
          next={detailNext}
          onNavigate={navigateDetail}
          onClose={closeDetail}
          onTagSelect={selectTag}
        />
      ) : null}

      {modalOpen ? <AddTermModal categories={categories} onClose={closeModal} onCreated={handleSaved} termToEdit={termToEdit} /> : null}
    </div>
  );
}
