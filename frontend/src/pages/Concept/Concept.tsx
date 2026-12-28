import { CheckCircle2 } from "lucide-react";
import { lazy, Suspense, useCallback, useEffect } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import MascotSpotlight from "../../components/mascot/MascotSpotlight";
import { SourceBlock } from "../../components/knowledge/ConceptStudyBlocks";
import ConceptResources from "../../components/knowledge/ConceptResources";
import LearningPath from "../../components/knowledge/LearningPath";
import LearningResourceCard from "../../components/knowledge/LearningResourceCard";
import StudyGuide from "../../components/knowledge/StudyGuide";
import StudyWorkspace from "../../components/knowledge/StudyWorkspace";
import AsyncBoundary from "../../components/ui/AsyncBoundary";
import Breadcrumb from "../../components/ui/Breadcrumb";
import Button from "../../components/ui/Button";
import StatusDot from "../../components/ui/StatusDot";
import { useAsyncData } from "../../hooks/useAsyncData";
import { useActiveCourse } from "../../hooks/useActiveCourse";
import { useScrollToHash } from "../../hooks/useScrollToHash";
import { notify } from "../../platform/notifications/notify";
import { paths } from "../../routes";
import { getConceptContent } from "../../services/contentService";
import { getConceptDetail } from "../../services/knowledgeService";
import { completeLesson } from "../../services/progressService";
import { getResourceByConceptId } from "../../services/resourceService";
import { hasLessonVideo } from "../../services/videoService";
import { conceptStatusMeta } from "../../utils/status";

const PracticeSection = lazy(() => import("../../components/practice/PracticeSection"));
const LessonChallengeCard = lazy(() => import("../../components/knowledge/LessonChallengeCard"));

export default function Concept() {
  const { id = "" } = useParams();
  const { hash } = useLocation();
  const activeCourse = useActiveCourse();
  const loadConcept = useCallback(
    (conceptId: string) => getConceptDetail(conceptId, activeCourse.id),
    [activeCourse.id],
  );
  const state = useAsyncData(loadConcept, id);

  useEffect(() => {
    if (!hash) return;
    void import("../../components/knowledge/LessonChallengeCard");
    void import("../../components/practice/PracticeSection");
  }, [hash]);

  useScrollToHash(!state.loading && state.data != null);
  return (
    <AsyncBoundary state={state}>
      {(concept) => {
        const status = conceptStatusMeta[concept.status];
        const resource = getResourceByConceptId(concept.id);
        const hasVideo = hasLessonVideo(concept.id);
        const lessonSteps = hasVideo
          ? [
              { title: "Assistir ao vídeo", description: "Comece pela explicação e pelos exemplos da aula." },
              { title: "Revisar o guia", description: "Leia os pontos-chave antes de seguir para a prática." },
              { title: "Praticar e anotar", description: "Faça o Code Review e os exercícios; registre dúvidas nas notas." },
            ]
          : [
              { title: "Começar pelo guia", description: "Leia a explicação e os exemplos do conceito." },
              { title: "Revisar o Code Review", description: "Observe o comportamento do código antes de escolher uma resposta." },
              { title: "Praticar e anotar", description: "Faça os exercícios e registre dúvidas nas notas." },
            ];

        const handleCompleteLesson = () => {
          const completion = completeLesson(concept.id);
          if (completion === "lesson-completed") {
            notify.lessonCompleted(concept.title);
          }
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

            <section
              className="concept-lesson-flow"
              aria-labelledby={`lesson-flow-heading-${concept.id}`}
            >
              <div className="concept-lesson-flow__heading">
                <span className="eyebrow">Roteiro da aula</span>
                <h2 id={`lesson-flow-heading-${concept.id}`}>Siga estas etapas</h2>
              </div>
              <ol className="concept-lesson-flow__steps">
                {lessonSteps.map((step, index) => (
                  <li key={step.title} className="concept-lesson-flow__step">
                    <span className="concept-lesson-flow__number" aria-hidden="true">
                      {index + 1}
                    </span>
                    <div>
                      <h3>{step.title}</h3>
                      <p>{step.description}</p>
                    </div>
                  </li>
                ))}
              </ol>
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

              <StudyGuide
                key={`guide:${concept.id}`}
                content={getConceptContent(concept.id)}
              />

              <Suspense fallback={<p className="study-section__empty" role="status">Carregando Code Review…</p>}>
                <LessonChallengeCard
                  key={`challenge:${concept.id}`}
                  conceptId={concept.id}
                  conceptTitle={concept.title}
                  areaId={concept.area.id}
                />
              </Suspense>

              <Suspense fallback={<p className="study-section__empty" role="status">Carregando exercícios…</p>}>
                <PracticeSection
                  key={`practice:${concept.id}`}
                  conceptId={concept.id}
                />
              </Suspense>

              <StudyWorkspace
                conceptId={concept.id}
                status={concept.status}
                hasVideo={hasVideo}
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
