import type { ReactNode } from "react";

interface ProgressRingProps {
  // 0-100.
  value: number;
  label: string;
  size?: number;
  strokeWidth?: number;
  children?: ReactNode;
}

// A compact circular progress. The ring turns green once it is complete.
export default function ProgressRing({
  value,
  label,
  size = 40,
  strokeWidth = 4,
  children,
}: ProgressRingProps) {
  const clamped = Math.min(100, Math.max(0, value));
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;

  return (
    <span
      className={`progress-ring${clamped >= 100 ? " progress-ring--complete" : ""}`}
      style={{ width: size, height: size }}
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={clamped}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle
          className="progress-ring__track"
          cx={size / 2}
          cy={size / 2}
          r={radius}
          strokeWidth={strokeWidth}
        />
        <circle
          className="progress-ring__fill"
          cx={size / 2}
          cy={size / 2}
          r={radius}
          strokeWidth={strokeWidth}
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - clamped / 100)}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </svg>
      {children && <span className="progress-ring__content">{children}</span>}
    </span>
  );
}
