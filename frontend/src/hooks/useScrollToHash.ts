import { useEffect } from "react";
import { useLocation } from "react-router-dom";

// The id an address asks for: the hash (#notas) or, failing that, a `section` parameter (?section=notas). A malformed
// escape (#%E0%A4%A) is no id, never an error.
export function anchorFromLocation(location: { hash: string; search: string }): string | null {
  const raw = location.hash !== "" ? location.hash.slice(1) : new URLSearchParams(location.search).get("section") ?? "";

  try {
    const id = decodeURIComponent(raw);

    return id === "" ? null : id;
  } catch {
    return null;
  }
}

// Takes the person to the block: a smooth scroll (instant when they prefer less motion) and the keyboard / screen-reader
// focus on it, so reading continues from there.
export function revealAnchor(id: string, root: Document = document): boolean {
  const target = root.getElementById(id);

  if (target === null) {
    return false;
  }

  if (!target.matches("a[href], button, input, select, textarea, [tabindex]")) {
    target.setAttribute("tabindex", "-1");
  }

  const reduce = typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  target.scrollIntoView?.({ behavior: reduce ? "auto" : "smooth", block: "start" });
  target.focus({ preventScroll: true });

  return true;
}

const RETRY_MS = 120;
const MAX_TRIES = 25;

// A link to "/concept/:id?tab=revisao#notas" (the one the login brings the person back to, among others) lands on the
// right block: the router changes the address but does not scroll, and the page renders its data after the navigation,
// so the block is looked up once the page is ready, and again for a moment while parts of it are still being drawn.
export function useScrollToHash(ready: boolean): void {
  const { hash, search, key } = useLocation();

  useEffect(() => {
    const id = anchorFromLocation({ hash, search });

    if (!ready || id === null) {
      return;
    }

    let tries = 0;
    let timer = 0;

    const look = () => {
      if (!revealAnchor(id) && (tries += 1) < MAX_TRIES) {
        timer = window.setTimeout(look, RETRY_MS);
      }
    };

    look();

    return () => window.clearTimeout(timer);
  }, [ready, hash, search, key]);
}
