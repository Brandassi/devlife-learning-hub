import { useEffect } from "react";
import type { RefObject } from "react";

// After a failed submit the person must see what to fix, with or without a keyboard covering half the screen: the focus
// goes to the first field that is invalid (and the page scrolls it to the middle); when no field is at fault (no
// connection, a blocked account) it goes to the alert.
export function focusFirstProblem(form: HTMLElement | null): void {
  const target = form?.querySelector<HTMLElement>('[aria-invalid="true"]') ?? form?.querySelector<HTMLElement>('[role="alert"]') ?? null;

  if (target === null || target === undefined) {
    return;
  }

  if (!target.matches("input, select, textarea, button")) {
    target.setAttribute("tabindex", "-1");
  }

  target.focus({ preventScroll: true });
  target.scrollIntoView?.({ block: "center", behavior: "smooth" });
}

// Runs focusFirstProblem each time `attempt` goes up (a submit that ended in a problem), after the errors are on screen.
export function useFocusOnFailure(form: RefObject<HTMLElement | null>, attempt: number): void {
  useEffect(() => {
    if (attempt > 0) {
      focusFirstProblem(form.current);
    }
  }, [attempt, form]);
}

// A phone or tablet: the on-screen keyboard would open at once for an autofocused field and hide the form.
export function isTouchDevice(): boolean {
  return typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches;
}
