import ActivityFeed from "../../components/timeline/ActivityFeed";
import AreaEvolutionSection from "../../components/timeline/AreaEvolutionSection";
import ConceptTimeline from "../../components/timeline/ConceptTimeline";
import DailyActivitySection from "../../components/timeline/DailyActivitySection";
import VelocitySection from "../../components/timeline/VelocitySection";
import Breadcrumb from "../../components/ui/Breadcrumb";
import { useStudyTimeline } from "../../hooks/useStudyTimeline";
import { paths } from "../../routes";
import { toLocalDay } from "../../utils/localDay";

export default function Timeline() {
  const timeline = useStudyTimeline();

  return (
    <>
      <Breadcrumb items={[{ label: "Início", to: paths.home }]} />

      <h1 className="page-title">Linha do tempo</h1>

      <p className="page-subtitle">
        Seu histórico de estudo: o ritmo das últimas semanas, a atividade de cada dia,
        os conceitos concluídos e como cada área evoluiu.
      </p>

      <h2 className="home-section-title">Ritmo de estudo</h2>
      <VelocitySection velocity={timeline.velocity} />

      <h2 className="home-section-title">Atividade</h2>
      <div className="analytics-grid timeline-activity">
        <DailyActivitySection daily={timeline.daily} />
        <ConceptTimeline
          timeline={timeline.timeline}
          undated={timeline.undatedConcepts}
          total={timeline.totalConcepts}
        />
      </div>

      <h2 className="home-section-title">Evolução por área</h2>
      <AreaEvolutionSection areas={timeline.areas} />

      <h2 className="home-section-title">Atividade recente</h2>
      <ActivityFeed feed={timeline.feed} today={toLocalDay(new Date(timeline.now))} />
    </>
  );
}
