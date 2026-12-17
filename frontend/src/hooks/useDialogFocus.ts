import { useLayoutEffect, useRef, type RefObject } from "react";

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "area[href]",
  "button:not([disabled])",
  "input:not([disabled]):not([type='hidden'])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  "summary",
  "[contenteditable='true']",
  "[tabindex]:not([tabindex='-1'])",
].join(",");

export function getDialogFocusableElements(dialog: HTMLElement): HTMLElement[] {
  return Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (element) =>
      !element.matches(":disabled") &&
      !element.closest("[hidden], [inert], [aria-hidden='true']") &&
      element.getClientRects().length > 0,
  );
}

function isTopmostModal(dialog: HTMLElement): boolean {
  const modals = Array.from(dialog.ownerDocument.querySelectorAll<HTMLElement>('[aria-modal="true"]'));
  return modals.length === 0 || modals[modals.length - 1] === dialog;
}

export function activateDialogFocusTrap(
  dialog: HTMLElement,
  onClose: () => void,
  preferredFocus: HTMLElement | null = null,
): () => void {
  const ownerDocument = dialog.ownerDocument;
  const opener = ownerDocument.activeElement as HTMLElement | null;
  const focusInside = () => {
    const focusable = getDialogFocusableElements(dialog);
    const target = preferredFocus && focusable.includes(preferredFocus) ? preferredFocus : focusable[0];
    (target ?? dialog).focus();
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (!isTopmostModal(dialog)) return;

    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      onClose();
      return;
    }

    if (event.key !== "Tab") return;

    const focusable = getDialogFocusableElements(dialog);
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    const active = ownerDocument.activeElement;

    if (!first || !last) {
      event.preventDefault();
      dialog.focus();
    } else if (!dialog.contains(active)) {
      event.preventDefault();
      (event.shiftKey ? last : first).focus();
    } else if (event.shiftKey && active === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
  };

  const onFocusIn = (event: FocusEvent) => {
    if (isTopmostModal(dialog) && !dialog.contains(event.target as Node)) {
      focusInside();
    }
  };

  ownerDocument.addEventListener("keydown", onKeyDown, true);
  ownerDocument.addEventListener("focusin", onFocusIn, true);
  focusInside();

  return () => {
    ownerDocument.removeEventListener("keydown", onKeyDown, true);
    ownerDocument.removeEventListener("focusin", onFocusIn, true);
    if (opener?.isConnected) opener.focus();
  };
}

export function useDialogFocus<T extends HTMLElement>(
  dialogRef: RefObject<T | null>,
  onClose: () => void,
  active = true,
  preferredFocusRef?: RefObject<HTMLElement | null>,
): void {
  const onCloseRef = useRef(onClose);

  useLayoutEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useLayoutEffect(() => {
    if (!active || !dialogRef.current) return undefined;

    return activateDialogFocusTrap(
      dialogRef.current,
      () => onCloseRef.current(),
      preferredFocusRef?.current ?? null,
    );
  }, [active, dialogRef, preferredFocusRef]);
}
