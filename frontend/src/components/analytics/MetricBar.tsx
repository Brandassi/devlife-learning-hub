import ProgressBar from "../ui/ProgressBar";

interface MetricBarProps {
  label: string;
  // 0-100; null renders an empty bar with the detail only.
  value: number | null;
  detail?: string;
}

// A labelled bar: the shared building block of the analytics sections.
export default function MetricBar({ label, value, detail }: MetricBarProps) {
  return (
    <div className="metric-bar">
      <div className="metric-bar__head">
        <span className="metric-bar__label">{label}</span>
        <span className="stat__hint metric-bar__detail">
          {detail ?? (value === null ? "—" : `${value}%`)}
        </span>
      </div>

      <ProgressBar value={value ?? 0} label={label} />
    </div>
  );
}
