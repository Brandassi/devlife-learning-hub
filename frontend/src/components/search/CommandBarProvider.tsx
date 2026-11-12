import { useCallback, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import CommandBar from "./CommandBar";
import { CommandBarContext } from "./commandBarContext";

export default function CommandBarProvider({
  children,
}: {
  children: ReactNode;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const open = useCallback(() => setIsOpen(true), []);
  const close = useCallback(() => setIsOpen(false), []);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setIsOpen((current) => !current);
      } else if (event.key === "Escape") {
        setIsOpen(false);
      }
    }

    document.addEventListener("keydown", handleKeyDown);

    return () => document.removeEventListener("keydown", handleKeyDown);
  }, []);

  const value = useMemo(() => ({ isOpen, open, close }), [isOpen, open, close]);

  return (
    <CommandBarContext.Provider value={value}>
      {children}
      {isOpen && <CommandBar onClose={close} />}
    </CommandBarContext.Provider>
  );
}
