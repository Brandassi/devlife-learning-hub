import drillCardsData from "../data/drillCards.json";
import type { DrillCard, DrillCardCategory, DrillCardDifficulty } from "../types/drillCards";

export const DRILL_CARDS_MASTERY_STORAGE_KEY = "devlife.drill_cards_mastery.v1";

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

export function saveCardMastery(cardId: string, mastered: boolean): void {
  const ids = getMasteredCardIds();

  if (mastered) {
    ids.add(cardId);
  } else {
    ids.delete(cardId);
  }

  try {
    window.localStorage.setItem(DRILL_CARDS_MASTERY_STORAGE_KEY, JSON.stringify([...ids]));
  } catch {
    // Storage full or blocked: the in-memory state of the page keeps working.
  }
}
