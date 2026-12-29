import {
  BookOpenCheck,
  CheckCircle2,
  PlayCircle,
  ShieldCheck,
  Wrench,
} from "lucide-react";
import type { RefObject } from "react";
import { Link } from "react-router-dom";
import AccessibleCodeBlock from "../../../components/code/AccessibleCodeBlock";
import GlossaryHighlighter from "../../../components/glossary/GlossaryHighlighter";
import { paths } from "../../../routes";
import type {
  IncidentOption,
  IncidentScenario,
} from "../../../services/incidentLabService";
import { resolvePlaybookChapterHref } from "./incidentLabUi";

interface IncidentPostMortemProps {
  scenario: IncidentScenario;
  validatedOption: IncidentOption;
  resultRef: RefObject<HTMLDivElement | null>;
}

export default function IncidentPostMortem({
  scenario,
  validatedOption,
  resultRef,
}: IncidentPostMortemProps) {
  return (
    <div
      ref={resultRef}
      tabIndex={-1}
      className="incident-postmortem"
      role="status"
      aria-labelledby="incident-postmortem-title"
    >
      <div className="lesson-challenge__feedback lesson-challenge__feedback--correct celebrate-pop">
        <div className="lesson-challenge__feedback-title">
          <CheckCircle2 size={16} aria-hidden="true" />
          <h3 id="incident-postmortem-title" className="incident-postmortem__heading">
            Causa Raiz Confirmada! Veja o Post-Mortem e o Hotfix:
          </h3>
        </div>

        <p className="lesson-challenge__feedback-text">
          <GlossaryHighlighter text={validatedOption.explanation} />
        </p>
      </div>

      <div className="incident-hotfix-box celebrate-pop">
        <div className="playbook-snippet-head">
          <div className="incident-hotfix-box__title">
            <Wrench size={15} aria-hidden="true" />
            <strong>Hotfix Recomendado para Produção</strong>
          </div>
        </div>

        <AccessibleCodeBlock
          codeText={scenario.recommendedFix}
          label="Hotfix recomendado"
        >
          <pre className="playbook-diff-pane__code incident-hotfix-box__code" tabIndex={0} aria-label="Código do hotfix recomendado">
            <code>{scenario.recommendedFix}</code>
          </pre>
        </AccessibleCodeBlock>
      </div>

      <div className="incident-postmortem__grid">
        <aside className="incident-governance" aria-label="Regra de Governança de APIs Aplicada">
          <div className="incident-governance__title">
            <ShieldCheck size={17} aria-hidden="true" />
            <strong>Regra de Governança Aplicada</strong>
          </div>
          <p>
            <GlossaryHighlighter text={scenario.governanceRule} />
          </p>
        </aside>

        <section
          className="incident-learning-card"
          aria-labelledby="incident-learning-title"
        >
          <div className="incident-learning-card__heading">
            <BookOpenCheck size={18} aria-hidden="true" />
            <h3 id="incident-learning-title">Onde Aprender a Teoria</h3>
          </div>
          <div className="incident-learning-card__actions">
            {scenario.recommendedConceptId ? (
              <Link
                className="btn btn--primary btn--sm"
                to={paths.concept(scenario.recommendedConceptId)}
              >
                <PlayCircle size={15} aria-hidden="true" />
                Assistir Aula Recomendada
                {scenario.recommendedConceptTitle
                  ? `: ${scenario.recommendedConceptTitle}`
                  : ""}
              </Link>
            ) : null}
            <Link
              className="btn btn--neutral btn--sm"
              to={resolvePlaybookChapterHref(scenario.relatedPlaybookModule)}
            >
              <BookOpenCheck size={15} aria-hidden="true" />
              Ver capítulo no Playbook
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
}
