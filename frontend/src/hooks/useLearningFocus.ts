import { useEffect } from "react";
import { flushLearningEvents, recordLearningEvent } from "../persistence/learningEventDispatcher";

const TICK_SECONDS = 30;

// Time really spent on a lesson: every 30 s the page is visible AND has the focus, one SESSION_FOCUS_TICK of 30 s is
// recorded for the lesson. A tab left open in the background counts for nothing. Leaving the lesson (or the page)
// sends what is waiting, so the learner's last minutes are not left for the next 15 s tick.
export function useLearningFocus(conceptId: string): void {
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible" && document.hasFocus()) {
        recordLearningEvent({ eventType: "SESSION_FOCUS_TICK", conceptId, payload: { seconds: TICK_SECONDS } });
      }
    }, TICK_SECONDS * 1000);

    return () => {
      window.clearInterval(timer);
      void flushLearningEvents();
    };
  }, [conceptId]);
}
