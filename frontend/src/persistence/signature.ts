import type { BackupFile } from "./schema";

// A short fingerprint of what the learner has produced, to tell whether two
// copies (the browser's and MySQL's) hold the same data. It covers the
// sections that are stored; mastery (derived) and createdAt are left out, and
// so is the concept an exercise result is filed under, which only the
// database copy carries.

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(canonical);
  }

  if (typeof value === "object" && value !== null) {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .filter(([, entry]) => entry !== undefined)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([key, entry]) => [key, canonical(entry)]),
    );
  }

  return value;
}

// cyrb53: a fast 53-bit string hash, plenty to compare two copies.
function hash(text: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;

  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);

    h1 = Math.imul(h1 ^ code, 2654435761);
    h2 = Math.imul(h2 ^ code, 1597334677);
  }

  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);

  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

// A short fingerprint of one record's value (key order and undefined fields do not matter).
export function valueSignature(value: unknown): string {
  return hash(JSON.stringify(canonical(value)) ?? "null");
}

export function snapshotSignature(snapshot: BackupFile | null): string {
  if (snapshot === null) {
    return "empty";
  }

  const results = Object.fromEntries(
    Object.entries(snapshot.practice.results).map(([id, result]) => {
      const { conceptId: _conceptId, ...rest } = result;

      void _conceptId;

      return [id, rest];
    }),
  );

  return hash(
    JSON.stringify(
      canonical({
        progress: snapshot.progress,
        timeline: snapshot.timeline.lessons
          .slice()
          .sort((a, b) => (a.conceptId < b.conceptId ? -1 : 1)),
        reviews: snapshot.reviews,
        practice: { results },
        xp: snapshot.xp,
        notes: snapshot.notes,
      }),
    ),
  );
}
