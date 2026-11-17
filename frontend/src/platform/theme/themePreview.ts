import { useSyncExternalStore } from "react";

// The look of the app: the corporate theme ("bahia-corporate": royal blue, white, action red) is the default; the
// original dark theme stays one switch away.
//
//   localStorage["devlife.theme.preview"]   absent or "bahia-corporate"   ->   <html data-theme-preview="bahia-corporate">
//                                           "dark"                        ->   no attribute: the original dark theme
//
// index.html sets the attribute before the first paint, so there is no flash; this module keeps it in step afterwards.
// The key belongs to the browser, not the learner (see localOwnership, SHARED_PREFIXES). Nothing here touches
// learning data, the synchronization or the account.
//
//   window.toggleThemePreview(true)    corporate theme, no reload
//   window.toggleThemePreview(false)   the original dark theme, no reload

const PREVIEW_KEY = "devlife.theme.preview";
const PREVIEW_NAME = "bahia-corporate";
const DARK = "dark";
const ATTRIBUTE = "data-theme-preview";
const CHANGED = "devlife:theme-preview";

function isThemePreviewOn(): boolean {
  try {
    return window.localStorage.getItem(PREVIEW_KEY) !== DARK;
  } catch {
    // Storage blocked: the default theme.
    return true;
  }
}

// Brings the page in line with the key.
function applyThemePreview(): void {
  const root = document.documentElement;

  if (isThemePreviewOn()) {
    root.setAttribute(ATTRIBUTE, PREVIEW_NAME);
  } else {
    root.removeAttribute(ATTRIBUTE);
  }

  window.dispatchEvent(new Event(CHANGED));
}

export function toggleThemePreview(enable: boolean = !isThemePreviewOn()): void {
  try {
    window.localStorage.setItem(PREVIEW_KEY, enable ? PREVIEW_NAME : DARK);
  } catch {
    // Storage blocked: nothing to remember, the attribute below still follows the request for this page.
  }

  applyThemePreview();
}

declare global {
  interface Window {
    toggleThemePreview?: (enable: boolean) => void;
  }
}

// Called once, before the first render.
export async function installThemePreview(): Promise<void> {
  window.toggleThemePreview = toggleThemePreview;

  // Another tab changed it.
  window.addEventListener("storage", (event) => {
    if (event.key === PREVIEW_KEY || event.key === null) {
      applyThemePreview();
    }
  });

  applyThemePreview();
}

function subscribe(listener: () => void): () => void {
  window.addEventListener(CHANGED, listener);

  return () => window.removeEventListener(CHANGED, listener);
}

// Components that only exist in the corporate theme (the mascot) ask this.
export function useThemePreview(): boolean {
  return useSyncExternalStore(subscribe, isThemePreviewOn, () => true);
}
