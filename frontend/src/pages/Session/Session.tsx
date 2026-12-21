import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import CurrentStepCard from "../../components/session/CurrentStepCard";
import SessionProgressBar from "../../components/session/SessionProgressBar";
import { NextStepCard, StepList, SuggestionBanner } from "../../components/session/SessionSideCards";
import SessionSummaryCard from "../../components/session/SessionSummaryCard";
import Breadcrumb from "../../components/ui/Breadcrumb";
import Button from "../../components/ui/Button";
import { useGuidedSession } from "../../hooks/useGuidedSession";
import { useReviewValue } from "../../hooks/useReview";
import { paths } from "../../routes";
import { progressOf, suggestionsOf } from "../../services/guidedSessionEngine";
import { measureStep } from "../../services/guidedSessionService";
import {
  completeCurrentStep,
  discardGuidedSession,
  finishGuidedSession,
  flushGuidedSessionTime,
  getSessionSummary,
  goToSessionStep,
  includeInSession,
  reconcileGuidedSession,
  skipCurrentStep,
  startGuidedSession,
  tickGuidedSession,
} from "../../services/guidedSessionStore";
import { getStudyPlan } from "../../services/studyPlanService";
import type { StudyPlan } from "../../types/StudyPlan";

function EmptySession() {
  // The Coach's plan, as it is now: a session starts from it.
  const plan = useMemo(() => getStudyPlan(), []);
  const session = plan.sessions.find((item) => item.minutes === plan.recommendedMinutes);
  const canStart = (session?.actions.length ?? 0) > 0;

  return (
    <article className="coach-card" data-tone="neutral">
      <header className="coach-card__head">
        <span className="eyebrow">Sessão guiada</span>
      </header>

      <p className="stat__hint session-card__lead">
        {canStart
          ? "Nenhuma sessão em andamento. Comece uma a partir do plano do Coach: você faz as revisões, os exercícios e as aulas em sequência, sem sair desta tela."
          : "Nenhuma sessão em andamento, e o Coach não tem nada a recomendar agora."}
      </p>

      <div className="session-step__actions">
        {canStart && (
          <Button variant="primary" onClick={() => startGuidedSession(plan, plan.recommendedMinutes)}>
            Iniciar sessão de {plan.recommendedMinutes} min
          </Button>
        )}
        <Button to={paths.home} variant="neutral">
          Voltar ao início
        </Button>
      </div>
    </article>
  );
}

export default function Session() {
  const session = useGuidedSession();
  const navigate = useNavigate();
  const [live, setLive] = useState<StudyPlan | null>(null);
  const sessionId = session?.id ?? null;
  const active = session !== null && session.finishedAt === null;
  const finished = session !== null && session.finishedAt !== null;

  // Brings the steps still to do in line with what the Coach says now. Done on
  // entering, and after each change of step: not while an exercise is being
  // answered or a video watched, when the plan would be recalculated in vain.
  const refresh = useCallback(() => {
    const plan = getStudyPlan();

    reconcileGuidedSession(plan);
    setLive(plan);
  }, []);

  const later = useCallback(() => {
    window.setTimeout(refresh, 0);
  }, [refresh]);

  useEffect(() => {
    if (!active && !finished) {
      return;
    }

    const timer = window.setTimeout(refresh, 0);

    return () => window.clearTimeout(timer);
  }, [sessionId, active, finished, refresh]);

  // Counts the time spent on the step, while the page is visible.
  useEffect(() => {
    if (!active) {
      return;
    }

    let last = Date.now();
    const timer = window.setInterval(() => {
      const now = Date.now();
      const delta = now - last;

      last = now;

      if (document.visibilityState === "visible") {
        tickGuidedSession(Math.min(delta, 5_000));
      }
    }, 1_000);

    return () => {
      window.clearInterval(timer);
      flushGuidedSessionTime();
    };
  }, [active, sessionId]);

  const current = session !== null && session.currentIndex >= 0 ? session.steps[session.currentIndex] : null;
  const readMeasure = useCallback(() => (current ? measureStep(current) : null), [current]);
  const measure = useReviewValue(readMeasure);
  const progress = useMemo(
    () => (session === null ? null : progressOf(session, measure)),
    [session, measure],
  );
  const suggestions = useMemo(
    () => (active && session !== null && live !== null ? suggestionsOf(session, live) : []),
    [active, session, live],
  );
  const summary = useMemo(
    () => (finished ? getSessionSummary() : null),
    // The summary is read once the session is over.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [finished, sessionId],
  );

  const close = () => {
    discardGuidedSession();
    navigate(paths.home);
  };

  const startNew = () => {
    const plan = getStudyPlan();

    discardGuidedSession();
    startGuidedSession(plan, plan.recommendedMinutes);
  };

  return (
    <div className="session">
      <Breadcrumb items={[{ label: "Início", to: paths.home }]} />

      <h1 className="page-title">Sessão de estudo</h1>

      <p className="page-subtitle">
        {session === null
          ? "Revisões, exercícios e aulas em sequência, a partir do plano do Coach."
          : `Sessão de ${session.minutes} minutos montada pelo Coach: faça uma etapa de cada vez.`}
      </p>
      <p className="stat__hint session-card__lead">
        Esta sessão fica no <code>sessionStorage</code> desta aba: pode ser retomada após recarregá-la,
        não sincroniza com outros dispositivos e termina quando a aba é fechada.
      </p>

      {session === null && <EmptySession />}

      {finished && summary !== null && (
        <SessionSummaryCard
          summary={summary}
          next={live?.today.session.actions.slice(0, 3) ?? []}
          onClose={close}
          onNew={startNew}
        />
      )}

      {active && session !== null && progress !== null && (
        <>
          <SessionProgressBar session={session} progress={progress} />

          <SuggestionBanner
            actions={suggestions}
            onInclude={(action) => {
              includeInSession(action);
              later();
            }}
          />

          <div className="session-grid">
            <div className="session-main">
              {current !== null ? (
                <CurrentStepCard
                  key={current.id}
                  step={current}
                  measure={measure}
                  hasNext={progress.next !== null}
                  onComplete={() => {
                    completeCurrentStep();
                    later();
                  }}
                  onSkip={() => {
                    skipCurrentStep();
                    later();
                  }}
                />
              ) : (
                <article className="coach-card session-step" data-tone="attention">
                  <h2 className="session-step__title">Todas as etapas foram encerradas</h2>
                  <p className="stat__hint session-card__lead">
                    Finalize a sessão para ver o resumo do que você fez.
                  </p>
                </article>
              )}
            </div>

            <div className="session-side">
              {current !== null && <NextStepCard next={progress.next} />}

              <StepList
                session={session}
                onGoTo={(index) => {
                  goToSessionStep(index);
                  later();
                }}
              />
            </div>
          </div>

          <div className="session-finish">
            <Button
              variant={current === null ? "primary" : "neutral"}
              onClick={() => {
                finishGuidedSession();
                later();
              }}
            >
              Finalizar sessão
            </Button>

            <Button
              variant="danger"
              subtle
              onClick={() => {
                if (window.confirm("Descartar a sessão sem ver o resumo? O que você já respondeu continua salvo.")) {
                  close();
                }
              }}
            >
              Descartar sessão
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
