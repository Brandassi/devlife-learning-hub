import type { ExcerptPart } from "../types/Search";

const EXCERPT_LENGTH = 150;
// How much text may come before the first match.
const LEAD = 40;

function fold(char: string): string {
  return char
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

// Folds a text like normalizeText does (no accents, lower case), keeping the
// index in the original of every folded character, so a match found in the
// folded text can be shown in the original one.
function foldWithOrigin(text: string): { folded: string; origin: number[] } {
  let folded = "";
  const origin: number[] = [];

  for (let index = 0; index < text.length; index += 1) {
    const part = fold(text[index]);

    for (let at = 0; at < part.length; at += 1) {
      folded += part[at];
      origin.push(index);
    }
  }

  return { folded, origin };
}

const isWordChar = (char: string | undefined) =>
  char !== undefined && /[\p{L}\p{N}]/u.test(char);

// Where each term occurs in the original text, widened to the whole word it is
// in (a term is often only the beginning of the word), overlapping ranges
// merged.
function findRanges(text: string, terms: string[]): [number, number][] {
  const { folded, origin } = foldWithOrigin(text);
  const ranges: [number, number][] = [];

  for (const term of terms) {
    if (term === "") {
      continue;
    }

    for (
      let at = folded.indexOf(term);
      at !== -1;
      at = folded.indexOf(term, at + term.length)
    ) {
      let start = origin[at];
      let end = origin[at + term.length - 1] + 1;

      while (isWordChar(text[start - 1])) {
        start -= 1;
      }

      while (isWordChar(text[end])) {
        end += 1;
      }

      ranges.push([start, end]);
    }
  }

  ranges.sort((a, b) => a[0] - b[0]);

  const merged: [number, number][] = [];

  for (const [start, end] of ranges) {
    const last = merged[merged.length - 1];

    if (last && start <= last[1]) {
      last[1] = Math.max(last[1], end);
    } else {
      merged.push([start, end]);
    }
  }

  return merged;
}

// A short window of the text around the first match, with every match marked.
// Without a match it is the beginning of the text. The terms are the folded
// ones the search uses.
export function buildExcerpt(
  text: string,
  terms: string[],
  length: number = EXCERPT_LENGTH,
): ExcerptPart[] {
  const ranges = findRanges(text, terms);
  const first = ranges[0];
  let start = first ? Math.max(0, first[0] - LEAD) : 0;

  // Start on a word.
  while (start > 0 && first && start < first[0] && !/\s/.test(text[start - 1])) {
    start += 1;
  }

  let end = Math.min(text.length, start + length);
  const floor = first ? first[1] : start;

  // End on a word, but never inside the first match.
  while (end < text.length && end > floor && !/\s/.test(text[end])) {
    end -= 1;
  }

  const parts: ExcerptPart[] = [];
  const push = (value: string, match: boolean) => {
    const clean = value.replace(/\s+/g, " ");

    if (clean !== "") {
      parts.push({ text: clean, match });
    }
  };
  let cursor = start;

  if (start > 0) {
    push("… ", false);
  }

  for (const [from, to] of ranges) {
    if (to <= start || from >= end) {
      continue;
    }

    const clippedFrom = Math.max(from, start);
    const clippedTo = Math.min(to, end);

    push(text.slice(cursor, clippedFrom), false);
    push(text.slice(clippedFrom, clippedTo), true);
    cursor = clippedTo;
  }

  push(text.slice(cursor, end), false);

  if (end < text.length) {
    push(" …", false);
  }

  return parts;
}
