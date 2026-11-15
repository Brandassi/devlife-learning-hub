import { sideOf } from "../../platform/sync/noteDiff";
import type { DiffSegment } from "../../platform/sync/noteDiff";

interface DiffPaneProps {
  title: string;
  subtitle: string;
  side: "mine" | "theirs";
  segments: readonly DiffSegment[];
  // The note was deleted on this side.
  deleted: boolean;
}

// One version of the note. What only this side has is marked; what both share is plain. The mark is a soft
// background plus an underline/strike so it does not rely on colour alone.
export default function DiffPane({ title, subtitle, side, segments, deleted }: DiffPaneProps) {
  const visible = sideOf(segments, side);

  return (
    <section className={`diff-pane diff-pane--${side}`} aria-label={title}>
      <header className="diff-pane__header">
        <h4 className="diff-pane__title">{title}</h4>

        <p className="diff-pane__subtitle">{subtitle}</p>
      </header>

      <div className="diff-pane__body" tabIndex={0}>
        {deleted ? (
          <p className="diff-pane__deleted">Esta anotação foi apagada neste lado.</p>
        ) : (
          <p className="diff-pane__text">
            {visible.map((segment, index) =>
              segment.kind === "same" ? (
                <span key={index}>{segment.text}</span>
              ) : (
                <mark key={index} className={`diff-mark diff-mark--${side}`}>
                  {segment.text}
                </mark>
              ),
            )}
          </p>
        )}
      </div>
    </section>
  );
}
