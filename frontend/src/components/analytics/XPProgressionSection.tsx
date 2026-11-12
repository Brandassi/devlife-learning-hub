import type { XPAnalytics } from "../../types/Analytics";
import Card from "../ui/Card";
import ProgressBar from "../ui/ProgressBar";

const UPCOMING_LEVELS = 4;

function formatDay(date: string): string {
  const [, month, day] = date.split("-");

  return `${day}/${month}`;
}

function XPChart({ xp }: { xp: XPAnalytics }) {
  const peak = Math.max(...xp.recentDays.map((day) => day.xp), 1);

  return (
    <>
      <ol className="xp-chart" aria-label="XP ganho por dia, últimos 14 dias">
        {xp.recentDays.map((day) => (
          <li
            key={day.date}
            className="xp-chart__day"
            title={`${formatDay(day.date)}: ${day.xp} XP`}
            aria-label={`${formatDay(day.date)}: ${day.xp} XP`}
          >
            <span
              className={`xp-chart__bar${day.xp > 0 ? " xp-chart__bar--active" : ""}`}
              style={{
                height: `${Math.max((day.xp / peak) * 100, day.xp > 0 ? 6 : 0)}%`,
              }}
            />
          </li>
        ))}
      </ol>

      <div className="xp-chart__axis" aria-hidden="true">
        <span>{formatDay(xp.recentDays[0].date)}</span>
        <span>{formatDay(xp.recentDays[xp.recentDays.length - 1].date)}</span>
      </div>
    </>
  );
}

export default function XPProgressionSection({ xp }: { xp: XPAnalytics }) {
  const nextLevels = Array.from({ length: UPCOMING_LEVELS }, (_, index) => {
    const level = xp.currentLevel + index + 1;

    return { level, xpRequired: (level - 1) * xp.xpPerLevel };
  }).filter(({ level }) => level <= xp.maxLevel);

  return (
    <div className="analytics-grid">
      <Card>
        <h3 className="card-title">Evolução do XP</h3>

        <div className="analytics-figure">
          <p className="stat__value">{xp.totalXP} XP</p>
          <p className="stat__hint">
            {xp.bankPercent}% dos {xp.maxXP} XP que o banco de exercícios oferece
          </p>
        </div>

        <ProgressBar
          value={xp.bankPercent}
          label="Parcela do banco de exercícios conquistada em XP"
        />

        {xp.datedXP > 0 ? (
          <XPChart xp={xp} />
        ) : (
          <p className="study-section__empty analytics-note">
            O XP ganho a partir de agora aparece aqui, dia a dia.
          </p>
        )}

        {xp.undatedXP > 0 && (
          <p className="stat__hint analytics-note">
            {xp.undatedXP} XP ganhos antes de as datas serem registradas.
          </p>
        )}
      </Card>

      <Card>
        <h3 className="card-title">Evolução de nível</h3>

        <div className="analytics-figure">
          <p className="stat__value">Nível {xp.currentLevel}</p>
          <p className="stat__hint">
            {xp.xpToNextLevel} XP para o nível {xp.currentLevel + 1}
          </p>
        </div>

        <ProgressBar
          value={(xp.xpInCurrentLevel / xp.xpPerLevel) * 100}
          label={`Progresso no nível ${xp.currentLevel}`}
        />

        {nextLevels.length > 0 ? (
          <ul className="level-ladder" aria-label="Próximos níveis">
            {nextLevels.map(({ level, xpRequired }) => (
              <li key={level}>
                <span>Nível {level}</span>
                <span className="stat__hint">{xpRequired} XP</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="stat__hint analytics-note">Nível máximo alcançado.</p>
        )}

        <p className="stat__hint analytics-note">
          O nível {xp.maxLevel} é o mais alto possível com o banco de
          exercícios atual ({xp.maxXP} XP).
        </p>
      </Card>
    </div>
  );
}
