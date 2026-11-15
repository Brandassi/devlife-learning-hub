import type { LessonBrief, ResumeDecision, SessionBrief } from "../types/Resume";
import type { StudyPlan } from "../types/StudyPlan";
import { resolveFocus } from "./coachEngine";
import { concepts, knowledgeAreas } from "./generatedData";
import { progressOf } from "./guidedSessionEngine";
import { measureStep } from "./guidedSessionService";
import { getGuidedSession } from "./guidedSessionStore";
import { getProgressSnapshot, getVideoProgress } from "./progressService";
import { decideResume } from "./resumeEngine";
import { getLessonMinutes, getStudyPlan } from "./studyPlanService";

// Where the learner should go now, from what the other services already hold:
// the guided session (its store), the lesson in progress (progress, through the
// coach's own focus rule), and the study plan (which holds the next lesson, the
// reviews and the practice, from review, mastery, diagnosis, Mistake
// Intelligence and the timeline). It reads only, owns nothing and stores
// nothing. resumeEngine holds the priority.

const areaTitle = new Map(knowledgeAreas.map((area) => [area.id, area.title]));

function readSession(): SessionBrief | null {
  const session = getGuidedSession();

  if (session === null || session.finishedAt !== null) {
    return null;
  }

  const current = session.currentIndex >= 0 ? session.steps[session.currentIndex] : null;
  const progress = progressOf(session, current ? measureStep(current) : null);

  return {
    minutes: session.minutes,
    currentNumber: progress.currentNumber,
    total: progress.total,
    current: current?.action ?? null,
    next: progress.next?.action ?? null,
    remainingMinutes: progress.remainingMinutes,
  };
}

// The lesson the learner is on, when one was started and not finished: the
// coach's focus rule (the one being watched, otherwise the furthest).
function readLesson(): LessonBrief | null {
  const snapshot = getProgressSnapshot();
  const list = concepts.map((concept) => ({
    id: concept.id,
    title: concept.title,
    areaTitle: areaTitle.get(concept.areaId) ?? concept.areaId,
    status: snapshot.statusById.get(concept.id) ?? ("NOT_STARTED" as const),
  }));
  const watched = new Map(
    list.flatMap(({ id, status }) =>
      status === "IN_PROGRESS" ? [[id, getVideoProgress(id)?.watchedPercent ?? 0] as const] : [],
    ),
  );
  const focus = resolveFocus({
    concepts: list,
    currentConceptId: snapshot.currentConceptId,
    watchedPercentById: watched,
  });

  if (focus === null || focus.status !== "IN_PROGRESS") {
    return null;
  }

  return {
    conceptId: focus.id,
    title: focus.title,
    areaTitle: focus.areaTitle,
    watchedPercent: Math.round(watched.get(focus.id) ?? 0),
    lessonMinutes: getLessonMinutes(focus.id),
  };
}

function readNextLesson(): LessonBrief | null {
  const snapshot = getProgressSnapshot();
  const nextId =
    snapshot.currentConceptId !== null && snapshot.statusById.get(snapshot.currentConceptId) !== "IN_PROGRESS"
      ? snapshot.currentConceptId
      : snapshot.nextConceptId;

  if (!nextId) {
    return null;
  }

  const concept = concepts.find((c) => c.id === nextId);

  if (!concept) {
    return null;
  }

  return {
    conceptId: concept.id,
    title: concept.title,
    areaTitle: areaTitle.get(concept.areaId) ?? concept.areaId,
    watchedPercent: 0,
    lessonMinutes: getLessonMinutes(concept.id),
  };
}

const firstConceptId = concepts[0]?.id ?? null;

// The cheap answer: a session or a lesson in progress, or null. For the places
// that only need to know whether there is something to resume (the sidebar):
// it never builds the study plan.
export function getResumeShortcut(): ResumeDecision | null {
  return decideResume({
    session: readSession(),
    lesson: readLesson(),
    plan: null,
    firstConceptId,
    totalConcepts: concepts.length,
  });
}

// The whole decision. A page that already has the study plan passes it, so
// nothing is calculated twice; otherwise it is built only if needed.
export function getResume(plan?: StudyPlan): ResumeDecision {
  return decideResume({
    session: readSession(),
    lesson: readLesson(),
    plan: () => plan ?? getStudyPlan(),
    firstConceptId,
    totalConcepts: concepts.length,
    fallbackNextLesson: readNextLesson(),
  });
}
