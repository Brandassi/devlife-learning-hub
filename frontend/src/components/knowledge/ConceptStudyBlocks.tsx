import type { ReactNode } from "react";

interface StudySectionProps {
  title: string;
  children: ReactNode;
  // Heading level: h3 when the section sits inside a titled card.
  heading?: "h2" | "h3";
}

function StudySection({ title, children, heading: Heading = "h2" }: StudySectionProps) {
  return (
    <section className="study-section" aria-label={title}>
      <Heading className="eyebrow study-section__title">{title}</Heading>
      {children}
    </section>
  );
}

interface ContentBlockProps {
  heading?: "h2" | "h3";
}

// The content blocks render nothing when there is nothing to show: no
// placeholder text is ever displayed in their place.
export function StudySummary({
  summary,
  heading,
}: ContentBlockProps & { summary?: string }) {
  if (!summary) {
    return null;
  }

  return (
    <StudySection title="Resumo de estudo" heading={heading}>
      <p className="study-section__text">{summary}</p>
    </StudySection>
  );
}

export function TopicsCovered({
  topics,
  heading,
}: ContentBlockProps & { topics?: string[] }) {
  if (!topics || topics.length === 0) {
    return null;
  }

  return (
    <StudySection title="Tópicos principais" heading={heading}>
      <ul className="chip-list">
        {topics.map((topic) => (
          <li key={topic}>
            <span className="chip">{topic}</span>
          </li>
        ))}
      </ul>
    </StudySection>
  );
}

export function LearningObjectives({
  objectives,
  heading,
}: ContentBlockProps & { objectives?: string[] }) {
  if (!objectives || objectives.length === 0) {
    return null;
  }

  return (
    <StudySection title="Objetivos de aprendizado" heading={heading}>
      <ul className="study-guide__list">
        {objectives.map((objective) => (
          <li key={objective}>{objective}</li>
        ))}
      </ul>
    </StudySection>
  );
}

export function PracticalTakeaways({
  takeaways,
  heading,
}: ContentBlockProps & { takeaways?: string[] }) {
  if (!takeaways || takeaways.length === 0) {
    return null;
  }

  return (
    <StudySection title="Lições práticas" heading={heading}>
      <ul className="study-guide__list study-guide__list--takeaways">
        {takeaways.map((takeaway) => (
          <li key={takeaway}>{takeaway}</li>
        ))}
      </ul>
    </StudySection>
  );
}

export function SourceBlock({ origin }: { origin: string }) {
  return (
    <StudySection title="Fonte">
      <p className="study-section__text study-section__text--quiet">{origin}</p>
    </StudySection>
  );
}
