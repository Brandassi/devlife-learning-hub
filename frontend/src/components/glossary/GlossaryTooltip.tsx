import { Lightbulb } from "lucide-react";
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type FocusEvent, type KeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import { paths } from "../../routes";
import type { GlossaryTerm } from "../../types/glossary";

interface GlossaryTooltipProps {
  term: GlossaryTerm;
  children: ReactNode;
}

const MARGIN = 8;
const GAP = 8;
const MAX_WIDTH = 320;

interface Position {
  top: number;
  left: number;
  width: number;
  placement: "below" | "above";
}

export default function GlossaryTooltip({ term, children }: GlossaryTooltipProps) {
  const id = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<Position | null>(null);

  const close = useCallback((restoreFocus: boolean) => {
    setOpen(false);
    setPosition(null);
    if (restoreFocus) triggerRef.current?.focus();
  }, []);

  // Anchors the popover to the trigger and keeps it inside the viewport.
  const place = useCallback(() => {
    const trigger = triggerRef.current;
    const popover = popoverRef.current;

    if (!trigger || !popover) return;

    const viewportWidth = document.documentElement.clientWidth;
    const viewportHeight = window.innerHeight;
    const width = Math.min(MAX_WIDTH, viewportWidth - MARGIN * 2);
    const anchor = trigger.getBoundingClientRect();
    const height = popover.offsetHeight;
    const fitsBelow = anchor.bottom + GAP + height <= viewportHeight - MARGIN;
    const fitsAbove = anchor.top - GAP - height >= MARGIN;
    const placement = fitsBelow || !fitsAbove ? "below" : "above";
    const rawTop = placement === "below" ? anchor.bottom + GAP : anchor.top - GAP - height;
    const top = Math.max(MARGIN, Math.min(rawTop, viewportHeight - height - MARGIN));
    const left = Math.max(MARGIN, Math.min(anchor.left, viewportWidth - width - MARGIN));

    setPosition((current) =>
      current && current.top === top && current.left === left && current.width === width && current.placement === placement
        ? current
        : { top, left, width, placement },
    );
  }, []);

  useLayoutEffect(() => {
    if (open) place();
  }, [open, place]);

  useEffect(() => {
    if (!open) return undefined;

    const onPointerDown = (event: PointerEvent) => {
      const target = event.target;

      if (target instanceof Node && !triggerRef.current?.contains(target) && !popoverRef.current?.contains(target)) {
        close(false);
      }
    };
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        close(true);
      }
    };

    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);

    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open, close, place]);

  const onFocusOut = (event: FocusEvent) => {
    const next = event.relatedTarget;

    if (next instanceof Node && (triggerRef.current?.contains(next) || popoverRef.current?.contains(next))) return;
    // A null relatedTarget (a click on plain content) is handled by the pointerdown listener.
    if (next) close(false);
  };

  // The popover lives in a portal, so Tab is routed by hand between the trigger and its link.
  const onTriggerKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (open && event.key === "Tab" && !event.shiftKey) {
      const link = popoverRef.current?.querySelector<HTMLElement>("a");

      if (link) {
        event.preventDefault();
        link.focus();
      }
    }
  };

  const onPopoverKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Tab") {
      event.preventDefault();
      close(true);
    }
  };

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className="glossary-term-trigger"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-describedby={open ? id : undefined}
        onClick={() => (open ? close(false) : setOpen(true))}
        onKeyDown={onTriggerKeyDown}
        onFocus={(event) => {
          if (event.currentTarget.matches(":focus-visible")) setOpen(true);
        }}
        onBlur={onFocusOut}
      >
        {children}
      </button>
      {open
        ? createPortal(
            <div
              ref={popoverRef}
              id={id}
              role="dialog"
              aria-label={`Glossário: ${term.term}`}
              className={`glossary-tooltip-popover${position ? " glossary-tooltip-popover--ready" : ""}`}
              data-placement={position?.placement}
              style={{ top: position?.top ?? 0, left: position?.left ?? 0, width: position?.width ?? MAX_WIDTH }}
              onKeyDown={onPopoverKeyDown}
              onBlur={onFocusOut}
            >
              <div className="glossary-tooltip-popover__head">
                <strong>{term.term}</strong>
                <span className="glossary-tooltip-popover__chip">{term.category}</span>
                {term.isCustom ? <span className="glossary-tooltip-popover__chip glossary-tooltip-popover__chip--custom">Autoral</span> : null}
              </div>
              <p className="glossary-tooltip-popover__definition">{term.simpleDefinition}</p>
              <p className="glossary-tooltip-popover__analogy">
                <Lightbulb size={15} aria-hidden="true" />
                <span>{term.everydayAnalogy}</span>
              </p>
              <Link
                className="glossary-tooltip-popover__link"
                to={`${paths.glossary}?q=${encodeURIComponent(term.term)}`}
                onClick={() => close(false)}
              >
                Ver no Glossário →
              </Link>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
