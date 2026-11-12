import { Link, useParams } from "react-router-dom";
import { SourceBlock } from "../../components/knowledge/ConceptStudyBlocks";
import ConceptPathSection from "../../components/knowledge/ConceptPathSection";
import ConceptRelationships from "../../components/knowledge/ConceptRelationships";
import ConceptResources from "../../components/knowledge/ConceptResources";
import LearningPath from "../../components/knowledge/LearningPath";
import LearningResourceCard from "../../components/knowledge/LearningResourceCard";
import StudyGuide from "../../components/knowledge/StudyGuide";
import StudyWorkspace from "../../components/knowledge/StudyWorkspace";
import ConceptMastery from "../../components/mastery/ConceptMastery";
import PracticeSection from "../../components/practice/PracticeSection";
import XPProgressCard from "../../components/xp/XPProgressCard";
import ReviewBlock from "../../components/review/ReviewBlock";
import ConceptReadinessCard from "../../components/readiness/ConceptReadinessCard";
import AsyncBoundary from "../../components/ui/AsyncBoundary";
import Breadcrumb from "../../components/ui/Breadcrumb";
import Button from "../../components/ui/Button";
import Card from "../../components/ui/Card";
import ProgressBar from "../../components/ui/ProgressBar";
import StatusDot from "../../components/ui/StatusDot";
import { useAsyncData } from "../../hooks/useAsyncData";
import { useScrollToHash } from "../../hooks/useScrollToHash";
import { formatPercent } from "../../i18n/ptBR";
import { paths } from "../../routes";
import { getConceptContent } from "../../services/contentService";
import { getConceptDetail } from "../../services/knowledgeService";
import { getResourceByConceptId } from "../../services/resourceService";
import { getVideoUrl } from "../../services/videoService";
import { conceptStatusMeta } from "../../utils/status";

export default function Concept() {
  const { id = "" } = useParams();
  const state = useAsyncData(getConceptDetail, id);

  useScrollToHash(!state.loading && state.data != null);

  return (
    <AsyncBoundary state={state}>
      {(concept) => {
        const status = conceptStatusMeta[concept.status];
        const { before, after, related } = concept.relations;
        const { sequence } = concept;
        const { context } = concept;
        const resource = getResourceByConceptId(concept.id);

        return (
          <>
            <Breadcrumb
              items={[
                { label: "Conhecimento", to: paths.knowledge },
                {
                  label: concept.area.title,
                  to: paths.knowledgeArea(concept.area.id),
                },
              ]}
            />

            <h1 className="page-title">{concept.title}</h1>

            <p className="concept-meta">
              <StatusDot status={concept.status} />
              <span style={{ color: status.color }}>{status.label}</span>
              <span aria-hidden="true">·</span>
              <Link to={paths.knowledgeArea(concept.area.id)}>
                {concept.area.title}
              </Link>
            </p>

            <section aria-label="Descrição" className="concept-summary">
              {concept.description}
            </section>

            <ConceptMastery
              key={`mastery:${concept.id}`}
              conceptId={concept.id}
              detailed
            />

            <XPProgressCard />

            <div className="stack">
              <ConceptReadinessCard
                key={`readiness:${concept.id}`}
                conceptId={concept.id}
              />

              <LearningResourceCard
                key={concept.id}
                conceptId={concept.id}
                title={concept.title}
                resource={resource}
                showDetails={false}
              />

              <StudyGuide
                key={`guide:${concept.id}`}
                content={getConceptContent(concept.id)}
              />

              <PracticeSection
                key={`practice:${concept.id}`}
                conceptId={concept.id}
              />

              <StudyWorkspace
                conceptId={concept.id}
                status={concept.status}
                hasVideo={getVideoUrl(concept.id) !== null}
              />

              <ReviewBlock
                key={`review:${concept.id}`}
                conceptId={concept.id}
              />

              <ConceptPathSection
                key={`path:${concept.id}`}
                concept={concept}
              />

              <LearningPath
                current={concept}
                before={before}
                after={after}
                sequence={sequence}
              />

              <ConceptRelationships
                key={`relationships:${concept.id}`}
                current={concept}
                before={before}
                after={after}
                related={related}
              />

              <Card style={{ padding: "24px", borderRadius: "24px" }}>
                <h2 className="card-title">Contexto de conhecimento</h2>

                <div className="stat-grid" style={{ marginTop: "20px" }}>
                  <div>
                    <span className="eyebrow">Área</span>

                    <p className="stat__value" style={{ fontSize: "17px" }}>
                      <Link
                        to={paths.knowledgeArea(concept.area.id)}
                        style={{ color: "inherit", textDecoration: "none" }}
                      >
                        {concept.area.title}
                      </Link>
                    </p>

                    <div style={{ marginTop: "8px" }}>
                      <ProgressBar
                        value={context.areaProgress}
                        label={`Progresso em ${concept.area.title}`}
                      />
                    </div>

                    <p className="stat__hint">
                      {context.learnedConcepts}/{context.totalConcepts}{" "}
                      conceitos · {formatPercent(context.areaProgress)}
                    </p>
                  </div>

                  <div>
                    <span className="eyebrow">Posição</span>
                    <p className="stat__value">
                      {sequence.position}/{sequence.total}
                    </p>
                    <p className="stat__hint">Conceito nesta área</p>
                  </div>

                  <div>
                    <span className="eyebrow">Conexões</span>
                    <p className="stat__value">{context.connections}</p>
                    <p className="stat__hint">
                      {before.length} anteriores · {after.length} seguintes
                      {related.length > 0 && ` · ${related.length} relacionados`}
                    </p>
                  </div>

                  <div>
                    <span className="eyebrow">Outras áreas</span>
                    <p className="stat__value">
                      {context.crossAreaConnections}
                    </p>
                    <p className="stat__hint">
                      {context.crossAreaConnections > 0
                        ? "Este conceito conecta áreas"
                        : "Conexões apenas nesta área"}
                    </p>
                  </div>
                </div>
              </Card>

              <SourceBlock origin={concept.origin} />
            </div>

            <ConceptResources key={`resources:${concept.id}`} conceptId={concept.id} />

            <div className="concept-actions">
              <Button to={paths.graph(concept.id)} variant="primary">
                Mostrar no grafo
              </Button>

              <div className="concept-actions__sequence">
                {sequence.previous && (
                  <Link to={paths.concept(sequence.previous.id)}>
                    ← {sequence.previous.title}
                  </Link>
                )}

                {sequence.next && (
                  <Link to={paths.concept(sequence.next.id)}>
                    {sequence.next.title} →
                  </Link>
                )}
              </div>
            </div>
          </>
        );
      }}
    </AsyncBoundary>
  );
}
