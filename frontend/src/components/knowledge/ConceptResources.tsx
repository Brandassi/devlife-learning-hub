import { ExternalLink, Hammer } from "lucide-react";
import { referenceTypeLabels, resourceTypeLabels } from "../../i18n/ptBR";
import { conceptSectionIds } from "../../routes";
import { getConceptResources } from "../../services/conceptResourcesService";
import type { ContentLanguage, StudyReference, StudyResource } from "../../types/ConceptResources";
import Card from "../ui/Card";

interface ItemProps {
  label: string;
  title: string;
  description?: string;
  language?: ContentLanguage;
  // Without a link the item is a suggestion, not something to open.
  url: string | null;
}

function ResourceItem({ label, title, description, language, url }: ItemProps) {
  const languageLabel =
    language === "en" ? "(em inglês)" : language === "pt" ? "(em português)" : null;
  const body = (
    <>
      <span className="resource-item__head">
        {label}
        {url ? (
          <ExternalLink size={14} aria-hidden="true" />
        ) : (
          <Hammer size={14} aria-hidden="true" />
        )}
      </span>
      <span className="resource-item__title">{title}</span>
      {url && languageLabel && (
        <span className="resource-item__language">{languageLabel}</span>
      )}
      {description && <span className="resource-item__desc">{description}</span>}
    </>
  );

  if (!url) {
    return <div className="resource-item resource-item--static">{body}</div>;
  }

  return (
    <a
      className="resource-item"
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`${title}, ${label}${language === "en" ? ", em inglês" : language === "pt" ? ", em português" : ""}. Abre em uma nova aba`}
    >
      {body}
    </a>
  );
}

function ResourceCard({
  title,
  lead,
  children,
}: {
  title: string;
  lead: string;
  children: React.ReactNode;
}) {
  return (
    <Card>
      <h2 className="card-title">{title}</h2>
      <p className="concept-resources__lead">{lead}</p>
      <ul className="resource-list">{children}</ul>
    </Card>
  );
}

// External learning material of a concept: official references and practice.
// A section without items is not rendered, and neither is the block for a
// concept without any; the concept's own path and relations live elsewhere.
export default function ConceptResources({ conceptId }: { conceptId: string }) {
  const material = getConceptResources(conceptId);

  if (material === null) {
    return null;
  }

  const { references, resources } = material;

  return (
    <section
      id={conceptSectionIds.resources}
      className="concept-resources"
      aria-label="Material de estudo externo"
    >
      <div className="concept-resources__grid">
        {references.length > 0 && (
          <ResourceCard
            title="Referências"
            lead="Material oficial para aprofundar este conceito."
          >
            {references.map((reference: StudyReference) => (
              <li key={reference.url}>
                <ResourceItem
                  label={referenceTypeLabels[reference.type]}
                  title={reference.title}
                  language={reference.language}
                  url={reference.url}
                />
              </li>
            ))}
          </ResourceCard>
        )}

        {resources.length > 0 && (
          <ResourceCard
            title="Recursos"
            lead="Pratique e aprofunde com projetos e desafios."
          >
            {resources.map((resource: StudyResource) => (
              <li key={`${resource.type}:${resource.url ?? resource.title}`}>
                <ResourceItem
                  label={resourceTypeLabels[resource.type]}
                  title={resource.title}
                  description={resource.description}
                  language={resource.language}
                  url={resource.url}
                />
              </li>
            ))}
          </ResourceCard>
        )}
      </div>
    </section>
  );
}
