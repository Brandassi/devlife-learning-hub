import { CircleCheck } from "lucide-react";
import { Link } from "react-router-dom";
import { useReviewValue } from "../../hooks/useReview";
import { paths } from "../../routes";
import { getCoverageReport } from "../../services/coverageService";
import Card from "../ui/Card";
import ProgressBar from "../ui/ProgressBar";

// Exercise coverage of the learning loop. While concepts lack exercises it
// shows the gaps and what to write next; once every concept has a full review
// session it shows the completed state instead.
export default function CoverageReport() {
  const report = useReviewValue(getCoverageReport);
  const { projected } = report;
  const complete =
    report.totalConcepts > 0 &&
    report.withoutExercises.length === 0 &&
    report.partiallyCovered.length === 0;

  if (complete) {
    return (
      <Card style={{ padding: "20px", borderRadius: "24px" }}>
        <div className="coverage__complete" role="status">
          <CircleCheck size={28} strokeWidth={1.6} aria-hidden="true" />

          <div>
            <h3 className="card-title">Banco de exercícios completo</h3>
            <p className="stat__hint">
              Todos os {report.totalConcepts} conceitos cobertos · Cobertura
              completa da prática
            </p>
          </div>
        </div>

        <div className="stat-grid">
          <div>
            <span className="eyebrow">Conceitos cobertos</span>
            <p className="stat__value">
              {report.withExercises}/{report.totalConcepts}
            </p>
            <p className="stat__hint">
              {report.fullCoveragePercent}% têm uma sessão de revisão completa
            </p>
          </div>

          <div>
            <span className="eyebrow">Estudados e revisáveis</span>
            <p className="stat__value">{report.learnedCoveragePercent}%</p>
            <p className="stat__hint">
              {report.learnedWithExercises} de {report.learnedConcepts} estudados
            </p>
          </div>
        </div>

        <ul className="coverage__areas coverage__areas--complete">
          {report.areas.map((area) => (
            <li key={area.areaId}>
              <div className="coverage__area-head">
                <Link to={paths.knowledgeArea(area.areaId)}>{area.title}</Link>
                <span className="stat__hint">
                  {area.fullyCovered}/{area.totalConcepts} ·{" "}
                  {area.fullCoveragePercent}%
                </span>
              </div>

              <ProgressBar
                value={area.fullCoveragePercent}
                label={`Cobertura de exercícios de ${area.title}`}
              />
            </li>
          ))}
        </ul>
      </Card>
    );
  }

  return (
    <Card style={{ padding: "20px", borderRadius: "24px" }}>
      <div className="stat-grid">
        <div>
          <span className="eyebrow">Conceitos com exercícios</span>
          <p className="stat__value">
            {report.withExercises}/{report.totalConcepts}
          </p>
          <p className="stat__hint">{report.coveragePercent}% podem ser revisados</p>
        </div>

        <div>
          <span className="eyebrow">Estudados e revisáveis</span>
          <p className="stat__value">{report.learnedCoveragePercent}%</p>
          <p className="stat__hint">
            {report.learnedWithExercises} de {report.learnedConcepts} estudados
          </p>
        </div>

        <div>
          <span className="eyebrow">Sem exercícios</span>
          <p className="stat__value">{report.withoutExercises.length}</p>
          <p className="stat__hint">
            {report.partiallyCovered.length} têm exercícios de menos
          </p>
        </div>

        <div>
          <span className="eyebrow">Após os próximos {projected.added}</span>
          <p className="stat__value">{projected.coveragePercent}%</p>
          <p className="stat__hint">
            {projected.learnedCoveragePercent}% dos estudados
          </p>
        </div>
      </div>

      <div className="coverage__columns">
        <div>
          <span className="eyebrow">Cobertura por área</span>

          <ul className="coverage__areas">
            {report.areas.map((area) => (
              <li key={area.areaId}>
                <div className="coverage__area-head">
                  <Link to={paths.knowledgeArea(area.areaId)}>{area.title}</Link>
                  <span className="stat__hint">
                    {area.withExercises}/{area.totalConcepts} ·{" "}
                    {area.coveragePercent}%
                  </span>
                </div>

                <ProgressBar
                  value={area.coveragePercent}
                  label={`Cobertura de exercícios de ${area.title}`}
                />
              </li>
            ))}
          </ul>
        </div>

        <div>
          <span className="eyebrow">Próximos exercícios a escrever</span>

          <ol className="coverage__recommendations">
            {report.recommendations.map((item) => (
              <li key={item.conceptId}>
                <Link to={paths.concept(item.conceptId)}>{item.title}</Link>
                <span className="stat__hint">
                  {item.areaTitle}
                  {item.learned ? " · estudado" : ""}
                </span>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </Card>
  );
}
