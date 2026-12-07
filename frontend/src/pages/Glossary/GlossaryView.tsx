import { BookMarked, Lightbulb, Search } from "lucide-react";
import { useMemo, useState } from "react";
import Breadcrumb from "../../components/ui/Breadcrumb";
import { paths } from "../../routes";
import {
  filterGlossaryTerms,
  getGlossaryCategories,
  getAllGlossaryTerms,
} from "../../services/apprenticeGlossaryService";

export default function GlossaryView() {
  const [query, setQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const categories = useMemo(() => getGlossaryCategories(), []);
  const terms = useMemo(() => filterGlossaryTerms(query, selectedCategory), [query, selectedCategory]);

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
          Exibindo {terms.length} de {getAllGlossaryTerms().length} termos
        </p>
      </section>

      {terms.length ? (
        <div className="glossary-grid">
          {terms.map((item) => (
            <article className="glossary-card" key={item.id}>
              <header className="glossary-card__header">
                <h2>{item.term}</h2>
                <span>{item.category}</span>
              </header>
              <div className="glossary-card__section">
                <h3>Em palavras simples</h3>
                <p>{item.simpleMeaning}</p>
              </div>
              <div className="glossary-card__analogy">
                <Lightbulb size={17} aria-hidden="true" />
                <div><h3>Uma analogia</h3><p>{item.realLifeAnalogy}</p></div>
              </div>
              <footer className="glossary-card__context">
                <strong>Onde aparece na DevLife</strong>
                <p>{item.devlifeContext}</p>
              </footer>
              <ul className="glossary-card__tags" aria-label="Palavras-chave">
                {item.tags.map((tag) => <li key={tag}>{tag}</li>)}
              </ul>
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
    </div>
  );
}
