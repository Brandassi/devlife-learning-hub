export interface BridgeToast {
  id: number;
  message: string;
  linkTo: string;
  linkLabel: string;
}

export const BRIDGE_TOAST_MS = 4000;

type Listener = (toast: BridgeToast | null) => void;

const listeners = new Set<Listener>();
let current: BridgeToast | null = null;
let sequence = 0;

function emit(): void {
  for (const listener of listeners) listener(current);
}

// One toast at a time: a new one replaces the previous.
export function showBridgeToast(toast: Omit<BridgeToast, "id">): void {
  sequence += 1;
  current = { ...toast, id: sequence };
  emit();
}

export function dismissBridgeToast(id?: number): void {
  if (current && (id === undefined || current.id === id)) {
    current = null;
    emit();
  }
}

export function subscribeToBridgeToast(listener: Listener): () => void {
  listeners.add(listener);
  listener(current);

  return () => {
    listeners.delete(listener);
  };
}
