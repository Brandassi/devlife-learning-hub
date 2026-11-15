// A diff between two versions of a note, for the conflict inspector. Pure: it reads and changes nothing.
//
// The two sides are called "mine" (the text of the device that is looking) and "theirs". The result is one list of
// segments in reading order; a segment is shared by both, or only in mine, or only in theirs. Each side of the
// inspector draws its own text from it (sideOf), highlighting only what the other side does not have.

type DiffKind = "same" | "mine" | "theirs";

export interface DiffSegment {
  kind: DiffKind;
  text: string;
}

// Beyond this many comparisons the exact diff is not worth the wait: lines are compared instead, and past that the
// texts are shown as simply different.
const WORD_BUDGET = 4_000_000;
const LINE_BUDGET = 16_000_000;

const WORDS = /\s+|[^\s]+/g;
const LINES = /[^\n]*\n|[^\n]+$/g;

function tokens(text: string, pattern: RegExp): string[] {
  return text.match(pattern) ?? [];
}

// Longest common subsequence of two token lists, as a list of segments.
function lcs(a: string[], b: string[]): DiffSegment[] {
  const width = b.length + 1;
  const table = new Uint32Array((a.length + 1) * width);

  for (let i = a.length - 1; i >= 0; i -= 1) {
    for (let j = b.length - 1; j >= 0; j -= 1) {
      table[i * width + j] = a[i] === b[j] ? table[(i + 1) * width + j + 1] + 1 : Math.max(table[(i + 1) * width + j], table[i * width + j + 1]);
    }
  }

  const out: DiffSegment[] = [];
  const push = (kind: DiffKind, text: string) => {
    const last = out[out.length - 1];

    if (last?.kind === kind) {
      last.text += text;
    } else {
      out.push({ kind, text });
    }
  };
  let i = 0;
  let j = 0;

  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      push("same", a[i]);
      i += 1;
      j += 1;
    } else if (table[(i + 1) * width + j] >= table[i * width + j + 1]) {
      push("mine", a[i]);
      i += 1;
    } else {
      push("theirs", b[j]);
      j += 1;
    }
  }

  for (; i < a.length; i += 1) {
    push("mine", a[i]);
  }

  for (; j < b.length; j += 1) {
    push("theirs", b[j]);
  }

  return out;
}

export function diffNotes(mine: string, theirs: string): DiffSegment[] {
  if (mine === theirs) {
    return mine === "" ? [] : [{ kind: "same", text: mine }];
  }

  const words = [tokens(mine, WORDS), tokens(theirs, WORDS)] as const;

  if (words[0].length * words[1].length <= WORD_BUDGET) {
    return lcs(words[0], words[1]);
  }

  const lines = [tokens(mine, LINES), tokens(theirs, LINES)] as const;

  if (lines[0].length * lines[1].length <= LINE_BUDGET) {
    return lcs(lines[0], lines[1]);
  }

  return [
    ...(mine === "" ? [] : [{ kind: "mine" as const, text: mine }]),
    ...(theirs === "" ? [] : [{ kind: "theirs" as const, text: theirs }]),
  ];
}

// What one side shows: the shared text and what only it has. Changed words separated only by spaces are one mark
// (the spaces between them are part of the change), so a rewritten sentence reads as one highlight, not as confetti.
export function sideOf(segments: readonly DiffSegment[], side: "mine" | "theirs"): DiffSegment[] {
  const own = segments.filter((segment) => segment.kind === "same" || segment.kind === side);
  const out: DiffSegment[] = [];

  for (let index = 0; index < own.length; index += 1) {
    const segment = own[index];
    const last = out[out.length - 1];
    const bridge = segment.kind === "same" && /^\s+$/.test(segment.text) && last?.kind === side && own[index + 1]?.kind === side;

    if (last?.kind === segment.kind) {
      last.text += segment.text;
    } else if (bridge) {
      last.text += segment.text;
    } else {
      out.push({ kind: segment.kind, text: segment.text });
    }
  }

  return out;
}

export interface DiffStats {
  // Words only in mine / only in theirs.
  onlyMine: number;
  onlyTheirs: number;
}

export function diffStats(segments: readonly DiffSegment[]): DiffStats {
  const count = (kind: DiffKind) =>
    segments.filter((segment) => segment.kind === kind).reduce((total, segment) => total + (segment.text.match(/[^\s]+/g)?.length ?? 0), 0);

  return { onlyMine: count("mine"), onlyTheirs: count("theirs") };
}

// A starting point for "Mesclar": the other side's text, then the lines of mine that it does not have. It is only
// a draft in an editor: the person decides what stays.
export function suggestMerge(mine: string | null, theirs: string | null): string {
  if (mine === null || mine === "") {
    return theirs ?? "";
  }

  if (theirs === null || theirs === "" || theirs === mine) {
    return mine;
  }

  const known = new Set(theirs.split("\n").map((line) => line.trim()));
  const extra = mine.split("\n").filter((line) => line.trim() !== "" && !known.has(line.trim()));

  return extra.length === 0 ? theirs : `${theirs.replace(/\s+$/, "")}\n\n${extra.join("\n")}`;
}
