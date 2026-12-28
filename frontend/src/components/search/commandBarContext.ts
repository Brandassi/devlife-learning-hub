import { createContext, useContext } from "react";

export interface CommandBarState {
  isOpen: boolean;
  open: () => void;
  close: () => void;
  selectionVersion: number;
  notifySelection: () => void;
}

export const CommandBarContext = createContext<CommandBarState>({
  isOpen: false,
  open: () => undefined,
  close: () => undefined,
  selectionVersion: 0,
  notifySelection: () => undefined,
});

export function useCommandBar(): CommandBarState {
  return useContext(CommandBarContext);
}
