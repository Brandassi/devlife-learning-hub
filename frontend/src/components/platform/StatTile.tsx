import type { ReactNode } from "react";

export type Tone = "ok" | "warn" | "bad" | "idle";

// One figure with its label, in the same tile the Sync Center uses.
export default function StatTile({
  label,
  value,
  hint,
  tone,
}: {
  label: string;
  value: ReactNode;
  hint?: string;
  tone?: Tone;
}) {
  return (
    <div className="sync-tile" data-tone={tone}>
      <dt>{label}</dt>
      <dd>
        {tone && <span className="sync-tile__dot" aria-hidden="true" />}
        {value}
      </dd>
      {hint && <span className="stat__hint">{hint}</span>}
    </div>
  );
}
