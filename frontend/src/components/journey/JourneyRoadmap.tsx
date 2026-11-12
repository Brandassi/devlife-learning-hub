import { useEffect, useId, useState } from "react";
import { Link } from "react-router-dom";
import { paths } from "../../routes";
import type { Journey, JourneyArea } from "../../types/Journey";
import Button from "../ui/Button";
import ProgressBar from "../ui/ProgressBar";
import StateMark from "./StateMark";
import { stateLabels, stateOrder } from "./journeyText";

// Which areas are open is remembered for the session: leaving the page and
// coming back (or reloading) keeps them as the learner left them.
const STORAGE_KEY = "devlife.journey.roadmap.v1";

interface StoredRoadmap {
  open: string[];
  focusAreaId: string | null;
}

function readStored(): StoredRoadmap | null {
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    const stored: Partial<StoredRoadmap> | null =
      raw === null ? null : JSON.parse(raw);

    return Array.isArray(stored?.open) &&
      stored.open.every((id) => typeof id === "string") &&
      (typeof stored.focusAreaId === "string" || stored.focusAreaId === null)
      ? { open: stored.open, focusAreaId: stored.focusAreaId }
      : null;
  } catch {
    // Unavailable storage or corrupted JSON: the roadmap starts on the focus.
    return null;
  }
}

function writeStored(stored: StoredRoadmap): void {
  try {
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(stored));
  } catch {
    // Privacy mode: the roadmap still works for this visit.
  }
}

// First visit: only the area of the focus is open. Later visits: the areas the
// learner left open, plus the focus area when the focus has moved there since.
function initialOpen(
  areas: readonly JourneyArea[],
  focusAreaId: string | null,
): Set<string> {
  const stored = readStored();

  if (!stored) {
    const first = focusAreaId ?? areas[0]?.id;

    return new Set(first ? [first] : []);
  }

  const known = new Set(areas.map((area) => area.id));
  const open = new Set(stored.open.filter((id) => known.has(id)));

  if (focusAreaId !== null && stored.focusAreaId !== focusAreaId) {
    open.add(focusAreaId);
  }

  return open;
}

function describeArea({ counts, concepts }: JourneyArea): string {
  const parts = [`${counts.completed} de ${concepts.length} concluídos`];

  if (counts.mastered > 0) {
    parts.push(`${counts.mastered} dominados`);
  }

  if (counts.inProgress > 0) {
    parts.push(`${counts.inProgress} em andamento`);
  }

  return parts.join(" · ");
}

function AreaGroup({
  area,
  focusId,
  open,
  onToggle,
}: {
  area: JourneyArea;
  focusId: string | null;
  open: boolean;
  onToggle: () => void;
}) {
  const bodyId = useId();

  return (
    <li className="coach-card journey-area" data-open={open || undefined}>
      <button
        type="button"
        className="journey-area__toggle"
        aria-expanded={open}
        aria-controls={bodyId}
        onClick={onToggle}
      >
        <span className="journey-area__chevron" aria-hidden="true" />

        <span className="journey-area__text">
          <span className="journey-area__title">{area.title}</span>
          <span className="journey-area__hint">{describeArea(area)}</span>
        </span>

        <span className="journey-area__progress">
          <strong>{Math.round(area.percent)}%</strong>
          <span className="journey-area__bar" aria-hidden="true">
            <ProgressBar value={area.percent} label={`Progresso em ${area.title}`} />
          </span>
        </span>
      </button>

      <div id={bodyId} hidden={!open}>
        {open && (
          <ul className="journey-area__grid">
            {area.concepts.map((concept) => (
              <li key={concept.id}>
                <Link
                  to={paths.concept(concept.id)}
                  className="journey-concept"
                  data-state={concept.state}
                  aria-current={concept.id === focusId ? "step" : undefined}
                >
                  <StateMark state={concept.state} />
                  <span className="journey-concept__title">{concept.title}</span>
                  {concept.id === focusId && (
                    <span className="journey-concept__tag journey-concept__tag--focus">
                      Foco
                    </span>
                  )}
                  {concept.reviewDue && (
                    <span className="journey-concept__tag">Revisar</span>
                  )}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </li>
  );
}

// The learning roadmap: the concepts of each area, with their state. Areas
// are collapsible; the one that holds the current focus starts open.
export default function JourneyRoadmap({
  journey,
  focusId,
}: {
  journey: Journey;
  focusId: string | null;
}) {
  const focusAreaId = journey.areas.find((area) => area.hasFocus)?.id ?? null;
  const [open, setOpen] = useState<ReadonlySet<string>>(() =>
    initialOpen(journey.areas, focusAreaId),
  );

  useEffect(() => {
    writeStored({ open: [...open], focusAreaId });
  }, [open, focusAreaId]);

  const toggle = (id: string) =>
    setOpen((current) => {
      const next = new Set(current);

      if (!next.delete(id)) {
        next.add(id);
      }

      return next;
    });

  return (
    <div className="coach-section">
      <div className="journey-roadmap__bar">
        <ul className="journey-legend" aria-label="Estados dos conceitos">
          {stateOrder.map((state) => (
            <li key={state}>
              <StateMark state={state} decorative />
              {stateLabels[state]}
            </li>
          ))}
        </ul>

        <div className="journey-roadmap__actions">
          <Button
            size="sm"
            variant="neutral"
            onClick={() => setOpen(new Set(journey.areas.map((area) => area.id)))}
          >
            Expandir tudo
          </Button>
          <Button size="sm" variant="neutral" onClick={() => setOpen(new Set())}>
            Recolher tudo
          </Button>
        </div>
      </div>

      <ul className="journey-roadmap">
        {journey.areas.map((area) => (
          <AreaGroup
            key={area.id}
            area={area}
            focusId={focusId}
            open={open.has(area.id)}
            onToggle={() => toggle(area.id)}
          />
        ))}
      </ul>
    </div>
  );
}
