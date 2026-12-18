import resourcesJson from "../generated/conceptResources.json";
import type {
  ConceptResources,
  ReferenceType,
  ResourceType,
  StudyReference,
  StudyResource,
} from "../types/ConceptResources";

// conceptResources.json is keyed by conceptId, like conceptContent.json. The
// JSON cannot express the type unions, so every record is validated here: an
// invalid one is dropped instead of breaking the concept page, and only
// https links are ever rendered.

const REFERENCE_TYPES: readonly ReferenceType[] = ["oracle", "dev-java", "javadoc", "junit"];
const RESOURCE_TYPES: readonly ResourceType[] = [
  "project",
  "hackerrank",
  "beecrowd",
  "exercism",
  "leetcode",
];

type RawRecord = Record<string, unknown>;

function isRecord(value: unknown): value is RawRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isString(value: unknown): value is string {
  return typeof value === "string" && value.trim() !== "";
}

function isContentLanguage(value: unknown): value is "en" | "pt" {
  return value === "en" || value === "pt";
}

function isHttpsUrl(value: unknown): value is string {
  if (!isString(value)) {
    return false;
  }

  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}

function toReference(raw: unknown): StudyReference | null {
  if (
    !isRecord(raw) ||
    !REFERENCE_TYPES.includes(raw.type as ReferenceType) ||
    !isString(raw.title) ||
    !isHttpsUrl(raw.url) ||
    !isContentLanguage(raw.language)
  ) {
    return null;
  }

  return {
    type: raw.type as ReferenceType,
    title: raw.title,
    url: raw.url,
    language: raw.language,
  };
}

function toResource(raw: unknown): StudyResource | null {
  if (
    !isRecord(raw) ||
    !RESOURCE_TYPES.includes(raw.type as ResourceType) ||
    !isString(raw.title) ||
    !isString(raw.description)
  ) {
    return null;
  }

  const type = raw.type as ResourceType;
  const hasUrl = raw.url !== null && raw.url !== undefined;
  const language = isContentLanguage(raw.language) ? raw.language : null;

  // Only a project may go without a link; any link given must be valid.
  if ((type !== "project" || hasUrl) && (!isHttpsUrl(raw.url) || language === null)) {
    return null;
  }

  return {
    type,
    title: raw.title,
    description: raw.description,
    url: hasUrl ? (raw.url as string) : null,
    ...(language === null ? {} : { language }),
  };
}

function toList<T>(
  value: unknown,
  convert: (raw: unknown) => T | null,
  where: string,
): T[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.flatMap((raw, index) => {
    const item = convert(raw);

    if (!item) {
      console.error(`Skipping invalid ${where} at index ${index} in generated/conceptResources.json.`);
    }

    return item ? [item] : [];
  });
}

const rawResources: unknown = resourcesJson;

if (!isRecord(rawResources)) {
  throw new Error("Invalid generated/conceptResources.json: expected an object.");
}

const resourcesByConceptId = new Map<string, ConceptResources>();

for (const [conceptId, raw] of Object.entries(rawResources)) {
  if (!isRecord(raw)) {
    console.error(`Skipping invalid entry "${conceptId}" in generated/conceptResources.json.`);
    continue;
  }

  const entry: ConceptResources = {
    references: toList(raw.references, toReference, `reference of "${conceptId}"`),
    resources: toList(raw.resources, toResource, `resource of "${conceptId}"`),
  };

  if (entry.references.length > 0 || entry.resources.length > 0) {
    resourcesByConceptId.set(conceptId, entry);
  }
}

// Returns null when the concept has neither, so callers render nothing.
export function getConceptResources(conceptId: string): ConceptResources | null {
  return resourcesByConceptId.get(conceptId) ?? null;
}
