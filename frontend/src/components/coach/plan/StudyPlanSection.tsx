import { CalendarDays, Flag, Target } from "lucide-react";
import { useState } from "react";
import { countOf } from "../../../i18n/ptBR";
import { PLAN_CONFIG } from "../../../services/studyPlanEngine";
import type {
  PlanMilestone,
  PlanToday,
  PlanWeek,
  SessionMinutes,
  StudyPlan,
} from "../../../types/StudyPlan";
import StartSessionButton from "../../session/StartSessionButton";
import ProgressBar from "../../ui/ProgressBar";
import PlanActionItem from "./PlanActionItem";
import { formatMinutes, goalTitle, impactLabels, kindFocusLabels } from "./planText";

function TodayCard({
  plan,
  minutes,
  onChoose,
}: {
  plan: StudyPlan;
  minutes: SessionMinutes;
  onChoose: (minutes: SessionMinutes) => void;
}) {
  const today: PlanToday = plan.today;
  const session = plan.sessions.find((item) => item.minutes === minutes) ?? today.session;
  const flags = [
    today.overdueReviews > 0 && countOf(today.overdueReviews, "revisão atrasada", "revisões atrasadas"),
    today.failedReviews > 0 && countOf(today.failedReviews, "revisão reprovada", "revisões reprovadas"),
    today.repeatedMistakes > 0 && countOf(today.repeatedMistakes, "conceito com erro repetido", "conceitos com erro repetido"),
  ].filter(Boolean);

  return (
    <article className="coach-card plan-today" data-tone="attention">
      <header className="coach-card__head">
        <span className="eyebrow">Hoje</span>

        <div className="plan-length" role="group" aria-label="Duração da sessão">
          {PLAN_CONFIG.budgets.map((budget) => (
            <button
              key={budget}
              type="button"
              className="plan-length__option"
              aria-pressed={budget === minutes}
              onClick={() => onChoose(budget)}
            >
              {budget} min
            </button>
          ))}
        </div>
      </header>

      <h3 className="plan-today__title">Próxima sessão de {minutes} minutos</h3>
      <p className="stat__hint plan-today__summary">
        {countOf(session.actions.length, "ação", "ações")} · {session.usedMinutes} min
        {session.gain > 0 &&
          ` · soma até +${session.gain} pts de domínio (≈ +${session.averageMasteryGain}% no domínio médio)`}
        {minutes !== plan.recommendedMinutes && ` · recomendado para você: ${plan.recommendedMinutes} min`}
      </p>

      <StartSessionButton plan={plan} minutes={minutes} />

      {flags.length > 0 && (
        <ul className="plan-flags" aria-label="Pendências">
          {flags.map((flag) => (
            <li key={String(flag)}>{flag}</li>
          ))}
        </ul>
      )}

      {session.actions.length === 0 ? (
        <p className="study-section__empty plan-empty">
          Nada cabe em {minutes} minutos: escolha uma sessão mais longa.
        </p>
      ) : (
        <ol className="plan-actions">
          {session.actions.map((action, index) => (
            <PlanActionItem key={action.id} action={action} index={index + 1} />
          ))}
        </ol>
      )}
    </article>
  );
}

function WeekCard({ week, today }: { week: PlanWeek; today: PlanToday }) {
  return (
    <article className="coach-card plan-week" data-tone="neutral">
      <header className="coach-card__head">
        <span className="eyebrow">Esta semana</span>
        <CalendarDays size={16} strokeWidth={1.8} aria-hidden="true" />
      </header>

      <p className="stat__hint plan-card__lead">
        Seu ritmo recente comporta {countOf(week.sessionsPerWeek, "sessão", "sessões")} de{" "}
        {today.minutes} min ({formatMinutes(week.capacityMinutes)}). Além da sessão de hoje:
      </p>

      {week.goals.length === 0 ? (
        <p className="study-section__empty plan-empty">Nada além do plano de hoje.</p>
      ) : (
        <ul className="plan-goals">
          {week.goals.map((goal) => (
            <li key={goal.id} className="plan-goal">
              <div className="plan-goal__head">
                <strong>{goalTitle(goal)}</strong>
                <span className={`coach-level coach-level--${goal.impact}`}>
                  <span className="coach-level__dot" aria-hidden="true" />
                  {impactLabels[goal.impact]}
                </span>
              </div>

              <p className="stat__hint plan-goal__detail">
                {formatMinutes(goal.minutes)} · até +{goal.gain} pts de domínio
              </p>
              <p className="stat__hint plan-goal__concepts">
                {goal.concepts.slice(0, PLAN_CONFIG.goalConcepts).join("; ")}
                {goal.concepts.length > PLAN_CONFIG.goalConcepts &&
                  ` e mais ${goal.concepts.length - PLAN_CONFIG.goalConcepts}`}
              </p>
            </li>
          ))}
        </ul>
      )}
    </article>
  );
}

function MilestoneCard({ milestone }: { milestone: PlanMilestone }) {
  const { focus } = milestone;
  const progress =
    milestone.targetConcepts === 0
      ? 0
      : Math.round((milestone.completedConcepts / milestone.targetConcepts) * 100);

  return (
    <article className="coach-card plan-milestone" data-tone="neutral">
      <header className="coach-card__head">
        <span className="eyebrow">Próximo marco</span>
        <Flag size={16} strokeWidth={1.8} aria-hidden="true" />
      </header>

      <h3 className="plan-milestone__title">{milestone.targetPercent}% do curso concluído</h3>

      <ProgressBar value={progress} label={`Caminho até ${milestone.targetPercent}% do curso`} />

      <dl className="plan-stats">
        <div>
          <dt>Aulas</dt>
          <dd>
            {milestone.completedConcepts} de {milestone.totalConcepts}
          </dd>
        </div>
        <div>
          <dt>Faltam</dt>
          <dd>{countOf(milestone.remainingConcepts, "aula", "aulas")}</dd>
        </div>
        <div>
          <dt>Domínio médio</dt>
          <dd>
            {milestone.averageMastery}% → {milestone.projectedMastery}%
          </dd>
        </div>
        <div>
          <dt>Conceitos dominados</dt>
          <dd>
            {milestone.masteredConcepts} → {milestone.projectedMastered}
          </dd>
        </div>
      </dl>

      <p className="stat__hint plan-card__lead">
        {milestone.etaDays !== null && milestone.paceConceptsPerWeek !== null
          ? `No seu ritmo (${milestone.paceConceptsPerWeek} ${milestone.paceConceptsPerWeek === 1 ? "aula" : "aulas"} por semana), em cerca de ${countOf(milestone.etaDays, "dia", "dias")}. `
          : milestone.remainingConcepts === 0
            ? "Marco alcançado. "
            : "Sem aulas concluídas recentemente para estimar o prazo. "}
        Os valores de domínio mostram o que o plano de hoje e da semana pode somar, se você
        acertar o que praticar e revisar.
      </p>

      {focus.kind !== null && (
        <div className="plan-focus">
          <span className="eyebrow">Foco recomendado</span>
          <p>
            {focus.kind === "lesson" ? "Avançar nas aulas" : `Priorize ${kindFocusLabels[focus.kind]}`}
            {focus.areaTitle !== null && `. Área com mais a ganhar: ${focus.areaTitle}`}
            {focus.concepts.length > 0 && `. Conceitos: ${focus.concepts.join("; ")}`}
          </p>
        </div>
      )}
    </article>
  );
}

const { lowMastery, reviewCooldownHours, step } = PLAN_CONFIG;

// Plano de estudo: what to do today, in the week and up to the next milestone.
// The page computes the plan, so nothing is calculated twice.
export default function StudyPlanSection({ plan }: { plan: StudyPlan }) {
  const [chosen, setChosen] = useState<SessionMinutes | null>(null);
  const minutes = chosen ?? plan.recommendedMinutes;

  if (!plan.hasWork) {
    return (
      <article className="coach-card" data-tone="neutral">
        <header className="coach-card__head">
          <span className="eyebrow">Plano de estudo</span>
          <Target size={16} strokeWidth={1.8} aria-hidden="true" />
        </header>
        <p className="study-section__empty plan-empty">
          Nada a recomendar agora: os conceitos que você estudou estão dominados ou em dia.
        </p>
      </article>
    );
  }

  return (
    <div className="plan-section">
      <div className="plan-grid">
        <TodayCard plan={plan} minutes={minutes} onChoose={setChosen} />
        <WeekCard week={plan.week} today={plan.today} />
        <MilestoneCard milestone={plan.milestone} />
      </div>

      <details className="diagnosis-method">
        <summary>Como o plano é montado</summary>

        <ul>
          <li>
            Ordem de prioridade: revisões atrasadas, revisões reprovadas, erros repetidos,
            domínio baixo (abaixo de {lowMastery}% com erro ou revisão reprovada), aulas em
            andamento e, por fim, reforço. Cada conceito entra pela primeira regra que vale; as
            ações do mesmo conceito ficam juntas (revisar, depois praticar).
          </li>
          <li>
            Conceitos já dominados nunca são recomendados, nem ações sem nada a ganhar. Uma
            revisão feita há menos de {reviewCooldownHours} h não volta, e nada é recomendado
            duas vezes.
          </li>
          <li>
            O tempo vem dos exercícios de cada tipo (e da duração da aula), arredondado de {step}{" "}
            em {step} min. O impacto é o que a ação pode somar ao domínio do conceito, pelo
            próprio modelo de domínio; revisões atrasadas e reprovadas são sempre de impacto
            alto.
          </li>
          <li>
            O tamanho recomendado da sessão e o número de sessões da semana seguem sua atividade
            dos últimos 7 dias.
          </li>
        </ul>
      </details>
    </div>
  );
}
