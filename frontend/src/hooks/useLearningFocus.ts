import { useCallback, useEffect, useRef } from "react";
import { flushLearningEvents, recordLearningEvent } from "../persistence/learningEventDispatcher";

const TICK_SECONDS = 30;

export interface LearningFocusControls {
  onPlay(): void;
  onPause(): void;
}

// Focus time accrues only while the lesson is playing and the page is active.
export function useLearningFocus(conceptId: string): LearningFocusControls {
  const playing = useRef(false);
  const syncRef = useRef<() => void>(() => undefined);

  useEffect(() => {
    let activeSince: number | null = null;
    let accumulatedMs = 0;

    const recordSeconds = (seconds: number) => {
      if (seconds > 0) {
        recordLearningEvent({
          eventType: "SESSION_FOCUS_TICK",
          conceptId,
          payload: { seconds },
        });
      }
    };

    const syncActivity = () => {
      const now = Date.now();

      if (activeSince !== null) {
        accumulatedMs += now - activeSince;
      }

      const active =
        playing.current &&
        document.visibilityState === "visible" &&
        document.hasFocus();

      while (accumulatedMs >= TICK_SECONDS * 1000) {
        recordSeconds(TICK_SECONDS);
        accumulatedMs -= TICK_SECONDS * 1000;
      }

      if (!active && activeSince !== null) {
        recordSeconds(Math.floor(accumulatedMs / 1000));
        accumulatedMs = 0;
      }

      activeSince = active ? now : null;
    };

    syncRef.current = syncActivity;
    const timer = window.setInterval(syncActivity, TICK_SECONDS * 1000);
    const onActivityChange = () => {
      syncActivity();

      if (document.visibilityState === "hidden" || !document.hasFocus()) {
        void flushLearningEvents();
      }
    };

    document.addEventListener("visibilitychange", onActivityChange);
    window.addEventListener("blur", onActivityChange);
    window.addEventListener("focus", onActivityChange);

    return () => {
      playing.current = false;
      syncActivity();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onActivityChange);
      window.removeEventListener("blur", onActivityChange);
      window.removeEventListener("focus", onActivityChange);
      syncRef.current = () => undefined;
      void flushLearningEvents();
    };
  }, [conceptId]);

  const onPlay = useCallback(() => {
    playing.current = true;
    syncRef.current();
  }, []);
  const onPause = useCallback(() => {
    playing.current = false;
    syncRef.current();
    void flushLearningEvents();
  }, []);

  return { onPlay, onPause };
}
