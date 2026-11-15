// Whether the Conflict Center drawer is open, and which conflict it is looking at. Kept outside React so the sidebar
// indicator, a toast action or any page can open it without a provider.

interface CenterState {
  open: boolean;
  // The conflict being inspected; null shows the list.
  selected: number | null;
}

let state: CenterState = { open: false, selected: null };
const listeners = new Set<() => void>();

function set(next: CenterState): void {
  state = next;
  listeners.forEach((listener) => listener());
}

export const conflictCenter = {
  get: (): CenterState => state,
  subscribe(listener: () => void): () => void {
    listeners.add(listener);

    return () => listeners.delete(listener);
  },
  open: (selected: number | null = null): void => set({ open: true, selected }),
  close: (): void => set({ open: false, selected: null }),
  select: (selected: number | null): void => set({ ...state, selected }),
};
