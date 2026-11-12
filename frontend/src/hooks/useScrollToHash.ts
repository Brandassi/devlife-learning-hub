import { useEffect } from "react";
import { useLocation } from "react-router-dom";

// A link to "/concept/:id#notas" lands on the right block: the router changes
// the address but does not scroll, and the page renders its data after the
// navigation, so the block is looked up once the page is ready.
export function useScrollToHash(ready: boolean): void {
  const { hash, key } = useLocation();

  useEffect(() => {
    if (!ready || hash === "") {
      return;
    }

    document.getElementById(decodeURIComponent(hash.slice(1)))?.scrollIntoView();
  }, [ready, hash, key]);
}
