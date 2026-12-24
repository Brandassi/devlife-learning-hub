// Shuffling of the answers of every multiple-choice exercise (practice, review, lesson challenge, War Room): the right
// answer must not sit in the same place every time. The shuffle only changes how the options are SHOWN; what is stored
// and graded keeps pointing at the original option (its index or its id), so results saved before stay valid.

export type Random = () => number;

// A small deterministic generator (mulberry32), for tests and for a stable order inside one rendering.
export function seededRandom(seed: number): Random {
  let state = seed >>> 0;

  return () => {
    state = (state + 0x6d2b79f5) >>> 0;

    let t = state;

    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);

    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Fisher-Yates on a copy: the input is never modified.
export function shuffled<T>(items: readonly T[], random: Random = Math.random): T[] {
  const copy = [...items];

  for (let index = copy.length - 1; index > 0; index -= 1) {
    const other = Math.floor(random() * (index + 1));

    [copy[index], copy[other]] = [copy[other], copy[index]];
  }

  return copy;
}

// The options with the position they have in the source (the index the answer is graded by), in a shuffled order.
export interface PlacedOption<T> {
  value: T;
  // Where it is in the original list: what is stored as the answer.
  index: number;
}

// Never leaves the original order when there is more than one option: a shuffle that comes out identical is shuffled again,
// so a retry never shows the same layout twice in a row.
export function shuffledOptions<T>(options: readonly T[], random: Random = Math.random, avoidOrder?: readonly number[]): PlacedOption<T>[] {
  const placed = options.map((value, index) => ({ value, index }));

  if (placed.length < 2) {
    return placed;
  }

  const sameAs = (order: readonly PlacedOption<T>[], target: readonly number[]) => order.every((item, position) => item.index === target[position]);
  let result = shuffled(placed, random);

  for (let attempt = 0; attempt < 8 && (sameAs(result, placed.map((item) => item.index)) || (avoidOrder !== undefined && sameAs(result, avoidOrder))); attempt += 1) {
    result = shuffled(placed, random);
  }

  return result;
}
