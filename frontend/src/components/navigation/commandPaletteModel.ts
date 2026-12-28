import { getSearchTargetPath, paths } from "../../routes";
import type { GlossaryTerm } from "../../types/glossary";
import type { ExcerptPart, SearchGroup, SearchResultType } from "../../types/Search";
import { buildExcerpt } from "../../utils/excerpt";

export type PaletteGroupId = "navigation" | "glossary" | "content" | "actions";
export type PaletteActionId = "toggle-theme" | "toggle-bahia-corporate";

export type PaletteTarget =
  | { kind: "route"; to: string }
  | { kind: "external"; url: string }
  | { kind: "action"; actionId: PaletteActionId };

export interface PaletteItem {
  id: string;
  group: PaletteGroupId;
  label: string;
  typeLabel: string;
  hint?: string;
  description?: string;
  excerpt?: ExcerptPart[];
  keywords?: readonly string[];
  target: PaletteTarget;
}

export interface PaletteSection {
  group: PaletteGroupId;
  label: string;
  items: PaletteItem[];
}

export const GROUP_ORDER: readonly PaletteGroupId[] = ["navigation", "glossary", "content", "actions"];

export const GROUP_LABELS: Record<PaletteGroupId, string> = {
  navigation: "Navegação",
  glossary: "Glossário",
  content: "Conteúdo",
  actions: "Ações",
};

// Terms listed per search; the glossary has dozens and would bury the pages otherwise.
const GLOSSARY_LIMIT = 6;
const CONTENT_LIMIT_PER_TYPE = 5;

const KNOWLEDGE_TYPE_LABELS: Record<SearchResultType, string> = {
  concept: "Aula",
  area: "Área",
  note: "Nota",
  content: "Seção",
  reference: "Referência",
  resource: "Recurso",
};

const NAVIGATION_TYPE_LABELS: Readonly<Record<string, string>> = {
  [paths.playbook]: "Playbook",
  [paths.incidents]: "Incidentes",
  [paths.apiGovernance]: "OpenAPI",
  [paths.glossary]: "Glossário",
  [paths.studyNotes]: "Notas",
};

export function normalizeQuery(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("pt-BR")
    .replace(/\s+/g, " ")
    .trim();
}

// Other names people use for a page, so "war room" still finds the Simulador de Incidentes.
const NAVIGATION_ALIASES: Readonly<Record<string, readonly string[]>> = {
  [paths.incidents]: ["war room", "chamados", "incidente"],
  [paths.apiGovernance]: ["governanca", "openapi", "auditoria"],
  [paths.manager]: ["painel de gestao", "gestor", "lideranca"],
  [paths.playbook]: ["arquitetura", "manual"],
  [paths.studyNotes]: ["notas", "anotacoes", "duvidas"],
  [paths.drillCards]: ["flashcards", "java", "treino"],
  [paths.glossary]: ["dicionario", "termos", "conceitos"],
  [paths.analytics]: ["analises", "metricas", "relatorios"],
  [paths.home]: ["home", "inicio"],
};

export function buildNavigationItems(entries: ReadonlyArray<{ label: string; to: string }>): PaletteItem[] {
  return entries.map((entry) => ({
    id: `navigation:${entry.to}`,
    group: "navigation",
    label: entry.label,
    typeLabel: NAVIGATION_TYPE_LABELS[entry.to] ?? "Página",
    keywords: NAVIGATION_ALIASES[entry.to],
    target: { kind: "route", to: entry.to },
  }));
}

export function buildKnowledgeItems(groups: readonly SearchGroup[]): PaletteItem[] {
  return groups.flatMap((group) =>
    group.results.slice(0, CONTENT_LIMIT_PER_TYPE).map((result) => {
      const path = getSearchTargetPath(result.target);

      return {
        id: `content:${result.key}`,
        group: "content" as const,
        label: result.title,
        typeLabel: KNOWLEDGE_TYPE_LABELS[result.type],
        hint: result.concept?.title ?? result.source,
        excerpt: result.excerpt,
        target:
          result.target.kind === "external"
            ? { kind: "external" as const, url: path }
            : { kind: "route" as const, to: path },
      };
    }),
  );
}

export function buildGlossaryItems(terms: readonly GlossaryTerm[], glossaryPath: string): PaletteItem[] {
  return terms.map((term) => ({
    id: `glossary:${term.id}`,
    group: "glossary",
    label: term.term,
    typeLabel: "Glossário",
    hint: term.isCustom ? `${term.category} · Autoral` : term.category,
    description: term.simpleDefinition,
    keywords: [
      term.category,
      ...(term.tags ?? []),
      term.simpleDefinition,
      term.everydayAnalogy,
      term.technicalContext,
      term.codeSnippet ?? "",
    ],
    target: { kind: "route", to: `${glossaryPath}?q=${encodeURIComponent(term.term)}` },
  }));
}

export function buildActionItems(corporateThemeOn: boolean): PaletteItem[] {
  return [
    {
      id: "actions:toggle-theme",
      group: "actions",
      label: "Alternar Tema (Claro / Escuro)",
      typeLabel: "Ação",
      hint: corporateThemeOn ? "Hoje: claro" : "Hoje: escuro",
      keywords: ["tema", "claro", "escuro", "dark", "light", "modo"],
      target: { kind: "action", actionId: "toggle-theme" },
    },
    {
      id: "actions:toggle-bahia-corporate",
      group: "actions",
      label: corporateThemeOn ? "Desativar tema Bahia Corporate" : "Ver tema Bahia Corporate",
      typeLabel: "Ação",
      hint: corporateThemeOn ? "Volta ao tema escuro original" : "Ativa o tema corporativo",
      keywords: ["tema", "bahia", "corporate", "corporativo", "preview"],
      target: { kind: "action", actionId: "toggle-bahia-corporate" },
    },
  ];
}

export function highlightQuery(text: string, query: string): ExcerptPart[] {
  if (!text) return [];

  const terms = normalizeQuery(query).split(" ").filter(Boolean);

  return buildExcerpt(text, terms, text.length);
}

// 0 = the label starts with the token, 1 = a word of the label does, 2 = the label contains it,
// 3 = only the keywords contain it, -1 = no match.
function scoreToken(label: string, keywords: string, token: string): number {
  if (label.startsWith(token)) return 0;
  if (label.split(/[\s\-/&:()]+/).some((word) => word.startsWith(token))) return 1;
  if (label.includes(token)) return 2;
  if (keywords.includes(token)) return 3;
  return -1;
}

function rank(item: PaletteItem, tokens: readonly string[]): number {
  const label = normalizeQuery(item.label);
  const keywords = normalizeQuery((item.keywords ?? []).join(" "));
  let total = 0;

  for (const token of tokens) {
    const score = scoreToken(label, keywords, token);

    if (score < 0) return -1;
    total += score;
  }

  return total;
}

// Groups the matches of `query` in display order. `content` holds results the knowledge search already
// matched on its own terms (stemming, excerpts), so they are listed as they are, after the typed matches.
export function filterPaletteItems(
  items: readonly PaletteItem[],
  query: string,
  content: readonly PaletteItem[] = [],
): PaletteSection[] {
  const tokens = normalizeQuery(query).split(" ").filter(Boolean);
  const sections: PaletteSection[] = [];

  for (const group of GROUP_ORDER) {
    let matched: PaletteItem[];

    if (group === "content") {
      matched = tokens.length > 0 ? [...content] : [];
    } else if (group === "glossary" && tokens.length === 0) {
      // Nothing is typed yet: pages and actions only.
      matched = [];
    } else {
      matched = items
        .filter((item) => item.group === group)
        .map((item, order) => ({ item, order, score: tokens.length ? rank(item, tokens) : 0 }))
        .filter((entry) => entry.score >= 0)
        .sort((a, b) => a.score - b.score || a.order - b.order)
        .map((entry) => entry.item);

      if (group === "glossary") matched = matched.slice(0, GLOSSARY_LIMIT);
    }

    if (matched.length > 0) sections.push({ group, label: GROUP_LABELS[group], items: matched });
  }

  return sections;
}

export function flattenSections(sections: readonly PaletteSection[]): PaletteItem[] {
  return sections.flatMap((section) => section.items);
}

export interface PaletteSearchState {
  trimmedQuery: string;
  isSearching: boolean;
  showEmptyState: boolean;
  canExecuteSelection: boolean;
  liveStatusText: string;
}

export function derivePaletteSearchState(params: {
  query: string;
  debouncedQuery: string;
  learner: boolean;
  knowledgeLoading: boolean;
  resultCount: number;
}): PaletteSearchState {
  const trimmedQuery = params.query.trim();
  const debouncePending = trimmedQuery !== params.debouncedQuery.trim();
  const isSearching =
    trimmedQuery !== "" &&
    (debouncePending || (params.learner && params.knowledgeLoading));
  const showEmptyState = !isSearching && trimmedQuery !== "" && params.resultCount === 0;
  const canExecuteSelection = !isSearching && params.resultCount > 0;
  const liveStatusText = isSearching
    ? "Buscando resultados…"
    : params.resultCount === 0
      ? "Nenhum resultado"
      : `${params.resultCount} ${params.resultCount === 1 ? "resultado" : "resultados"}`;

  return {
    trimmedQuery,
    isSearching,
    showEmptyState,
    canExecuteSelection,
    liveStatusText,
  };
}

// Arrow keys stop at the first and the last item: the selection never leaves the list.
export function moveSelection(current: number, delta: number, length: number): number {
  if (length <= 0) return 0;

  return Math.max(0, Math.min(current + delta, length - 1));
}
