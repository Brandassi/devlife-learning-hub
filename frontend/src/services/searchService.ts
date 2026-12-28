import { formatPercent } from "../i18n/ptBR";
import type { ConceptReference } from "../types/Concept";
import type {
  ExcerptPart,
  SearchGroup,
  SearchResponse,
  SearchResult,
  SearchResultType,
} from "../types/Search";
import { buildExcerpt } from "../utils/excerpt";
import { normalizeText } from "../utils/text";
import { getSearchDocuments } from "./searchIndex";
import type { IndexDocument, IndexField } from "./searchIndex";
import { getKnowledgeSnapshot, getRelatedConcepts } from "./knowledgeService";
import { DEFAULT_COURSE_ID, getActiveCourseId } from "./courseService";

// Queries the unified index (searchIndex): scores every document, groups the
// matches by category and adds what depends on the learner's progress. The
// index is built once; a keystroke only scans it.
// Maps to GET /api/search?q={query}, which returns SearchResponse.

// The order of the categories in the response.
const GROUP_ORDER: SearchResultType[] = [
  "concept",
  "area",
  "note",
  "content",
  "reference",
  "resource",
];

// Titles of the categories that read best alphabetically; the others keep the
// course order the index was built in.
const ALPHABETICAL: ReadonlySet<SearchResultType> = new Set(["concept", "area"]);

// "collections" also finds "collection", and a long word is cut to its first
// letters so that "encapsulation" finds "encapsulamento". Partial words need no
// rule: a term matches wherever it occurs inside a word.
const STEM_LENGTH = 8;

function stem(term: string): string {
  const singular =
    term.length > 3 && term.endsWith("s") && !term.endsWith("ss")
      ? term.slice(0, -1)
      : term;

  return singular.slice(0, STEM_LENGTH);
}

// An item of the concept the learner is looking for comes before the same
// kind of item of a concept that only mentions it.
const CONCEPT_BOOST = 15;

const containsAll = (text: string, terms: string[]) =>
  terms.every((term) => text.includes(term));

// 0 when some term appears nowhere in the document. A title is worth more than
// any other field: exact, then a prefix, then containing every term. Without a
// title match, the best field holding every term counts, or a small score when
// the terms are spread over several fields.
function scoreDocument(
  document: IndexDocument,
  phrase: string,
  terms: string[],
): number {
  const found = terms.every(
    (term) =>
      document.titleNorm.includes(term) ||
      document.fields.some((field) => field.norm.includes(term)),
  );

  if (!found) {
    return 0;
  }

  let score: number;

  if (document.titleNorm === phrase) {
    score = 100;
  } else if (document.titleNorm.startsWith(phrase)) {
    score = 80;
  } else if (containsAll(document.titleNorm, terms)) {
    score = 60;
  } else {
    score = document.fields
      .filter((field) => containsAll(field.norm, terms))
      .reduce((best, field) => Math.max(best, field.weight), 10);
  }

  // The words typed together, in that order.
  if (document.fields.some((field) => field.norm.includes(phrase))) {
    score += 5;
  }

  return document.conceptTitles.some((title) => containsAll(title, terms))
    ? score + CONCEPT_BOOST
    : score;
}

// The field that best explains the match: most terms first, then its weight.
function pickField(
  document: IndexDocument,
  terms: string[],
): IndexField | undefined {
  const shown = document.fields.filter((field) => !field.quiet);
  const hits = (field: IndexField) =>
    terms.filter((term) => field.norm.includes(term)).length;

  return [...shown].sort((a, b) => hits(b) - hits(a) || b.weight - a.weight)[0];
}

interface Context {
  courseId: string;
  concepts: Map<string, ConceptReference & { status: SearchResult["status"] }>;
  areaTitles: Map<string, string>;
  conceptAreas: Map<string, string>;
  areas: Map<
    string,
    { learnedConcepts: number; totalConcepts: number; progress: number }
  >;
}

function createContext(courseId: string): Context {
  const snapshot = getKnowledgeSnapshot(courseId);
  const fallback =
    courseId === DEFAULT_COURSE_ID ? null : getKnowledgeSnapshot(DEFAULT_COURSE_ID);
  const allConcepts = fallback
    ? [...fallback.concepts, ...snapshot.concepts]
    : snapshot.concepts;
  const allAreas = fallback
    ? [...fallback.knowledgeAreas, ...snapshot.knowledgeAreas]
    : snapshot.knowledgeAreas;

  return {
    courseId: snapshot.courseId,
    concepts: new Map(
      allConcepts.map((concept) => [
        concept.id,
        { id: concept.id, title: concept.title, status: concept.status },
      ]),
    ),
    areaTitles: new Map(allAreas.map((area) => [area.id, area.title])),
    conceptAreas: new Map(allConcepts.map((concept) => [concept.id, concept.areaId])),
    areas: new Map(allAreas.map((area) => [area.id, area])),
  };
}

function toResult(
  document: IndexDocument,
  terms: string[],
  context: Context,
): SearchResult {
  const [firstId, ...others] = document.conceptIds;
  const concept = firstId ? context.concepts.get(firstId) : undefined;
  const base = {
    key: document.key,
    type: document.type,
    title: document.title,
    source: document.source,
    concept: concept ? { id: concept.id, title: concept.title } : undefined,
    otherConcepts: others.length,
    target: document.target,
  };

  if (document.type === "concept" && document.target.kind === "concept") {
    const id = document.target.conceptId;
    const own = context.concepts.get(id);
    const areaId = context.conceptAreas.get(id);
    const field = pickField(document, terms) ?? document.fields[0];

    return {
      ...base,
      status: own?.status,
      area: areaId ? context.areaTitles.get(areaId) : undefined,
      excerpt: buildExcerpt(field.text, terms),
      related: getRelatedConcepts(id).map(({ id: relatedId, title }) => ({
        id: relatedId,
        title,
      })),
    };
  }

  if (document.type === "area" && document.target.kind === "area") {
    const area = context.areas.get(document.target.areaId);

    return {
      ...base,
      excerpt: area
        ? [
            {
              text: `${area.learnedConcepts}/${area.totalConcepts} conceitos · ${formatPercent(area.progress)}`,
              match: false,
            },
          ]
        : undefined,
    };
  }

  const field = pickField(document, terms);
  let excerpt: ExcerptPart[] | undefined;

  if (field) {
    excerpt = buildExcerpt(field.text, terms);
  } else if (document.hint) {
    excerpt = [{ text: document.hint, match: false }];
  }

  // A study content result is named after the section that matched.
  const title =
    document.type === "content" && field ? field.label : document.title;

  return { ...base, title, excerpt };
}

export async function searchKnowledge(query: string): Promise<SearchResponse> {
  const phrase = normalizeText(query);
  const courseId = getActiveCourseId();

  if (!phrase) {
    return { courseId, total: 0, groups: [] };
  }

  const terms = phrase.split(" ").map(stem);
  const matches = getSearchDocuments(courseId).flatMap((document) => {
    const score = scoreDocument(document, phrase, terms);

    return score > 0 ? [{ document, score }] : [];
  });

  if (matches.length === 0) {
    return { courseId, total: 0, groups: [] };
  }

  const context = createContext(courseId);
  const groups = GROUP_ORDER.flatMap((type): SearchGroup[] => {
    const results = matches
      .filter(({ document }) => document.type === type)
      // Stable: equal scores keep the course order.
      .sort(
        (a, b) =>
          b.score - a.score ||
          (ALPHABETICAL.has(type)
            ? a.document.title.localeCompare(b.document.title)
            : 0),
      )
      .map(({ document }) => toResult(document, terms, context));

    return results.length > 0 ? [{ type, results }] : [];
  });

  return {
    courseId: context.courseId,
    total: groups.reduce((sum, group) => sum + group.results.length, 0),
    groups,
  };
}
