import type { ExplainedCoachAction } from "../../types/Coach";
import { describeFact, presentAction } from "./coachText";

// "Por que esta recomendação?": the facts behind the action and the rule of
// the priority engine that picked it.
export default function CoachWhy({ action }: { action: ExplainedCoachAction }) {
  const { rule } = presentAction(action);

  return (
    <section className="coach-why" aria-label="Por que esta recomendação?">
      <h4 className="coach-why__title">Por que esta recomendação?</h4>

      <ul className="coach-why__list">
        {action.why.map((fact) => (
          <li key={fact.code}>{describeFact(fact)}</li>
        ))}
      </ul>

      <p className="coach-why__rule">
        Regra {action.rank} de 4 · {rule}
      </p>
    </section>
  );
}
