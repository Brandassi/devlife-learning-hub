import { CheckCircle2 } from "lucide-react";
import { useCallback } from "react";
import { Link, useParams } from "react-router-dom";
import MascotSpotlight from "../../components/mascot/MascotSpotlight";
import { SourceBlock } from "../../components/knowledge/ConceptStudyBlocks";
import ConceptResources from "../../components/knowledge/ConceptResources";
import LearningPath from "../../components/knowledge/LearningPath";
import LearningResourceCard from "../../components/knowledge/LearningResourceCard";
import LessonChallengeCard from "../../components/knowledge/LessonChallengeCard";
import StudyGuide from "../../components/knowledge/StudyGuide";
import StudyWorkspace from "../../components/knowledge/StudyWorkspace";
import PracticeSection from "../../components/practice/PracticeSection";
import AsyncBoundary from "../../components/ui/AsyncBoundary";
import Breadcrumb from "../../components/ui/Breadcrumb";
import Button from "../../components/ui/Button";
import StatusDot from "../../components/ui/StatusDot";
import { useAsyncData } from "../../hooks/useAsyncData";
import { useActiveCourse } from "../../hooks/useActiveCourse";
import { useScrollToHash } from "../../hooks/useScrollToHash";
import { notify } from "../../platform/notifications/notify";
import { paths } from "../../routes";
import { triggerLessonConfetti } from "../../services/celebrationService";
import { getConceptContent } from "../../services/contentService";
import { getConceptDetail } from "../../services/knowledgeService";
import { completeLesson } from "../../services/progressService";
import { getResourceByConceptId } from "../../services/resourceService";
import { hasLessonVideo } from "../../services/videoService";
import { conceptStatusMeta } from "../../utils/status";

export default function Concept() {
  const { id = "" } = useParams();
  const activeCourse = useActiveCourse();
  const loadConcept = useCallback(
    (conceptId: string) => getConceptDetail(conceptId, activeCourse.id),
    [activeCourse.id],
  );
  const state = useAsyncData(loadConcept, id);

  useScrollToHash(!state.loading && state.data != null);
  return (
    <AsyncBoundary state={state}>
      {(concept) => {
        const status = conceptStatusMeta[concept.status];
        const resource = getResourceByConceptId(concept.id);

        const handleCompleteLesson = () => {
          completeLesson(concept.id);
          triggerLessonConfetti();
          notify.lessonCompleted(concept.title);
        };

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
              <span
                className={concept.status === "COMPLETED" ? "celebrate-pop" : undefined}
                style={{ color: status.color }}
              >
                {status.label}
              </span>
              <span aria-hidden="true">·</span>
              <Link to={paths.knowledgeArea(concept.area.id)}>
                {concept.area.title}
              </Link>
            </p>

            <section aria-label="Descrição" className="concept-summary">
              {concept.description}
            </section>

            {concept.status === "COMPLETED" && (
              <div className="celebrate-pop">
                <MascotSpotlight
                  variant="achievement"
                  title="Lição concluída"
                  text={`Você concluiu “${concept.title}”. Excelente: o conceito foi concluído com sucesso e está consolidado na sua trilha.`}
                />
              </div>
            )}

            <div className="stack">
              <LearningResourceCard
                key={concept.id}
                conceptId={concept.id}
                title={concept.title}
                resource={resource}
                showDetails={false}
              />

              <LessonChallengeCard
                key={`challenge:${concept.id}`}
                conceptId={concept.id}
                conceptTitle={concept.title}
                areaId={concept.area.id}
              />

              <StudyGuide
                key={`guide:${concept.id}`}
                content={getConceptContent(concept.id)}
              />

              <StudyWorkspace
                conceptId={concept.id}
                status={concept.status}
                hasVideo={hasLessonVideo(concept.id)}
              />

              <PracticeSection
                key={`practice:${concept.id}`}
                conceptId={concept.id}
              />

              <SourceBlock origin={concept.origin} />

              <LearningPath current={concept} />
            </div>

            <ConceptResources key={`resources:${concept.id}`} conceptId={concept.id} />

            <div className="concept-actions">
              {concept.status !== "COMPLETED" && (
                <Button type="button" variant="primary" onClick={handleCompleteLesson}>
                  <CheckCircle2 size={16} strokeWidth={2} aria-hidden="true" />
                  Concluir aula
                </Button>
              )}
              <Button to={paths.journey} variant="neutral">
                Explorar jornada
              </Button>
            </div>
          </>
        );
      }}
    </AsyncBoundary>
  );
}
