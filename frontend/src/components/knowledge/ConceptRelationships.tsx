import { useId, useState } from "react";
import { Link } from "react-router-dom";
import { plural } from "../../i18n/ptBR";
import { paths } from "../../routes";
import type { ConceptLink } from "../../types/Concept";
import { sortByStudyPriority } from "../../utils/learningPath";
import { conceptStatusMeta } from "../../utils/status";
import Card from "../ui/Card";
import StatusDot from "../ui/StatusDot";
import {
  currentColor,
  edgeColor,
  getAreaHue,
  statusRing,
} from "./relationshipTheme";

interface ConceptRelationshipsProps {
  current: ConceptLink;
  // Prerequisites: what leads to the concept and what it opens.
  before: ConceptLink[];
  after: ConceptLink[];
  // See-also links, with no order.
  related: ConceptLink[];
}

type Side = "before" | "after";
// The groups of the list: the two sides of the prerequisite flow, and the
// see-also links.
type Group = Side | "related";

// Mini graph geometry (px). 7 rows come to 332px with padding: under the 400px cap.
const ROW = 36;
const ROW_GAP = 8;
const PAD = 16;
const CENTER_MIN = 96;
const MAX_NODES = 7;
const GROUP_LIMIT = 6;

interface MiniNode {
  key: string;
  concept?: ConceptLink;
  overflow?: number;
}

// Past MAX_NODES the last slot becomes a "+N more" node.
function toMiniNodes(concepts: ConceptLink[]): MiniNode[] {
  if (concepts.length <= MAX_NODES) {
    return concepts.map((concept) => ({ key: concept.id, concept }));
  }

  return [
    ...concepts
      .slice(0, MAX_NODES - 1)
      .map((concept) => ({ key: concept.id, concept })),
    { key: "overflow", overflow: concepts.length - (MAX_NODES - 1) },
  ];
}

function contentHeight(count: number): number {
  return count === 0 ? 0 : count * ROW + (count - 1) * ROW_GAP;
}

function nodeCenters(count: number, height: number): number[] {
  const top = (height - contentHeight(count)) / 2;

  return Array.from(
    { length: count },
    (_, index) => top + index * (ROW + ROW_GAP) + ROW / 2,
  );
}

interface EdgesProps {
  centers: number[];
  height: number;
  direction: Side;
}

// One gutter between a side column and the center node. The viewBox is
// stretched to the gutter, so curves meet the nodes exactly.
function Edges({ centers, height, direction }: EdgesProps) {
  const middle = height / 2;

  return (
    <svg
      className="mini-graph__edges"
      viewBox={`0 0 100 ${height}`}
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      {centers.map((y, index) => (
        <path
          key={index}
          d={
            direction === "before"
              ? `M0 ${y} C 50 ${y}, 50 ${middle}, 100 ${middle}`
              : `M0 ${middle} C 50 ${middle}, 50 ${y}, 100 ${y}`
          }
          fill="none"
          stroke={edgeColor}
          strokeOpacity="0.45"
          strokeWidth="1.5"
          vectorEffect="non-scaling-stroke"
        />
      ))}
    </svg>
  );
}

interface MiniColumnProps {
  nodes: MiniNode[];
  side: Side;
  onOverflow: (side: Side) => void;
}

function MiniColumn({ nodes, side, onOverflow }: MiniColumnProps) {
  return (
    <div className="mini-graph__side">
      {nodes.map((node) =>
        node.concept ? (
          <Link
            key={node.key}
            to={paths.concept(node.concept.id)}
            className={`mini-node mini-node--${side}`}
            title={`${node.concept.title} · ${node.concept.area.title}`}
            style={{ height: ROW }}
          >
            <span
              className="mini-node__dot"
              style={{
                background: getAreaHue(node.concept.area.id),
                boxShadow: `0 0 0 2px ${statusRing[node.concept.status]}`,
              }}
              aria-hidden="true"
            />
            <span className="mini-node__label">{node.concept.title}</span>
          </Link>
        ) : (
          <button
            key={node.key}
            type="button"
            className={`mini-node mini-node--more mini-node--${side}`}
            style={{ height: ROW }}
            onClick={() => onOverflow(side)}
          >
            +{node.overflow} {plural(node.overflow ?? 0, "outro", "outros")}
          </button>
        ),
      )}
    </div>
  );
}

interface RelationCardProps {
  concept: ConceptLink;
  currentAreaId: string;
  tone: "quiet" | "medium";
}

function RelationCard({ concept, currentAreaId, tone }: RelationCardProps) {
  const crossArea = concept.area.id !== currentAreaId;

  return (
    <Link
      to={paths.concept(concept.id)}
      className={`relation-card relation-card--${tone}${crossArea ? " relation-card--cross" : ""}`}
    >
      <span className="relation-card__title">
        <StatusDot status={concept.status} />
        {concept.title}
      </span>

      <p className="relation-card__meta">
        {crossArea ? `Outra área · ${concept.area.title}` : concept.area.title}
      </p>

      {tone === "medium" && (
        <p className="relation-card__meta relation-card__desc">
          {concept.description}
        </p>
      )}
    </Link>
  );
}

interface GroupProps {
  id: string;
  label: string;
  concepts: ConceptLink[];
  emptyText: string;
  tone: "quiet" | "medium";
  currentAreaId: string;
  expanded: boolean;
  onToggle: () => void;
}

function RelationGroup({
  id,
  label,
  concepts,
  emptyText,
  tone,
  currentAreaId,
  expanded,
  onToggle,
}: GroupProps) {
  const visible = expanded ? concepts : concepts.slice(0, GROUP_LIMIT);

  return (
    <section
      id={id}
      className={`relation-group relation-group--${tone}`}
      aria-label={label}
    >
      <h3 className="relation-group__label">
        {label} <span>{concepts.length}</span>
      </h3>

      {concepts.length === 0 ? (
        <span className="relation-group__empty">{emptyText}</span>
      ) : (
        <>
          <div className="relation-grid">
            {visible.map((concept) => (
              <RelationCard
                key={concept.id}
                concept={concept}
                currentAreaId={currentAreaId}
                tone={tone}
              />
            ))}
          </div>

          {concepts.length > GROUP_LIMIT && (
            <button
              type="button"
              className="relation-group__toggle"
              aria-expanded={expanded}
              onClick={onToggle}
            >
              {expanded ? "Mostrar menos" : `Mostrar todos (${concepts.length})`}
            </button>
          )}
        </>
      )}
    </section>
  );
}

export default function ConceptRelationships({
  current,
  before,
  after,
  related,
}: ConceptRelationshipsProps) {
  const baseId = useId();
  const [expanded, setExpanded] = useState<Record<Group, boolean>>({
    before: false,
    after: false,
    related: false,
  });

  const sortedBefore = sortByStudyPriority(before);
  const sortedAfter = sortByStudyPriority(after);
  const total = before.length + after.length + related.length;
  const hasPrerequisites = before.length + after.length > 0;
  const meta = conceptStatusMeta[current.status];

  const leftNodes = toMiniNodes(sortedBefore);
  const rightNodes = toMiniNodes(sortedAfter);
  const height =
    Math.max(
      contentHeight(leftNodes.length),
      contentHeight(rightNodes.length),
      CENTER_MIN,
    ) +
    PAD * 2;

  const groupId = (group: Group) => `${baseId}-${group}`;

  function revealGroup(side: Side) {
    setExpanded((state) => ({ ...state, [side]: true }));
    requestAnimationFrame(() =>
      document
        .getElementById(groupId(side))
        ?.scrollIntoView({ behavior: "smooth", block: "start" }),
    );
  }

  const toggle = (group: Group) => () =>
    setExpanded((state) => ({ ...state, [group]: !state[group] }));

  return (
    <Card style={{ padding: "24px", borderRadius: "24px" }}>
      <h2 className="card-title">
        Relações de conhecimento{" "}
        <span style={{ color: "var(--text-secondary)" }}>{total}</span>
      </h2>

      {total === 0 ? (
        <p style={{ marginTop: "16px", color: "var(--text-secondary)" }}>
          Nenhuma relação registrada ainda.
        </p>
      ) : (
        <>
          {hasPrerequisites && (
          <div
            className="mini-graph"
            style={{ height }}
            role="group"
            aria-label="Relações diretas deste conceito"
          >
            <MiniColumn
              nodes={leftNodes}
              side="before"
              onOverflow={revealGroup}
            />

            <Edges
              centers={nodeCenters(leftNodes.length, height)}
              height={height}
              direction="before"
            />

            <div
              className="mini-graph__center"
              aria-current="true"
              style={{ borderColor: currentColor }}
            >
              <span
                className="mini-node__dot"
                style={{
                  background: getAreaHue(current.area.id),
                  boxShadow: `0 0 0 2px ${currentColor}`,
                }}
                aria-hidden="true"
              />
              <span className="mini-graph__center-title">{current.title}</span>
            </div>

            <Edges
              centers={nodeCenters(rightNodes.length, height)}
              height={height}
              direction="after"
            />

            <MiniColumn
              nodes={rightNodes}
              side="after"
              onOverflow={revealGroup}
            />
          </div>
          )}

          <div className="relation-groups">
            <RelationGroup
              id={groupId("before")}
              label="Pré-requisitos"
              concepts={sortedBefore}
              emptyText="Sem pré-requisitos: este conceito é um ponto de partida."
              tone="quiet"
              currentAreaId={current.area.id}
              expanded={expanded.before}
              onToggle={toggle("before")}
            />

            <section
              className="relation-current"
              aria-label="Conceito atual"
              aria-current="true"
            >
              <span className="eyebrow">Conceito atual</span>
              <h3 className="relation-current__title">{current.title}</h3>
              <p className="relation-current__meta">
                <span style={{ color: meta.color }}>
                  <StatusDot status={current.status} /> {meta.label}
                </span>
                <span aria-hidden="true">·</span>
                {current.area.title}
              </p>
            </section>

            <RelationGroup
              id={groupId("after")}
              label="Libera"
              concepts={sortedAfter}
              emptyText="Nada liberado ainda: este conceito encerra o caminho."
              tone="medium"
              currentAreaId={current.area.id}
              expanded={expanded.after}
              onToggle={toggle("after")}
            />

            {related.length > 0 && (
              <RelationGroup
                id={groupId("related")}
                label="Relacionados"
                concepts={related}
                emptyText=""
                tone="quiet"
                currentAreaId={current.area.id}
                expanded={expanded.related}
                onToggle={toggle("related")}
              />
            )}
          </div>
        </>
      )}
    </Card>
  );
}
