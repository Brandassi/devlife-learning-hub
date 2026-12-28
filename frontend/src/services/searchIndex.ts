import { referenceTypeLabels, resourceTypeLabels } from "../i18n/ptBR";
import type {
  ReferenceType,
  StudyReference,
  StudyResource,
} from "../types/ConceptResources";
import type { SearchResultType, SearchTarget } from "../types/Search";
import { normalizeText } from "../utils/text";
import { getConceptContent } from "./contentService";
import { getConceptResources } from "./conceptResourcesService";
import { getNotesRevision, listNotes } from "./conceptNotesService";
import { DEFAULT_COURSE_ID } from "./courseIdentity";
import {
  getActiveCourseId,
  getActiveCourseRevision,
  getCourseById,
  isLearningPathAvailable,
} from "./courseService";
import { getExercisesByConceptId } from "./exerciseService";
import { concepts, knowledgeAreas } from "./generatedData";

// The unified search source. Every searchable dataset becomes the same kind of
// document here, so the query code (searchService) knows nothing about where a
// document came from:
//
//   concepts.json            concept            one per concept
//   knowledgeAreas.json      area               one per area
//   conceptContent.json      content            one per concept with content
//   conceptResources.json    reference          one per distinct link
//                            resource           one per distinct link; a
//                                               project suggestion has no link
//                                               and is one per concept
//   conceptNotesService      note               one per concept with a note
//
// The documents of the generated files are built once. Notes are the only
// dataset the learner changes, so they are rebuilt when (and only when) the
// notes service reports a new revision. Anything that depends on the learner's
// progress (status, percentages) is not indexed: the query adds it to the
// results it returns.

export interface IndexField {
  // What the text is, e.g. "Resumo de estudo".
  label: string;
  text: string;
  // Folded text: no accents, lower case, single spaces. What queries match.
  norm: string;
  // How much a match in this field is worth; always below a title match.
  weight: number;
  // Matched, but never shown as the excerpt (it repeats what the card shows).
  quiet?: boolean;
}

export interface IndexDocument {
  key: string;
  type: SearchResultType;
  title: string;
  // Empty when the document has no real title, so it never matches as one.
  titleNorm: string;
  source?: string;
  // The concepts it belongs to, in course order. More than one for a
  // reference or resource shared by several concepts.
  conceptIds: string[];
  // The folded titles of those concepts: they never make a document match, they
  // only rank it higher when the query names its concept.
  conceptTitles: string[];
  target: SearchTarget;
  fields: IndexField[];
  // Shown as the excerpt of a result without text of its own.
  hint?: string;
}

const WEIGHT = {
  source: 30,
  topics: 35,
  summary: 30,
  objectives: 25,
  takeaways: 20,
  description: 20,
  note: 40,
} as const;

const NOTE_TITLE_MAX_LENGTH = 80;

// Names a source can also be typed as.
const SOURCE_ALIASES: Partial<Record<ReferenceType, string>> = {
  "dev-java": "dev java",
};

const CONCEPT_ALIASES: Readonly<Record<string, readonly string[]>> = {
  "introducao-ao-garbage-collector": [
    "GC",
    "garbage collection",
    "coletor de lixo",
    "coleta de lixo",
  ],
  "garbage-collector": [
    "GC",
    "garbage collection",
    "coletor de lixo",
    "coleta de lixo",
  ],
};

function field(
  label: string,
  text: string,
  weight: number,
  quiet = false,
): IndexField {
  return { label, text, norm: normalizeText(text), weight, quiet };
}

function toDocument(
  base: Omit<IndexDocument, "titleNorm" | "conceptTitles"> & {
    hasTitle?: boolean;
  },
): IndexDocument {
  const { hasTitle = true, ...document } = base;

  return {
    ...document,
    titleNorm: hasTitle ? normalizeText(base.title) : "",
    conceptTitles: [],
  };
}

const conceptTitleNormById = new Map(
  concepts.map((concept) => [concept.id, normalizeText(concept.title)]),
);

// Called once the concepts of every document are known.
function withConceptTitles(
  documents: IndexDocument[],
  titleLookup: ReadonlyMap<string, string> = conceptTitleNormById,
): IndexDocument[] {
  for (const document of documents) {
    document.conceptTitles = document.conceptIds.flatMap((id) => {
      const title = titleLookup.get(id) ?? conceptTitleNormById.get(id);

      return title === undefined ? [] : [title];
    });
  }

  return documents;
}

// "https://docs.oracle.com/javase/tutorial/collections/" ->
// "docs.oracle.com › javase › tutorial › collections"
function toHint(url: string): string {
  try {
    const { hostname, pathname } = new URL(url);
    const path = pathname
      .split("/")
      .filter((part) => part !== "" && part !== "index.html");

    return [hostname, ...path].join(" › ");
  } catch {
    return url;
  }
}

// Static documents ------------------------------------------------------------

function buildConceptDocuments(areaTitleById: Map<string, string>): IndexDocument[] {
  return concepts.map((concept) => {
    const aliases = CONCEPT_ALIASES[concept.id] ?? [];

    return toDocument({
      key: `concept:${concept.id}`,
      type: "concept",
      title: concept.title,
      conceptIds: [],
      target: { kind: "concept", conceptId: concept.id },
      fields: [
        field("Descrição", concept.description, WEIGHT.description),
        field(
          "Área",
          areaTitleById.get(concept.areaId) ?? "",
          WEIGHT.description,
          true,
        ),
        ...(aliases.length > 0
          ? [field("Sinônimos", aliases.join(" · "), WEIGHT.topics)]
          : []),
      ],
    });
  });
}

function buildAreaDocuments(): IndexDocument[] {
  return knowledgeAreas.map((area) =>
    toDocument({
      key: `area:${area.id}`,
      type: "area",
      title: area.title,
      conceptIds: [],
      target: { kind: "area", areaId: area.id },
      fields: [
        field(
          "Conceitos",
          concepts
            .filter((concept) => concept.areaId === area.id)
            .map((concept) => concept.title)
            .join(" "),
          WEIGHT.description,
          true,
        ),
      ],
    }),
  );
}

function buildContentDocuments(): IndexDocument[] {
  return concepts.flatMap((concept) => {
    const content = getConceptContent(concept.id);

    if (content === null) {
      return [];
    }

    return [
      toDocument({
        key: `content:${concept.id}`,
        type: "content",
        title: "Guia de estudo",
        hasTitle: false,
        conceptIds: [concept.id],
        target: { kind: "concept", conceptId: concept.id, section: "study-guide" },
        fields: [
          field("Guia de estudo", "Guia de estudo", WEIGHT.topics),
          field("Tópicos principais", content.topics.join(" · "), WEIGHT.topics),
          field("Resumo de estudo", content.summary, WEIGHT.summary),
          field("Objetivos de aprendizado", content.objectives.join(" "), WEIGHT.objectives),
          field("Lições práticas", content.takeaways.join(" "), WEIGHT.takeaways),
        ],
      }),
    ];
  });
}

function buildPracticeDocuments(): IndexDocument[] {
  return concepts.flatMap((concept) => {
    const exercises = getExercisesByConceptId(concept.id);

    if (exercises.length === 0) {
      return [];
    }

    const prompts = exercises
      .flatMap(({ prompt, hint }) => [prompt, hint ?? ""])
      .join(" ");

    return [
      toDocument({
        key: `practice:${concept.id}`,
        type: "content",
        title: "Prática",
        hasTitle: false,
        conceptIds: [concept.id],
        target: { kind: "concept", conceptId: concept.id, section: "practice" },
        fields: [
          field("Prática", "Prática", WEIGHT.topics),
          field("Exercícios", prompts, WEIGHT.summary),
        ],
      }),
    ];
  });
}

function referenceDocument(reference: StudyReference): IndexDocument {
  const source = referenceTypeLabels[reference.type];
  const alias = SOURCE_ALIASES[reference.type];

  return toDocument({
    key: `reference:${reference.url}`,
    type: "reference",
    title: reference.title,
    source,
    conceptIds: [],
    target: { kind: "external", url: reference.url },
    hint: toHint(reference.url),
    fields: [
      field("Fonte", alias ? `${source} ${alias}` : source, WEIGHT.source, true),
    ],
  });
}

function resourceDocument(resource: StudyResource, conceptId: string): IndexDocument {
  const source = resourceTypeLabels[resource.type];
  const fields = [
    field("Descrição", resource.description, WEIGHT.description),
    field("Plataforma", source, WEIGHT.source, true),
  ];

  if (resource.url === null) {
    return toDocument({
      key: `resource:${conceptId}:${resource.title}`,
      type: "resource",
      title: resource.title,
      source,
      conceptIds: [],
      // A project suggestion has no page: it opens where the concept lists it.
      target: { kind: "concept", conceptId, section: "resources" },
      fields,
    });
  }

  return toDocument({
    key: `resource:${resource.url}`,
    type: "resource",
    title: resource.title,
    source,
    conceptIds: [],
    target: { kind: "external", url: resource.url },
    hint: toHint(resource.url),
    fields,
  });
}

// The same reference or challenge is listed by many concepts: it is indexed
// once, with every concept that lists it.
function buildResourceDocuments(): IndexDocument[] {
  const documents = new Map<string, IndexDocument>();
  const add = (document: IndexDocument, conceptId: string) => {
    const existing = documents.get(document.key) ?? document;

    if (!existing.conceptIds.includes(conceptId)) {
      existing.conceptIds.push(conceptId);
    }

    documents.set(existing.key, existing);
  };

  for (const { id } of concepts) {
    const material = getConceptResources(id);

    for (const reference of material?.references ?? []) {
      add(referenceDocument(reference), id);
    }

    for (const resource of material?.resources ?? []) {
      add(resourceDocument(resource, id), id);
    }
  }

  return [...documents.values()];
}

function buildStaticDocuments(): IndexDocument[] {
  const areaTitleById = new Map(knowledgeAreas.map((area) => [area.id, area.title]));

  return withConceptTitles([
    ...buildConceptDocuments(areaTitleById),
    ...buildAreaDocuments(),
    ...buildContentDocuments(),
    ...buildPracticeDocuments(),
    ...buildResourceDocuments(),
  ]);
}

// Notes ------------------------------------------------------------------------

// A note has no title field: when it starts with a short line followed by more
// text, that line is its title and the rest is its content.
function splitNote(notes: string): { title: string | null; body: string } {
  const lines = notes
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== "");

  if (lines.length > 1 && lines[0].length <= NOTE_TITLE_MAX_LENGTH) {
    return {
      title: lines[0].replace(/^#+\s*/, ""),
      body: lines.slice(1).join("\n"),
    };
  }

  return { title: null, body: lines.join("\n") };
}

function buildCustomCourseDocuments(courseId: string): {
  documents: IndexDocument[];
  lessonTitleNormById: Map<string, string>;
} {
  const lessonTitleNormById = new Map<string, string>();
  if (courseId === DEFAULT_COURSE_ID) {
    return { documents: [], lessonTitleNormById };
  }

  const course = getCourseById(courseId);
  if (!isLearningPathAvailable(course)) {
    return { documents: [], lessonTitleNormById };
  }

  const modules = [...(course.modules ?? [])].sort((a, b) => a.order - b.order);
  const lessons = [...(course.lessons ?? [])].sort((a, b) => a.order - b.order);
  const moduleTitleById = new Map(modules.map((module) => [module.id, module.title]));

  for (const lesson of lessons) {
    lessonTitleNormById.set(lesson.id, normalizeText(lesson.title));
  }

  const lessonDocuments = lessons.map((lesson) => {
    const moduleTitle =
      (lesson.moduleId ? moduleTitleById.get(lesson.moduleId) : undefined) ??
      lesson.moduleTitle ??
      modules[0]?.title ??
      course.title;
    const descriptionText = lesson.description?.trim() || course.description || course.title;

    return toDocument({
      key: `concept:${lesson.id}`,
      type: "concept",
      title: lesson.title,
      conceptIds: [],
      target: { kind: "concept", conceptId: lesson.id },
      fields: [
        field("Descrição", descriptionText, WEIGHT.description),
        field("Área", moduleTitle, WEIGHT.description, true),
        field("Trilha", course.title, WEIGHT.source, true),
      ],
    });
  });

  const areaDocuments = modules.map((module) => {
    const moduleLessons = lessons.filter((lesson) => lesson.moduleId === module.id);
    return toDocument({
      key: `area:${module.id}`,
      type: "area",
      title: module.title,
      conceptIds: [],
      target: { kind: "area", areaId: module.id },
      fields: [
        field(
          "Conceitos",
          moduleLessons.map((lesson) => lesson.title).join(" "),
          WEIGHT.description,
          true,
        ),
        ...(module.description?.trim()
          ? [field("Descrição", module.description.trim(), WEIGHT.description)]
          : []),
      ],
    });
  });

  return {
    documents: withConceptTitles([...lessonDocuments, ...areaDocuments], lessonTitleNormById),
    lessonTitleNormById,
  };
}

function buildNoteDocuments(extraTitleNormById: ReadonlyMap<string, string>): IndexDocument[] {
  const conceptIds = new Set([
    ...concepts.map((concept) => concept.id),
    ...extraTitleNormById.keys(),
  ]);

  return withConceptTitles(
    listNotes()
      .filter(({ conceptId }) => conceptIds.has(conceptId))
      .map(({ conceptId, notes }) => {
        const { title, body } = splitNote(notes);

        return toDocument({
          key: `note:${conceptId}`,
          type: "note",
          title: title ?? "Nota pessoal",
          hasTitle: title !== null,
          conceptIds: [conceptId],
          target: { kind: "concept", conceptId, section: "notes" },
          fields: [field("Nota", body, WEIGHT.note)],
        });
      }),
    extraTitleNormById,
  );
}

// Access ---------------------------------------------------------------------

let staticDocuments: IndexDocument[] | null = null;
let current: {
  courseId: string;
  courseRevision: number;
  notesRevision: number;
  documents: IndexDocument[];
} | null = null;

// Every document of the index, including the active custom course's lessons,
// modules and notes when a custom course is selected.
export function getSearchDocuments(courseId = getActiveCourseId()): IndexDocument[] {
  staticDocuments ??= buildStaticDocuments();

  const notesRevision = getNotesRevision();
  const courseRevision = getActiveCourseRevision();

  if (
    current?.courseId !== courseId ||
    current?.courseRevision !== courseRevision ||
    current?.notesRevision !== notesRevision
  ) {
    const custom = buildCustomCourseDocuments(courseId);
    current = {
      courseId,
      courseRevision,
      notesRevision,
      documents: [
        ...custom.documents,
        ...staticDocuments,
        ...buildNoteDocuments(custom.lessonTitleNormById),
      ],
    };
  }

  return current.documents;
}
