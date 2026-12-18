import { BookMarked, Lightbulb, Plus, Search, Trash2 } from "lucide-react";
import { useMemo, useRef, useState } from "react";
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
  const [searchParams] = useSearchParams();
  // "Ver no Glossário" links from the tooltips arrive with ?q=<term>.
  const [query, setQuery] = useState(() => searchParams.get("q") ?? "");
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [allTerms, setAllTerms] = useState<GlossaryTerm[]>(() => getAllTerms());
  const [modalOpen, setModalOpen] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const openerRef = useRef<HTMLButtonElement>(null);

  const categories = useMemo(() => [...new Set(allTerms.map((item) => item.category))], [allTerms]);
  const terms = useMemo(
    () => allTerms.filter((item) => matches(item, normalize(query), selectedCategory)),
    [allTerms, query, selectedCategory],
  );

  const closeModal = () => {
    setModalOpen(false);
    window.setTimeout(() => openerRef.current?.focus(), 0);
  };

  const handleCreated = (created: GlossaryTerm) => {
    setAllTerms(getAllTerms());
    setQuery("");
    setSelectedCategory(null);
    setAnnouncement(`Conceito "${created.term}" cadastrado com sucesso.`);
    closeModal();
  };

  const handleDelete = (item: GlossaryTerm) => {
    if (!deleteCustomTerm(item.id)) {
      setAnnouncement(`Não foi possível excluir o conceito "${item.term}".`);
      return;
    }

    setAllTerms(getAllTerms());
    setSelectedCategory((current) => (current && getAllTerms().some((term) => term.category === current) ? current : null));
    setAnnouncement(`Conceito "${item.term}" excluído.`);
  };

  return (
    <div className="glossary-page">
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
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Buscar um termo ou palavra-chave…"
            />
          </label>
          <button type="button" ref={openerRef} className="glossary-add-button" onClick={() => setModalOpen(true)}>
            <Plus size={17} aria-hidden="true" />
            Novo Conceito
          </button>
        </div>
        <div className="glossary-filters" role="group" aria-label="Filtrar por categoria">
          <button type="button" className={`glossary-filter${selectedCategory === null ? " glossary-filter--active" : ""}`}
            aria-pressed={selectedCategory === null} onClick={() => setSelectedCategory(null)}>Todas</button>
          {categories.map((category) => (
            <button type="button" key={category}
              className={`glossary-filter${selectedCategory === category ? " glossary-filter--active" : ""}`}
              aria-pressed={selectedCategory === category}
              onClick={() => setSelectedCategory((current) => current === category ? null : category)}>{category}</button>
          ))}
        </div>
        <p className="glossary-result-count" aria-live="polite">
          Exibindo {terms.length} de {allTerms.length} termos
        </p>
        <p className="visually-hidden" role="status" aria-live="polite">{announcement}</p>
      </section>

      {terms.length ? (
        <div className="glossary-grid">
          {terms.map((item) => (
            <article className="glossary-card" key={item.id}>
              <header className="glossary-card__header">
                <h2>{item.term}</h2>
                <div className="glossary-card__badges">
                  <span>{item.category}</span>
                  {item.isCustom ? <span className="glossary-badge--custom">Autoral</span> : null}
                </div>
                {item.isCustom ? (
                  <button type="button" className="glossary-card__delete-btn" aria-label="Excluir conceito" title="Excluir conceito"
                    onClick={() => handleDelete(item)}>
                    <Trash2 size={16} aria-hidden="true" />
                  </button>
                ) : null}
              </header>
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
            </article>
          ))}
        </div>
      ) : (
        <div className="glossary-empty" role="status">
          <h2>Nenhum termo encontrado</h2>
          <p>Tente outra palavra ou escolha uma categoria diferente.</p>
          <button type="button" className="glossary-filter" onClick={() => { setQuery(""); setSelectedCategory(null); }}>Limpar filtros</button>
        </div>
      )}

      {modalOpen ? <AddTermModal categories={categories} onClose={closeModal} onCreated={handleCreated} /> : null}
    </div>
  );
}
