import { useEffect } from "react";
import { useLocation } from "react-router-dom";

const HASH_SETTLE_WINDOW_MS = 1_200;

export function resetScrollPositionOnRouteChange(
  hash: string,
  win: { scrollTo: ((options: ScrollToOptions) => void) & ((x: number, y: number) => void) } = window,
  doc: Partial<Document> = document,
): void {
  if (hash) {
    return;
  }

  try {
    win.scrollTo({ top: 0, left: 0, behavior: "auto" });
  } catch {
    win.scrollTo(0, 0);
  }

  if (doc.documentElement) {
    doc.documentElement.scrollTop = 0;
  }
  if (doc.body) {
    doc.body.scrollTop = 0;
  }
  const main = doc.getElementById?.("main-content");
  if (main) {
    main.scrollTop = 0;
  }
}

export function scrollToHashTarget(
  rawHash: string,
  doc: Document = document,
  win: Window = window,
): (() => void) | undefined {
  const normalized = rawHash.replace(/^#/, "");
  if (!normalized) {
    return undefined;
  }

  let targetId = normalized;
  try {
    targetId = decodeURIComponent(normalized);
  } catch {
    targetId = normalized;
  }

  let cancelled = false;
  let frameId: number | null = null;
  let settleTimer: number | undefined;
  let observer: MutationObserver | null = null;

  const align = (): boolean => {
    if (cancelled) return false;
    const target = doc.getElementById(targetId);
    if (!target) return false;
    target.scrollIntoView({ block: "start" });
    return true;
  };

  const stop = () => {
    if (cancelled) return;
    cancelled = true;
    if (frameId !== null && typeof win.cancelAnimationFrame === "function") {
      win.cancelAnimationFrame(frameId);
      frameId = null;
    }
    if (settleTimer !== undefined) {
      win.clearTimeout(settleTimer);
      settleTimer = undefined;
    }
    observer?.disconnect();
    observer = null;
    win.removeEventListener?.("wheel", stop);
    win.removeEventListener?.("touchmove", stop);
    win.removeEventListener?.("pointerdown", stop);
    win.removeEventListener?.("keydown", stop);
  };

  const scheduleAlign = () => {
    if (cancelled) return;
    if (typeof win.requestAnimationFrame === "function") {
      if (frameId !== null && typeof win.cancelAnimationFrame === "function") {
        win.cancelAnimationFrame(frameId);
      }
      frameId = win.requestAnimationFrame(() => {
        frameId = null;
        align();
      });
    } else {
      align();
    }
  };

  align();
  scheduleAlign();

  // Lazy sections (e.g. LessonChallengeCard + PracticeSection on Concept) can mount
  // asynchronously after the page data resolves; re-align until layout settles or user interacts.
  if (typeof MutationObserver !== "undefined" && doc.body) {
    observer = new MutationObserver(() => {
      scheduleAlign();
    });
    observer.observe(doc.body, { childList: true, subtree: true });
    win.addEventListener?.("wheel", stop, { passive: true });
    win.addEventListener?.("touchmove", stop, { passive: true });
    win.addEventListener?.("pointerdown", stop, { passive: true });
    win.addEventListener?.("keydown", stop);
    settleTimer = win.setTimeout(stop, HASH_SETTLE_WINDOW_MS);
  }

  return stop;
}

// A link to "/concept/:id#notas" or "/concept/:id#pratica" lands on the right block:
// the router changes the address without scrolling, and lazy sections may finish
// mounting a moment after the concept detail resolves.
export function useScrollToHash(ready: boolean): void {
  const { hash, key } = useLocation();

  useEffect(() => {
    if (!ready || hash === "") {
      return undefined;
    }

    return scrollToHashTarget(hash);
  }, [ready, hash, key]);
}
