import type { GlossaryTerm } from "../../types/glossary";

export type GlossarySegment =
  | { kind: "text"; text: string }
  | { kind: "term"; text: string; term: GlossaryTerm };

interface Matcher {
  pattern: RegExp;
  byName: Map<string, GlossaryTerm>;
}

const escapeRegExp = (value: string): string => value.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");

// Unicode-aware word boundaries: \b treats accented letters as non-word characters.
const WORD_BEFORE = "(?<![\\p{L}\\p{N}_])";
const WORD_AFTER = "(?![\\p{L}\\p{N}_])";

const matcherCache = new Map<string, Matcher | null>();

function buildMatcher(terms: readonly GlossaryTerm[]): Matcher | null {
  const key = terms.map((item) => `${item.id}\u0000${item.term}`).join("\u0001");

  if (matcherCache.has(key)) return matcherCache.get(key) ?? null;

  const byName = new Map<string, GlossaryTerm>();
  for (const item of terms) {
    const name = item.term.trim().toLocaleLowerCase("pt-BR");
    // The first term wins on a repeated name, so the built-in catalog beats an authored namesake.
    if (name.length > 1 && !byName.has(name)) byName.set(name, item);
  }

  // Longest first: "API Gateway" must win over "API".
  const names = [...byName.keys()].sort((a, b) => b.length - a.length || a.localeCompare(b));
  const matcher = names.length
    ? {
        pattern: new RegExp(`${WORD_BEFORE}(?:${names.map(escapeRegExp).join("|")})${WORD_AFTER}`, "giu"),
        byName,
      }
    : null;

  if (matcherCache.size > 20) matcherCache.clear();
  matcherCache.set(key, matcher);
  return matcher;
}

// Splits one block of prose into plain text and glossary terms. Only the first occurrence of each
// term is marked; `seen` lets several pieces of the same block share that limit.
export function splitByGlossaryTerms(
  text: string,
  terms: readonly GlossaryTerm[],
  seen: Set<string> = new Set(),
): GlossarySegment[] {
  const matcher = buildMatcher(terms);

  if (!matcher || !text) return text ? [{ kind: "text", text }] : [];

  const segments: GlossarySegment[] = [];
  const pattern = new RegExp(matcher.pattern.source, matcher.pattern.flags);
  let cursor = 0;

  for (const match of text.matchAll(pattern)) {
    const found = matcher.byName.get(match[0].toLocaleLowerCase("pt-BR"));

    if (!found || seen.has(found.id)) continue;

    seen.add(found.id);
    if (match.index > cursor) segments.push({ kind: "text", text: text.slice(cursor, match.index) });
    segments.push({ kind: "term", text: match[0], term: found });
    cursor = match.index + match[0].length;
  }

  if (cursor < text.length) segments.push({ kind: "text", text: text.slice(cursor) });
  return segments;
}
