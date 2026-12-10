import { Children, cloneElement, isValidElement, useMemo, type ReactElement, type ReactNode } from "react";
import { getAllTerms } from "../../services/apprenticeGlossaryService";
import type { GlossaryTerm } from "../../types/glossary";
import { splitByGlossaryTerms } from "./glossaryMatcher";
import GlossaryTooltip from "./GlossaryTooltip";

interface GlossaryHighlighterProps {
  text?: string;
  children?: ReactNode;
}

// Elements whose content must never be annotated: code, links, controls and tooltips themselves.
const SKIPPED = new Set(["pre", "code", "a", "button", "textarea", "input", "select", "kbd", "samp"]);

function annotate(text: string, terms: readonly GlossaryTerm[], seen: Set<string>, keyPrefix: string): ReactNode[] {
  return splitByGlossaryTerms(text, terms, seen).map((segment, index) =>
    segment.kind === "term" ? (
      <GlossaryTooltip key={`${keyPrefix}-${index}`} term={segment.term}>{segment.text}</GlossaryTooltip>
    ) : (
      segment.text
    ),
  );
}

function walk(node: ReactNode, terms: readonly GlossaryTerm[], seen: Set<string>, keyPrefix: string): ReactNode {
  if (typeof node === "string") return annotate(node, terms, seen, keyPrefix);

  if (Array.isArray(node)) {
    return Children.toArray(node).map((child, index) => walk(child, terms, seen, `${keyPrefix}-${index}`));
  }

  if (isValidElement<{ children?: ReactNode }>(node) && typeof node.type === "string" && !SKIPPED.has(node.type)) {
    const element = node as ReactElement<{ children?: ReactNode }>;

    return element.props.children === undefined
      ? element
      : cloneElement(element, undefined, walk(element.props.children, terms, seen, keyPrefix));
  }

  return node;
}

// Marks the first occurrence of each glossary term inside one block of prose.
export default function GlossaryHighlighter({ text, children }: GlossaryHighlighterProps) {
  const terms = useMemo(() => getAllTerms(), []);
  const content = text ?? children;

  return <>{walk(content, terms, new Set<string>(), "gl")}</>;
}
