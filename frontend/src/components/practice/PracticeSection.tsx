import { usePracticeStats } from "../../hooks/usePractice";
import { getExercisesByConceptId } from "../../services/exerciseService";
import Card from "../ui/Card";
import ExerciseCard from "./ExerciseCard";
import PracticeStats from "./PracticeStats";

interface PracticeSectionProps {
  conceptId: string;
}

export default function PracticeSection({ conceptId }: PracticeSectionProps) {
  const exercises = getExercisesByConceptId(conceptId);
  const stats = usePracticeStats(conceptId);

  if (exercises.length === 0) {
    return (
      <section id="pratica" className="study-section" aria-label="Prática">
        <h2 className="eyebrow study-section__title">Prática</h2>
        <p className="study-section__empty">Este conceito ainda não tem exercícios</p>
      </section>
    );
  }

  return (
    <section id="pratica" aria-label="Prática">
      <Card>
        <h2 className="card-title">Prática</h2>

        <PracticeStats stats={stats} />

        <div className="exercise-list">
          {exercises.map((exercise, index) => (
            <ExerciseCard key={exercise.id} exercise={exercise} index={index} />
          ))}
        </div>
      </Card>
    </section>
  );
}
