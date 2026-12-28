import { useCallback, useMemo, useState } from "react";
import type { ReactNode } from "react";
import CommandPalette from "../navigation/CommandPalette";
import { CommandBarContext } from "./commandBarContext";

// Holds whether the command palette is open; the palette itself listens for Ctrl/Cmd + K.
export default function CommandBarProvider({
  children,
}: {
  children: ReactNode;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [selectionVersion, setSelectionVersion] = useState(0);
  const open = useCallback(() => setIsOpen(true), []);
  const close = useCallback(() => setIsOpen(false), []);
  const notifySelection = useCallback(() => setSelectionVersion((version) => version + 1), []);
  const value = useMemo(
    () => ({ isOpen, open, close, selectionVersion, notifySelection }),
    [isOpen, open, close, selectionVersion, notifySelection],
  );

  return (
    <CommandBarContext.Provider value={value}>
      {children}
      <CommandPalette />
    </CommandBarContext.Provider>
  );
}
