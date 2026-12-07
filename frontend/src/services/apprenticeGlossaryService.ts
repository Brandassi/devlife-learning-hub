import glossaryData from "../data/apprenticeGlossary.json";

export interface GlossaryTerm {
  id: string;
  term: string;
  category: string;
  simpleMeaning: string;
  realLifeAnalogy: string;
  devlifeContext: string;
  tags: string[];
}

const terms: readonly GlossaryTerm[] = glossaryData;

function normalize(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("pt-BR")
    .trim();
}

export function getAllGlossaryTerms(): readonly GlossaryTerm[] {
  return terms;
}

export function getGlossaryCategories(): readonly string[] {
  return [...new Set(terms.map((item) => item.category))];
}

export function filterGlossaryTerms(
  searchQuery: string,
  selectedCategory: string | null,
): readonly GlossaryTerm[] {
  const query = normalize(searchQuery);
  return terms.filter((item) => {
    if (selectedCategory && item.category !== selectedCategory) return false;
    if (!query) return true;
    const searchable = normalize([
      item.term,
      item.category,
      item.simpleMeaning,
      item.realLifeAnalogy,
      item.devlifeContext,
      ...item.tags,
    ].join(" "));
    return searchable.includes(query);
  });
}
