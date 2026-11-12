import { Link } from "react-router-dom";
import { paths } from "../../../routes";
import type {
  ImpactInsight,
  NextConcept,
  ReviewRisk,
  WhyInsight,
} from "../../../types/CoachInsights";
import StateMark from "../../journey/StateMark";
import {
  describeImpact,
  describeNext,
  describeRisk,
  describeWhy,
} from "./advisorText";
import type { AdviceRow } from "./advisorText";

function Rows({ rows }: { rows: AdviceRow[] }) {
  return (
    <ul className="advisor-rows">
      {rows.map((row) => (
        <li key={row.label} className="advisor-row">
          <span className="advisor-row__label">{row.label}</span>
          <span className="advisor-row__value">{row.value}</span>
          {row.hint && <span className="advisor-row__hint">{row.hint}</span>}
        </li>
      ))}
    </ul>
  );
}

function Card({
  eyebrow,
  tone = "info",
  aside,
  children,
}: {
  eyebrow: string;
  tone?: "info" | "neutral" | "attention" | "positive";
  aside?: string;
  children: React.ReactNode;
}) {
  return (
    <article className="coach-card advisor-card" data-tone={tone}>
      <header className="coach-card__head">
        <span className="eyebrow">{eyebrow}</span>
        {aside && <span className="advisor-card__aside">{aside}</span>}
      </header>
      {children}
    </article>
  );
}

export function WhyCard({ why }: { why: WhyInsight }) {
  return (
    <Card eyebrow="Por que agora">
      <Rows rows={describeWhy(why)} />
    </Card>
  );
}

export function ImpactCard({ impact }: { impact: ImpactInsight }) {
  const { rows, ignored } = describeImpact(impact);

  return (
    <Card eyebrow="Impacto estimado" tone="info">
      <Rows rows={rows} />

      <section className="advisor-card__ignored" aria-label="Se for adiada">
        <h4 className="coach-why__title">Se for adiada</h4>
        <p className="advisor-card__text">{ignored}</p>
      </section>
    </Card>
  );
}

export function NextCard({ next }: { next: NextConcept[] }) {
  return (
    <Card eyebrow="O que vem depois" tone="neutral">
      {next.length === 0 ? (
        <p className="study-section__empty coach-action__empty">
          Nenhum conceito adicional na trilha.
        </p>
      ) : (
        <ul className="advisor-rows">
          {next.map((item) => (
            <li key={item.conceptId} className="advisor-next">
              <StateMark state="not-started" decorative />
              <span className="advisor-next__text">
                <Link to={paths.concept(item.conceptId)} className="advisor-next__title">
                  {item.title}
                </Link>
                <span className="advisor-row__hint">{describeNext(item)}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

export function RiskCard({ risk }: { risk: ReviewRisk }) {
  const { summary, rows } = describeRisk(risk);
  const tone = risk.clear ? "positive" : risk.overdue > 0 ? "attention" : "neutral";

  return (
    <Card eyebrow="Riscos de revisão" tone={tone} aside={summary}>
      <Rows rows={rows} />
    </Card>
  );
}
