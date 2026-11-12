import type { GraphEdge } from "../types/Graph";
import type {
  ConceptReadiness,
  ReadinessAssessment,
  ReadinessBoard,
} from "../types/Readiness";

// The readiness rules, as pure functions. They only interpret what the other
// services already know: the prerequisite relations of the graph (the source
// is a prerequisite of the target) and which concepts the learner completed.
// services/readinessService.ts gathers those inputs.

// Rules -------------------------------------------------------------------------

// READY with every prerequisite completed (or none), IN_PROGRESS with some,
// BLOCKED with none. The score is the share of prerequisites completed.
export function assessReadiness(
  total: number,
  completed: number,
): ReadinessAssessment {
  if (total === 0 || completed >= total) {
    return { level: "READY", score: 100, completed: total, total };
  }

  if (completed > 0) {
    return {
      level: "IN_PROGRESS",
      score: Math.round((completed / total) * 100),
      completed,
      total,
    };
  }

  return { level: "BLOCKED", score: 0, completed: 0, total };
}

// Prerequisites ---------------------------------------------------------------------

// The prerequisites of every concept, in learning-path order, from the
// prerequisite relations of the graph. The export guarantees they never form a
// cycle (KnowledgeStructureMapper refuses to produce one), so a concept can
// always become READY.
export function buildPrerequisiteMap(
  conceptIds: readonly string[],
  edges: readonly GraphEdge[],
): Map<string, string[]> {
  const order = new Map(conceptIds.map((id, position) => [id, position]));
  const prerequisites = new Map<string, Set<string>>(
    conceptIds.map((id) => [id, new Set()]),
  );

  for (const { source, target } of edges) {
    if (source !== target && order.has(source)) {
      prerequisites.get(target)?.add(source);
    }
  }

  return new Map(
    [...prerequisites].map(([id, set]) => [
      id,
      [...set].sort((a, b) => (order.get(a) ?? 0) - (order.get(b) ?? 0)),
    ]),
  );
}

// Board ---------------------------------------------------------------------------------

// The concepts still to learn, grouped by readiness. `items` come in
// learning-path order, which breaks every tie.
export function buildReadinessBoard(
  items: readonly ConceptReadiness[],
): ReadinessBoard {
  const pending = items.filter((item) => !item.learned);
  const byLevel = (level: ConceptReadiness["level"]) =>
    pending.filter((item) => item.level === level);
  const started = (item: ConceptReadiness) =>
    item.status === "IN_PROGRESS" ? 0 : 1;

  return {
    readyNext: [...byLevel("READY")].sort((a, b) => started(a) - started(b)),
    availableSoon: [...byLevel("IN_PROGRESS")].sort((a, b) => b.score - a.score),
    blocked: byLevel("BLOCKED"),
  };
}
