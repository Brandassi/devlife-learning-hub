import type { DrillCard } from "../types/drillCards";
import type { CommonTrap } from "./architecturePlaybookService";
import { getAllCards } from "./drillCardsService";
import { getIncidentScenarios, type IncidentScenario } from "./incidentLabService";
import { addQuestionFromSource, type MeetingQuestion } from "./studyNotesService";

// What the "Levar para 1:1" buttons put in front of the learner: a title and a context that make sense to the
// leader on their own, ready to be edited before saving.
export interface MeetingDraft {
  title: string;
  context: string;
  originUrl?: string;
}

const MAX_TITLE = 140;
const MAX_LOG_LINES = 12;
const MAX_BLOCK = 900;

const clip = (value: string, max: number): string => {
  const clean = value.trim();

  return clean.length > max ? `${clean.slice(0, max - 1).trimEnd()}…` : clean;
};

const joinBlocks = (blocks: ReadonlyArray<string | null | undefined>): string =>
  blocks.filter((block): block is string => Boolean(block && block.trim())).join("\n\n");

export function buildIncidentDraft(
  scenario: Pick<IncidentScenario, "ticketNumber" | "title" | "rawLogSnippet" | "question"> & { id?: string },
  hypothesis?: string,
  originUrl?: string,
): MeetingDraft {
  const log = scenario.rawLogSnippet.trim().split("\n").slice(0, MAX_LOG_LINES).join("\n");
  const resolvedOriginUrl =
    originUrl ??
    (scenario.id?.trim()
      ? `/incidents?incidente=${encodeURIComponent(scenario.id.trim())}`
      : "/incidents");

  return {
    title: clip(`War Room: Chamado #${scenario.ticketNumber} - ${scenario.title}`, MAX_TITLE),
    context: joinBlocks([
      log ? `Log de erro:\n${clip(log, MAX_BLOCK)}` : null,
      scenario.question.trim() ? `Pergunta do chamado: ${scenario.question.trim()}` : null,
      hypothesis?.trim() ? `Hipótese investigada: ${hypothesis.trim()}` : null,
    ]),
    originUrl: resolvedOriginUrl,
  };
}

export function buildTrapDraft(trap: Pick<CommonTrap, "trapTitle" | "analogy" | "whatHappens">, originUrl = "/playbook"): MeetingDraft {
  return {
    title: clip(`Playbook: ${trap.trapTitle}`, MAX_TITLE),
    context: joinBlocks([
      trap.analogy?.trim() ? `Analogia do dia a dia: ${trap.analogy.trim()}` : null,
      trap.whatHappens.trim() ? `Por que dá ruim em produção: ${trap.whatHappens.trim()}` : null,
    ]),
    originUrl,
  };
}

export function buildFlashcardDraft(
  card: Pick<DrillCard, "question" | "codeSnippet"> & { id?: string },
  originUrl?: string,
): MeetingDraft {
  const resolvedOriginUrl =
    originUrl ??
    (card.id?.trim()
      ? `/drill-cards?card=${encodeURIComponent(card.id.trim())}`
      : "/drill-cards");

  return {
    title: clip(`Java: ${card.question}`, MAX_TITLE),
    context: joinBlocks([
      card.codeSnippet.trim() ? `Código:\n${card.codeSnippet.trim()}` : null,
      "Minha dúvida sobre a sintaxe: ",
    ]),
    originUrl: resolvedOriginUrl,
  };
}

export function resolveQuestionOriginUrl(
  question: Pick<MeetingQuestion, "title" | "originUrl">,
): string | undefined {
  const raw = question.originUrl?.trim();
  if (!raw) return undefined;
  if (raw.includes("?") || raw.includes("#")) {
    return raw;
  }

  if (raw === "/incidents") {
    const ticketMatch = question.title.match(/#(INC-[A-Za-z0-9-]+)/i);
    if (ticketMatch) {
      const normalizedTicket = ticketMatch[1].toLowerCase();
      const matched = getIncidentScenarios().find(
        (scenario) =>
          scenario.ticketNumber.toLowerCase() === normalizedTicket ||
          scenario.id.toLowerCase() === normalizedTicket,
      );
      return `/incidents?incidente=${encodeURIComponent(matched?.id ?? ticketMatch[1])}`;
    }
  }

  if (raw === "/drill-cards") {
    const prefix = "Java:";
    const extractedQuestion = question.title.startsWith(prefix)
      ? question.title.slice(prefix.length).trim()
      : question.title.trim();
    const cleanedQuestion = extractedQuestion.replace(/…$/, "").trim().toLowerCase();
    if (cleanedQuestion) {
      const matchedCard = getAllCards().find((card) => {
        const normalizedCardQuestion = card.question.trim().toLowerCase();
        return (
          normalizedCardQuestion === cleanedQuestion ||
          normalizedCardQuestion.startsWith(cleanedQuestion)
        );
      });
      if (matchedCard) {
        return `/drill-cards?card=${encodeURIComponent(matchedCard.id)}`;
      }
    }
  }

  return raw;
}

export interface MeetingSaveResult {
  question: MeetingQuestion;
  created: boolean;
}

// Saves a draft in the 1:1 agenda (the Diário de Bordo). A blank title is refused; a blank context is fine.
export async function saveMeetingDraft(draft: MeetingDraft): Promise<MeetingSaveResult> {
  return addQuestionFromSource({
    title: draft.title,
    context: draft.context,
    originUrl: draft.originUrl,
  });
}
