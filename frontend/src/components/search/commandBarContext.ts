import { createContext, useContext } from "react";

export interface CommandBarState {
  isOpen: boolean;
  open: () => void;
  close: () => void;
}

export const CommandBarContext = createContext<CommandBarState>({
  isOpen: false,
  open: () => undefined,
  close: () => undefined,
});

export function useCommandBar(): CommandBarState {
  return useContext(CommandBarContext);
}
