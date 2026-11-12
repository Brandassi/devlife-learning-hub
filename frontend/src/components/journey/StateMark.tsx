import type { JourneyState } from "../../types/Journey";
import { stateLabels } from "./journeyText";

// A concept's state as a node, following the icon specification's state-node
// family: dashed ring (not started), half arc (in progress), full ring
// (completed) and full ring with a core (mastered). Shape and colour say the
// same thing, so the state never depends on colour alone.
export default function StateMark({
  state,
  size = 14,
  decorative = false,
}: {
  state: JourneyState;
  size?: number;
  // The state is already written next to it: hidden from assistive technology.
  decorative?: boolean;
}) {
  return (
    <svg
      className={`state-mark state-mark--${state}`}
      width={size}
      height={size}
      viewBox="-12 -12 24 24"
      {...(decorative
        ? { "aria-hidden": true }
        : { role: "img", "aria-label": stateLabels[state] })}
    >
      {state === "not-started" && (
        <circle
          className="state-mark__ring"
          r="6"
          strokeDasharray="2.2 2.51"
        />
      )}

      {state === "in-progress" && (
        <>
          <circle className="state-mark__track" r="6" />
          <path className="state-mark__arc" d="M0 -6 A6 6 0 0 1 0 6" />
        </>
      )}

      {(state === "completed" || state === "mastered") && (
        <circle className="state-mark__ring" r="6" />
      )}

      {state === "mastered" && <circle className="state-mark__core" r="2.75" />}
    </svg>
  );
}
