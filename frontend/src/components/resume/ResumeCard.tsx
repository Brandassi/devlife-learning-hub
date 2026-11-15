import { Link } from "react-router-dom";
import { countOf } from "../../i18n/ptBR";
import { paths } from "../../routes";
import type { ResumeContext, ResumeDecision } from "../../types/Resume";
import type { PlanAction, StudyPlan } from "../../types/StudyPlan";
import { actionPath, actionTitle, formatMinutes, tierLabel } from "../coach/plan/planText";
import { startLesson } from "../../services/progressService";
import StartSessionButton from "../session/StartSessionButton";
import Button from "../ui/Button";
import ProgressBar from "../ui/ProgressBar";
import { lessonMinutesLeft, sinceText } from "./resumeText";

function Context({ context }: { context: ResumeContext }) {
  const percent =
    context.totalConcepts === 0
      ? 0
      : Math.round((context.completedConcepts / context.totalConcepts) * 100);
  const { milestone } = context;

  return (
    <aside className="resume-card__aside" aria-label="Onde você está no curso">
      <span className="eyebrow">No curso</span>

      <p className="resume-card__aside-figure">
        {context.completedConcepts} de {context.totalConcepts} aulas
      </p>
      <ProgressBar value={percent} label="Aulas concluídas do curso" />

      <p className="stat__hint">
        {milestone.remainingConcepts > 0
          ? `Próximo marco: ${milestone.targetPercent}% do curso, faltam ${countOf(milestone.remainingConcepts, "aula", "aulas")}`
          : `Marco de ${milestone.targetPercent}% alcançado`}
      </p>
    </aside>
  );
}

function ActionRow({ action }: { action: PlanAction }) {
  return (
    <li>
      <Link to={actionPath(action)} className="resume-card__action-link">
        {actionTitle(action)}
      </Link>
      <span className="stat__hint">
        {tierLabel(action)} · ~{action.minutes} min
      </span>
    </li>
  );
}

function ActionList({
  title,
  actions,
  empty,
}: {
  title: string;
  actions: PlanAction[];
  empty: string;
}) {
  return (
    <section className="resume-card__list">
      <h3 className="eyebrow">{title}</h3>

      {actions.length === 0 ? (
        <p className="stat__hint">{empty}</p>
      ) : (
        <ul>
          {actions.map((action) => (
            <ActionRow key={action.id} action={action} />
          ))}
        </ul>
      )}
    </section>
  );
}

// The one best place to go now, as the first card of Home. Exactly one primary
// action: resume the session, continue the lesson, start the next lesson, or,
// with none of them, what to review and practice instead.
function ResumeCardContent({
  decision,
  plan,
}: {
  decision: ResumeDecision;
  plan: StudyPlan;
}) {
  // Every state with a primary action has a destination.
  const href = decision.href ?? paths.home;
  const since = sinceText(decision.context?.daysSinceActivity ?? null);
  const { session, lesson, nextLesson, waiting } = decision;

  if (decision.state === "session" && session !== null) {
    const done = session.currentNumber === null;

    return (
      <article className="resume-card" data-state="session" aria-label="Retomar">
        <div className="resume-card__main">
          <span className="eyebrow">Sessão em andamento</span>

          <h2 className="resume-card__title">
            {session.current ? actionTitle(session.current) : "Todas as etapas foram encerradas"}
          </h2>

          <p className="resume-card__meta">
            {done
              ? `${session.total} etapas · falta finalizar a sessão`
              : `Etapa ${session.currentNumber} de ${session.total} · ~${session.remainingMinutes} min restantes`}
          </p>

          <ProgressBar
            value={((done ? session.total : (session.currentNumber ?? 1) - 1) / session.total) * 100}
            label="Etapas da sessão já encerradas"
          />

          {session.next && (
            <p className="stat__hint resume-card__hint">Depois: {actionTitle(session.next)}</p>
          )}

          <div className="resume-card__actions">
            <Button to={href} variant="primary">
              Retomar sessão
            </Button>
          </div>
        </div>
      </article>
    );
  }

  if (decision.state === "lesson" && lesson !== null) {
    const left = lessonMinutesLeft(lesson.lessonMinutes, lesson.watchedPercent);

    return (
      <article className="resume-card" data-state="lesson" aria-label="Retomar">
        <div className="resume-card__main">
          <span className="eyebrow">Continuar estudando</span>

          <h2 className="resume-card__title">{lesson.title}</h2>

          <p className="resume-card__meta">
            {lesson.areaTitle} · {lesson.watchedPercent}% concluída
          </p>

          <ProgressBar value={lesson.watchedPercent} label={`Aula ${lesson.title} assistida`} />

          <p className="stat__hint resume-card__hint">
            {left !== null && `~${left} min restantes`}
            {left !== null && since !== null && " · "}
            {since !== null && `última atividade ${since}`}
          </p>

          <div className="resume-card__actions">
            <Button to={href} variant="primary">
              Continuar aula
            </Button>
          </div>
        </div>

        {decision.context && <Context context={decision.context} />}
      </article>
    );
  }

  if (decision.state === "next-lesson" && nextLesson !== null) {
    return (
      <article className="resume-card" data-state="next-lesson" aria-label="Retomar">
        <div className="resume-card__main">
          <span className="eyebrow">Próxima aula da trilha</span>

          <h2 className="resume-card__title">{nextLesson.title}</h2>

          <p className="resume-card__meta">{nextLesson.areaTitle}</p>

          <p className="stat__hint resume-card__hint">
            Tempo estimado: {formatMinutes(nextLesson.minutes)} · é a próxima aula do seu caminho
            {since !== null && ` · última atividade ${since}`}
          </p>

          <div className="resume-card__actions">
            <Button
              to={href}
              variant="primary"
              onClick={() => startLesson(nextLesson.conceptId)}
            >
              Iniciar aula
            </Button>
          </div>
        </div>

        {decision.context && <Context context={decision.context} />}
      </article>
    );
  }

  const caughtUp = waiting?.caughtUp ?? true;

  return (
    <article className="resume-card" data-state="waiting" aria-label="Retomar">
      <div className="resume-card__main">
        <span className="eyebrow">{caughtUp ? "Em dia" : "Sem aula em andamento"}</span>

        <h2 className="resume-card__title">
          {caughtUp ? "Você está em dia." : "Nenhuma aula ativa"}
        </h2>

        {caughtUp ? (
          <div className="resume-card__lists">
            <ActionList
              title="Revisões recomendadas"
              actions={waiting?.reviews ?? []}
              empty="Nenhuma revisão pendente."
            />
            <ActionList
              title="Prática recomendada"
              actions={waiting?.practice ?? []}
              empty="Nenhum exercício pendente."
            />
          </div>
        ) : (
          <ActionList title="Ações recomendadas" actions={waiting?.actions ?? []} empty="" />
        )}

        {waiting?.sessionMinutes != null && (
          <div className="resume-card__actions">
            <StartSessionButton plan={plan} minutes={waiting.sessionMinutes} primary />
          </div>
        )}
      </div>

      {decision.context && <Context context={decision.context} />}
    </article>
  );
}

export default function ResumeCard(props: { decision: ResumeDecision; plan: StudyPlan }) {
  return (
    <div className="resume">
      <ResumeCardContent {...props} />
    </div>
  );
}
