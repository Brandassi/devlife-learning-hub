import { Award, AlertTriangle, ArrowRight, Play } from "lucide-react";
import { Link } from "react-router-dom";
import { countOf } from "../../i18n/ptBR";
import { paths } from "../../routes";
import { useResumeShortcut } from "../../hooks/useResume";
import type { LearningDiagnosis } from "../../types/Diagnosis";
import Button from "../ui/Button";
import Card from "../ui/Card";
import ProgressBar from "../ui/ProgressBar";

interface DiagnosisSectionProps {
  diagnosis: LearningDiagnosis;
}

export default function DiagnosisSection({ diagnosis }: DiagnosisSectionProps) {
  const resume = useResumeShortcut();
  const topRecommendation = diagnosis.recommendations[0];

  const nextStep = resume?.href
    ? {
        title: resume.state === "session" ? "Sessão de Estudo em Andamento" : "Continuar Aula em Andamento",
        subtitle: "Retome o treinamento de onde parou para manter a continuidade didática.",
        href: resume.href,
        buttonText: "Continuar aula",
      }
    : topRecommendation
      ? {
          title: topRecommendation.title,
          subtitle: `${topRecommendation.areaTitle} · Exercício prático recomendado para consolidar o aprendizado.`,
          href:
            topRecommendation.kind === "review"
              ? paths.review(topRecommendation.conceptId)
              : paths.concept(topRecommendation.conceptId),
          buttonText: "Iniciar exercício",
        }
      : {
          title: "Trilha de Treinamento",
          subtitle: "Explore a jornada completa de Java para iniciar sua próxima aula.",
          href: paths.journey,
          buttonText: "Ver jornada",
        };

  return (
    <div className="diagnosis-panel" style={{ display: "grid", gap: "24px" }}>
      {/* 3. Próximo Passo Didático (Destaque executivo no topo do diagnóstico) */}
      <Card>
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "20px",
            padding: "8px 4px",
          }}
        >
          <div style={{ minWidth: "260px", flex: "1" }}>
            <span
              className="eyebrow"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "6px",
                color: "var(--brand-primary, #0038D1)",
                fontWeight: 700,
              }}
            >
              <Play size={14} strokeWidth={2.4} aria-hidden="true" />
              Próximo Passo Didático
            </span>

            <h3 className="card-title" style={{ marginTop: "4px", fontSize: "20px" }}>
              {nextStep.title}
            </h3>

            <p className="stat__hint" style={{ marginTop: "4px", fontSize: "14px" }}>
              {nextStep.subtitle}
            </p>
          </div>

          <div>
            <Button to={nextStep.href} variant="primary" style={{ padding: "12px 24px" }}>
              <span>{nextStep.buttonText}</span>
              <ArrowRight size={16} strokeWidth={2} aria-hidden="true" />
            </Button>
          </div>
        </div>
      </Card>

      <div className="analytics-grid">
        {/* 1. Áreas de Destaque */}
        <Card>
          <div className="diagnosis-card" data-tone="positive">
            <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "6px" }}>
              <Award size={20} color="#30D158" aria-hidden="true" />
              <h3 className="card-title" style={{ fontSize: "18px" }}>
                Áreas de Destaque
              </h3>
            </div>

            <p className="stat__hint analytics-note">
              Conceitos e áreas com alta taxa de acerto e retenção prática
            </p>

            {diagnosis.strongAreas.length === 0 ? (
              <p className="study-section__empty diagnosis-empty">
                Continue respondendo exercícios práticos para destacar suas áreas com maior acerto.
              </p>
            ) : (
              <ul className="diagnosis-list" style={{ marginTop: "16px" }}>
                {diagnosis.strongAreas.map((area) => (
                  <li key={area.areaId}>
                    <div className="diagnosis-row__head">
                      <Link to={paths.knowledgeArea(area.areaId)} style={{ fontWeight: 600 }}>
                        {area.title}
                      </Link>
                      <strong>{area.score}% acerto</strong>
                    </div>

                    <ProgressBar value={area.score ?? 0} label={`Taxa de acerto em ${area.title}`} />
                    <p className="stat__hint diagnosis-row__detail">
                      {area.answered} exercícios respondidos · {area.learnedConcepts} conceitos concluídos
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Card>

        {/* 2. Pontos de Atenção (Gaps) */}
        <Card>
          <div className="diagnosis-card" data-tone="attention">
            <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "6px" }}>
              <AlertTriangle size={20} color="#FF9F0A" aria-hidden="true" />
              <h3 className="card-title" style={{ fontSize: "18px" }}>
                Pontos de Atenção (Gaps)
              </h3>
            </div>

            <p className="stat__hint analytics-note">
              Conceitos onde houve erros em exercícios e necessitam de reforço
            </p>

            {diagnosis.missedConcepts.length === 0 ? (
              <p className="study-section__empty diagnosis-empty">
                Nenhum gap crítico identificado. Seu aprendizado prático está consistente e sem erros pendentes.
              </p>
            ) : (
              <ol className="ranking diagnosis-ranking" style={{ marginTop: "16px" }}>
                {diagnosis.missedConcepts.slice(0, 5).map((concept) => (
                  <li key={concept.conceptId}>
                    <Link to={paths.concept(concept.conceptId)}>
                      <span style={{ fontWeight: 600 }}>{concept.title}</span>
                      <span className="stat__hint">
                        {concept.areaTitle} · {concept.answered} de {concept.totalExercises} respondidos ·{" "}
                        {countOf(concept.attempts, "tentativa", "tentativas")}
                      </span>
                    </Link>
                    <strong style={{ color: "#E51E2B" }}>
                      {concept.wrong} {concept.wrong === 1 ? "erro" : "erros"}
                    </strong>
                  </li>
                ))}
              </ol>
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}
