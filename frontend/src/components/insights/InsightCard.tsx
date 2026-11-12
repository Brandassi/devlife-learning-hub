import type { LucideIcon } from "lucide-react";
import { Link } from "react-router-dom";
import Button from "../ui/Button";

export type InsightTone = "positive" | "attention" | "info" | "neutral";

export interface InsightMetric {
  label: string;
  value: string;
}

export interface InsightCardProps {
  // Short name of the insight, shown above the headline.
  label: string;
  icon: LucideIcon;
  tone?: InsightTone;
  // Headline. Without it the card shows `empty` instead.
  title?: string;
  // Where the headline leads, when it names something to open.
  titleTo?: string;
  detail?: string;
  metrics?: InsightMetric[];
  // Text for when there is nothing to show yet.
  empty?: string;
  action?: { label: string; to: string };
}

// A self-contained insight: what it is, the headline, the numbers behind it
// and one next step. It knows nothing about where the insight comes from, so
// any page can render one.
export default function InsightCard({
  label,
  icon: Icon,
  tone = "neutral",
  title,
  titleTo,
  detail,
  metrics = [],
  empty,
  action,
}: InsightCardProps) {
  return (
    <article className="insight-card" data-tone={tone}>
      <header className="insight-card__header">
        <span className="insight-card__icon" aria-hidden="true">
          <Icon size={16} strokeWidth={1.7} />
        </span>
        <h3 className="eyebrow insight-card__label">{label}</h3>
      </header>

      {title === undefined ? (
        <p className="study-section__empty insight-card__empty">{empty}</p>
      ) : (
        <>
          <p className="insight-card__title">
            {titleTo ? <Link to={titleTo}>{title}</Link> : title}
          </p>

          {detail && <p className="stat__hint insight-card__detail">{detail}</p>}

          {metrics.length > 0 && (
            <dl className="insight-card__metrics">
              {metrics.map((metric) => (
                <div key={metric.label}>
                  <dt>{metric.label}</dt>
                  <dd>{metric.value}</dd>
                </div>
              ))}
            </dl>
          )}

          {action && (
            <Button
              to={action.to}
              variant="neutral"
              size="sm"
              subtle
              className="insight-card__action"
            >
              {action.label}
            </Button>
          )}
        </>
      )}
    </article>
  );
}
