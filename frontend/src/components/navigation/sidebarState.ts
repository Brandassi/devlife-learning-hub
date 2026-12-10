import { useSyncExternalStore } from "react";

// Whether the desktop sidebar is folded into a narrow rail. A preference of this browser, kept under
// devlife.sidebar.* (see localOwnership: it stays put whoever is signed in).
//
//   localStorage["devlife.sidebar.collapsed.v1"]   "true"  ->  rail      absent / anything else  ->  expanded (default)
//
// Every change is announced with a window event, so the sidebar reacts right away and nothing else re-renders.

export const SIDEBAR_COLLAPSED_KEY = "devlife.sidebar.collapsed.v1";
export const SIDEBAR_CHANGED_EVENT = "devlife:sidebar-collapsed";

export function isSidebarCollapsed(): boolean {
  try {
    return window.localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === "true";
  } catch {
    // Storage blocked: the default, expanded.
    return false;
  }
}

function announce(): void {
  window.dispatchEvent(new Event(SIDEBAR_CHANGED_EVENT));
}

export function setSidebarCollapsed(collapsed: boolean): void {
  try {
    window.localStorage.setItem(SIDEBAR_COLLAPSED_KEY, collapsed ? "true" : "false");
  } catch {
    // Storage blocked: the change is still announced, it just is not remembered.
  }

  announce();
}

export function toggleSidebarCollapse(): boolean {
  const next = !isSidebarCollapsed();

  setSidebarCollapsed(next);

  return next;
}

export function subscribeToSidebarCollapse(listener: () => void): () => void {
  const onStorage = (event: StorageEvent) => {
    // Another tab changed it.
    if (event.key === SIDEBAR_COLLAPSED_KEY || event.key === null) listener();
  };

  window.addEventListener(SIDEBAR_CHANGED_EVENT, listener);
  window.addEventListener("storage", onStorage);

  return () => {
    window.removeEventListener(SIDEBAR_CHANGED_EVENT, listener);
    window.removeEventListener("storage", onStorage);
  };
}

export function useSidebarCollapsed(): boolean {
  return useSyncExternalStore(subscribeToSidebarCollapse, isSidebarCollapsed, () => false);
}

// What the toggle button tells assistive technology, for each state.
export function sidebarToggleA11y(collapsed: boolean): {
  "aria-expanded": boolean;
  "aria-label": string;
  "aria-keyshortcuts": string;
  title: string;
} {
  const label = collapsed ? "Expandir menu lateral (Ctrl+B)" : "Recolher menu lateral (Ctrl+B)";

  return {
    "aria-expanded": !collapsed,
    "aria-label": label,
    "aria-keyshortcuts": "Control+B Meta+B",
    title: label,
  };
}

export interface ShortcutEvent {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  target: unknown;
}

export function isEditableTarget(target: unknown): boolean {
  if (typeof target !== "object" || target === null) return false;

  const element = target as { tagName?: unknown; isContentEditable?: unknown };

  return (
    element.isContentEditable === true ||
    (typeof element.tagName === "string" && ["INPUT", "TEXTAREA", "SELECT"].includes(element.tagName.toUpperCase()))
  );
}

// Ctrl/Cmd + B toggles from anywhere; "[" only when nothing is being typed.
export function isSidebarShortcut(event: ShortcutEvent): boolean {
  if (event.key.toLowerCase() === "b" && (event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey) {
    return true;
  }

  return event.key === "[" && !event.ctrlKey && !event.metaKey && !event.altKey && !isEditableTarget(event.target);
}
