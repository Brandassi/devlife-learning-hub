import glossaryData from "../data/apprenticeGlossary.json";
import type { CreateGlossaryTermInput, GlossaryTerm } from "../types/glossary";

export type { CreateGlossaryTermInput, GlossaryTerm };

const CUSTOM_TERMS_KEY = "devlife.glossary.custom_terms.v1";

const terms: readonly GlossaryTerm[] = glossaryData;

function normalize(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("pt-BR")
    .trim();
}

const isText = (value: unknown): value is string => typeof value === "string" && value.trim().length > 0;

function isStoredTerm(value: unknown): value is GlossaryTerm {
  if (typeof value !== "object" || value === null) return false;
  const item = value as Record<string, unknown>;

  return (
    isText(item.id) &&
    isText(item.term) &&
    isText(item.category) &&
    isText(item.simpleDefinition) &&
    isText(item.everydayAnalogy) &&
    isText(item.technicalContext) &&
    (item.codeSnippet === undefined || typeof item.codeSnippet === "string")
  );
}

function writeCustomTerms(items: readonly GlossaryTerm[]): boolean {
  try {
    window.localStorage.setItem(CUSTOM_TERMS_KEY, JSON.stringify(items));
    return true;
  } catch {
    return false;
  }
}

export function getCustomTerms(): GlossaryTerm[] {
  try {
    const raw = window.localStorage.getItem(CUSTOM_TERMS_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];

    return Array.isArray(parsed)
      ? parsed.filter(isStoredTerm).map((item) => ({ ...item, isCustom: true }))
      : [];
  } catch {
    return [];
  }
}

// The built-in catalog alone: authored terms are not part of it.
export function getAllGlossaryTerms(): readonly GlossaryTerm[] {
  return terms;
}

export function getAllTerms(): GlossaryTerm[] {
  const known = new Set(terms.map((item) => item.id));
  const custom = getCustomTerms().filter((item) => !known.has(item.id) && known.add(item.id));

  return [...terms, ...custom];
}

export function getGlossaryCategories(): readonly string[] {
  return [...new Set(getAllTerms().map((item) => item.category))];
}

export function isTermDuplicate(term: string, exceptId?: string): boolean {
  const wanted = normalize(term);

  return wanted !== "" && getAllTerms().some((item) => item.id !== exceptId && normalize(item.term) === wanted);
}

let sequence = 0;

function newCustomId(taken: ReadonlySet<string>): string {
  let id = `custom-${Date.now()}`;

  while (taken.has(id)) {
    sequence += 1;
    id = `custom-${Date.now()}-${sequence}`;
  }

  return id;
}

export function addCustomTerm(input: CreateGlossaryTermInput): GlossaryTerm {
  const term = input.term.trim();
  const category = input.category.trim();
  const simpleDefinition = input.simpleDefinition.trim();
  const everydayAnalogy = input.everydayAnalogy.trim();
  const technicalContext = input.technicalContext.trim();
  const codeSnippet = input.codeSnippet?.trim();

  if (!term) throw new Error("Informe o termo ou conceito.");
  if (!category) throw new Error("Escolha ou informe uma categoria.");
  if (!simpleDefinition) throw new Error("Explique o conceito em linguagem simples.");
  if (!everydayAnalogy) throw new Error("Escreva uma analogia do cotidiano.");
  if (!technicalContext) throw new Error("Informe onde o conceito aparece no dia a dia.");
  if (isTermDuplicate(term)) throw new Error("Já existe um conceito com esse nome.");

  const stored = getCustomTerms();
  const created: GlossaryTerm = {
    id: newCustomId(new Set(getAllTerms().map((item) => item.id))),
    term,
    category,
    simpleDefinition,
    everydayAnalogy,
    technicalContext,
    ...(codeSnippet ? { codeSnippet } : {}),
    isCustom: true,
    createdAt: new Date().toISOString(),
  };

  if (!writeCustomTerms([...stored, created])) {
    throw new Error("Não foi possível salvar: o armazenamento do navegador está indisponível.");
  }

  return created;
}

export function deleteCustomTerm(id: string): boolean {
  const stored = getCustomTerms();
  const remaining = stored.filter((item) => item.id !== id);

  return remaining.length !== stored.length && writeCustomTerms(remaining);
}

export function updateCustomTerm(id: string, input: CreateGlossaryTermInput): GlossaryTerm {
  const stored = getCustomTerms();
  const existing = stored.find((item) => item.id === id);
  if (!existing) throw new Error("Somente conceitos autorais podem ser editados.");

  const term = input.term.trim();
  const category = input.category.trim();
  const simpleDefinition = input.simpleDefinition.trim();
  const everydayAnalogy = input.everydayAnalogy.trim();
  const technicalContext = input.technicalContext.trim();
  const codeSnippet = input.codeSnippet?.trim();

  if (!term) throw new Error("Informe o termo ou conceito.");
  if (!category) throw new Error("Escolha ou informe uma categoria.");
  if (!simpleDefinition) throw new Error("Explique o conceito em linguagem simples.");
  if (!everydayAnalogy) throw new Error("Escreva uma analogia do cotidiano.");
  if (!technicalContext) throw new Error("Informe onde o conceito aparece no dia a dia.");
  if (isTermDuplicate(term, id)) throw new Error("Já existe um conceito com esse nome.");

  const updated: GlossaryTerm = {
    ...existing,
    term,
    category,
    simpleDefinition,
    everydayAnalogy,
    technicalContext,
  };
  if (codeSnippet) updated.codeSnippet = codeSnippet;
  else delete updated.codeSnippet;
  const next = stored.map((item) => (item.id === id ? updated : item));
  if (!writeCustomTerms(next)) {
    throw new Error("Não foi possível salvar: o armazenamento do navegador está indisponível.");
  }

  return updated;
}

export function filterGlossaryTerms(
  searchQuery: string,
  selectedCategory: string | null,
): readonly GlossaryTerm[] {
  const query = normalize(searchQuery);
  return getAllTerms().filter((item) => {
    if (selectedCategory && item.category !== selectedCategory) return false;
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
  });
}
