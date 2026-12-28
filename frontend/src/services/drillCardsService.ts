import drillCardsData from "../data/drillCards.json";
import type { DrillCard, DrillCardCategory, DrillCardDifficulty } from "../types/drillCards";

export const DRILL_CARDS_MASTERY_STORAGE_KEY = "devlife.drill_cards_mastery.v1";
export const DRILL_CARDS_PROGRESS_STORAGE_KEY = "devlife.drill_cards_progress.v1";

const CATEGORIES: readonly DrillCardCategory[] = ["syntax", "control-flow", "exceptions", "collections", "oop-core"];
const DIFFICULTIES: readonly DrillCardDifficulty[] = ["iniciante", "intermediario"];

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function isDrillCard(value: unknown): value is DrillCard {
  if (typeof value !== "object" || value === null) return false;
  const card = value as Record<string, unknown>;

  return (
    isNonEmptyString(card.id) &&
    CATEGORIES.includes(card.category as DrillCardCategory) &&
    isNonEmptyString(card.categoryLabel) &&
    DIFFICULTIES.includes(card.difficulty as DrillCardDifficulty) &&
    isNonEmptyString(card.question) &&
    isNonEmptyString(card.answerSummary) &&
    isNonEmptyString(card.codeSnippet) &&
    isNonEmptyString(card.explanation) &&
    (card.practicalTip === undefined || isNonEmptyString(card.practicalTip))
  );
}

// Only well-formed cards with a unique id reach the screen.
const catalog: readonly DrillCard[] = (drillCardsData as readonly unknown[]).reduce<DrillCard[]>((cards, item) => {
  if (isDrillCard(item) && !cards.some((card) => card.id === item.id)) {
    cards.push(item);
  }
  return cards;
}, []);

export function getAllCards(): DrillCard[] {
  return [...catalog];
}

export function getCardsByCategory(category: DrillCardCategory | "all"): DrillCard[] {
  return category === "all" ? getAllCards() : catalog.filter((card) => card.category === category);
}

// Fisher-Yates over a copy: the input array is never touched.
export function shuffleCards(cards: DrillCard[]): DrillCard[] {
  const shuffled = [...cards];

  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const target = Math.floor(Math.random() * (index + 1));
    [shuffled[index], shuffled[target]] = [shuffled[target], shuffled[index]];
  }

  return shuffled;
}

export function getMasteredCardIds(): Set<string> {
  try {
    const raw = window.localStorage.getItem(DRILL_CARDS_MASTERY_STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];

    return new Set(Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string") : []);
  } catch {
    return new Set();
  }
}

export interface DrillCardsProgress {
  cardId: string;
  category: DrillCardCategory | "all";
  pendingOnly: boolean;
}

export function getDrillCardsProgress(): DrillCardsProgress | null {
  try {
    const raw = window.localStorage.getItem(DRILL_CARDS_PROGRESS_STORAGE_KEY);
    const value: unknown = raw ? JSON.parse(raw) : null;
    if (typeof value !== "object" || value === null) return null;
    const progress = value as Partial<DrillCardsProgress>;
    if (
      typeof progress.cardId !== "string" ||
      !catalog.some((card) => card.id === progress.cardId) ||
      (progress.category !== "all" && !CATEGORIES.includes(progress.category as DrillCardCategory)) ||
      typeof progress.pendingOnly !== "boolean"
    ) {
      return null;
    }
    return progress as DrillCardsProgress;
  } catch {
    return null;
  }
}

export function saveDrillCardsProgress(progress: DrillCardsProgress): boolean {
  if (!catalog.some((card) => card.id === progress.cardId)) return false;
  try {
    window.localStorage.setItem(DRILL_CARDS_PROGRESS_STORAGE_KEY, JSON.stringify(progress));
    return true;
  } catch {
    return false;
  }
}

export interface ResolvedDrillDeckState {
  category: DrillCardCategory | "all";
  pendingOnly: boolean;
  deck: DrillCard[];
  index: number;
}

export function resolveInitialDrillDeckState(
  requestedCardId: string | null | undefined,
  savedProgress: DrillCardsProgress | null = getDrillCardsProgress(),
  masteredIds: ReadonlySet<string> = getMasteredCardIds(),
): ResolvedDrillDeckState {
  const normalizedCardId = requestedCardId?.trim() ?? "";
  const targetCard = normalizedCardId
    ? catalog.find((card) => card.id === normalizedCardId)
    : undefined;

  if (targetCard) {
    const category: DrillCardCategory | "all" =
      savedProgress?.category === "all" || savedProgress?.category === targetCard.category
        ? savedProgress.category
        : "all";
    const pendingOnly = Boolean(savedProgress?.pendingOnly && !masteredIds.has(targetCard.id));
    const deck = getCardsByCategory(category).filter(
      (item) => !pendingOnly || !masteredIds.has(item.id),
    );
    const targetIndex = deck.findIndex((item) => item.id === targetCard.id);
    return {
      category,
      pendingOnly,
      deck,
      index: targetIndex >= 0 ? targetIndex : 0,
    };
  }

  const category = savedProgress?.category ?? "all";
  const pendingOnly = savedProgress?.pendingOnly ?? false;
  const deck = getCardsByCategory(category).filter(
    (item) => !pendingOnly || !masteredIds.has(item.id),
  );
  const restoredIndex = deck.findIndex((item) => item.id === savedProgress?.cardId);
  return {
    category,
    pendingOnly,
    deck,
    index: restoredIndex >= 0 ? restoredIndex : 0,
  };
}

export function saveCardMastery(cardId: string, mastered: boolean): boolean {
  if (!catalog.some((card) => card.id === cardId)) return false;
  const ids = getMasteredCardIds();

  if (mastered) {
    ids.add(cardId);
  } else {
    ids.delete(cardId);
  }

  try {
    window.localStorage.setItem(DRILL_CARDS_MASTERY_STORAGE_KEY, JSON.stringify([...ids]));
    return true;
  } catch {
    return false;
  }
}
