import {
  AlertTriangle,
  BookOpenCheck,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  FileCode2,
  Flame,
  Lightbulb,
  Link2,
  Lock,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import GlossaryHighlighter from "../../components/glossary/GlossaryHighlighter";
import AccessibleCodeBlock from "../../components/code/AccessibleCodeBlock";
import MeetingBridgeButton from "../../components/mentorship/MeetingBridgeButton";
import Breadcrumb from "../../components/ui/Breadcrumb";
import Button from "../../components/ui/Button";
import Card from "../../components/ui/Card";
import ProgressBar from "../../components/ui/ProgressBar";
import { useProgressRevision } from "../../hooks/useProgressRevision";
import { paths } from "../../routes";
import {
  GATEWAY_PLAYBOOK_CHAPTER,
  PLAYBOOK_CHAPTERS,
  getPlaybookChaptersWithStatus,
  matchesPlaybookChapterQuery,
} from "../../services/architecturePlaybookService";
import { buildTrapDraft } from "../../services/studyNotesBridge";

const PLAYBOOK_PAGE_SIZE = 4;

function normalizeSearch(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("pt-BR")
    .trim();
}

function slug(value: string): string {
  return normalizeSearch(value)
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function SectionLinkActions({ label, href }: { label: string; href: string }) {
  const [copyState, setCopyState] = useState<"idle" | "copied" | "error">("idle");

  async function copySectionLink() {
    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error("A área de transferência não está disponível.");
      }

      await navigator.clipboard.writeText(new URL(href, window.location.origin).href);
      setCopyState("copied");
    } catch (error) {
      console.error("[devlife] Não foi possível copiar o link da seção:", error);
      setCopyState("error");
    }
  }

  return (
    <div className="playbook-anchor-actions">
      <Link to={href} className="playbook-anchor-link">
        <Link2 size={14} aria-hidden="true" />
        Link da seção
        <span className="visually-hidden">: {label}</span>
      </Link>
      <button type="button" className="playbook-anchor-copy" onClick={() => void copySectionLink()}>
        {copyState === "copied" ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
        Copiar link da seção
      </button>
      {copyState === "copied" && <span className="playbook-anchor-status" role="status">Link copiado.</span>}
      {copyState === "error" && <span className="playbook-anchor-error" role="alert">Não foi possível copiar o link. Use “Link da seção”.</span>}
    </div>
  );
}

function PlaybookReadingGuide({
  chapter,
  hrefFor,
}: {
  chapter: (typeof PLAYBOOK_CHAPTERS)[number];
  hrefFor: (id: string) => string;
}) {
  const firstTrap = chapter.commonTraps[0];
  const example = firstTrap?.goodExample ?? chapter.productionSnippet.code;
  const expectedResult = firstTrap
    ? `A recomendação evita a falha descrita: ${firstTrap.whatHappens}`
    : "A regra indicada fica aplicada antes de levar a alteração para produção.";

  return (
    <section
      id={`playbook-guide-${chapter.moduleId}`}
      className="playbook-section playbook-reading-guide-section"
      aria-labelledby={`playbook-guide-title-${chapter.moduleId}`}
    >
      <div className="playbook-section__heading-row">
        <h3 className="playbook-section__title" id={`playbook-guide-title-${chapter.moduleId}`}>
          Leitura rápida
        </h3>
        <SectionLinkActions
          label={`Leitura rápida · ${chapter.title}`}
          href={hrefFor(`playbook-guide-${chapter.moduleId}`)}
        />
      </div>
      <div className="playbook-reading-guide">
        <article className="playbook-reading-guide__item">
          <h4>Objetivo</h4>
          <p>{chapter.subtitle}</p>
        </article>
        <article className="playbook-reading-guide__item">
          <h4>Exemplo</h4>
          <p>{firstTrap?.trapTitle ?? chapter.productionSnippet.description}</p>
          <AccessibleCodeBlock codeText={example} label={`Exemplo do capítulo ${chapter.title}`}>
            <pre tabIndex={0} aria-label={`Exemplo do capítulo ${chapter.title}`}><code>{example}</code></pre>
          </AccessibleCodeBlock>
        </article>
        <article className="playbook-reading-guide__item">
          <h4>Comando</h4>
          <p>{chapter.goldenRules[0] ?? chapter.productionSnippet.description}</p>
        </article>
        <article className="playbook-reading-guide__item">
          <h4>Resultado esperado</h4>
          <p>{expectedResult}</p>
        </article>
      </div>
    </section>
  );
}

export default function PlaybookView() {
  const { hash, pathname } = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const urlQuery = searchParams.get("q") ?? "";
  const [queryInput, setQueryInput] = useState(urlQuery);
  const query = queryInput;
  const rawSelectedModuleId = searchParams.get("modulo");
  const searchInputRef = useRef<HTMLInputElement>(null);
  const isComposingRef = useRef(false);
  const shouldScrollSelectedModuleRef = useRef(Boolean(rawSelectedModuleId));

  useEffect(() => {
    if (document.activeElement !== searchInputRef.current && urlQuery !== queryInput) {
      setQueryInput(urlQuery);
    }
  }, [queryInput, urlQuery]);
  useEffect(() => {
    if (!hash) return;

    const targetId = decodeURIComponent(hash.slice(1));
    const target = document.getElementById(targetId);
    if (target) {
      const collapsedDetails = target.closest("details");
      if (collapsedDetails) collapsedDetails.open = true;
      window.requestAnimationFrame(() => target.scrollIntoView({ block: "start" }));
      return;
    }

    const chapter = PLAYBOOK_CHAPTERS.find(
      (item) =>
        targetId === `playbook-chapter-${item.moduleId}` ||
        targetId.startsWith(`playbook-section-${item.moduleId}-`) ||
        targetId === `playbook-guide-${item.moduleId}` ||
        targetId.startsWith(`playbook-trap-${item.moduleId}-`),
    );
    if (chapter && rawSelectedModuleId !== chapter.moduleId) {
      const next = new URLSearchParams(searchParams);
      next.set("modulo", chapter.moduleId);
      setSearchParams(next, { replace: true });
    } else if (targetId.startsWith(`${GATEWAY_PLAYBOOK_CHAPTER.id}-`)) {
      const details = document.getElementById(GATEWAY_PLAYBOOK_CHAPTER.id);
      if (details instanceof HTMLDetailsElement) details.open = true;
      window.requestAnimationFrame(() => details?.scrollIntoView({ block: "start" }));
    }
  }, [hash, pathname, rawSelectedModuleId, searchParams, setSearchParams]);
  const revision = useProgressRevision();
  const { chapters, unlockedCount, totalChapters } = useMemo(
    () => {
      void revision;
      return getPlaybookChaptersWithStatus();
    },
    [revision],
  );
  const selectedModuleId = useMemo(
    () => chapters.find((chapter) => chapter.moduleId === rawSelectedModuleId && chapter.unlocked)?.moduleId ?? null,
    [chapters, rawSelectedModuleId],
  );

  const filteredChapters = useMemo(() => {
    const normalizedQuery = normalizeSearch(query);
    if (!normalizedQuery) return chapters;
    return chapters.filter((chapter) => matchesPlaybookChapterQuery(chapter, query));
  }, [chapters, query]);
  const targetVisibleIndex = filteredChapters.findIndex((chapter) => chapter.moduleId === rawSelectedModuleId);
  const requestedLimit = Number.parseInt(searchParams.get("limite") ?? "", 10);
  const visibleCount = Math.max(
    PLAYBOOK_PAGE_SIZE,
    Number.isSafeInteger(requestedLimit) && requestedLimit > 0
      ? requestedLimit
      : PLAYBOOK_PAGE_SIZE,
    targetVisibleIndex + 1,
  );
  const visibleChapters = filteredChapters.slice(0, visibleCount);

  useEffect(() => {
    if (!rawSelectedModuleId || !shouldScrollSelectedModuleRef.current) {
      return;
    }
    if (document.activeElement === searchInputRef.current) {
      return;
    }
    shouldScrollSelectedModuleRef.current = false;
    window.requestAnimationFrame(() => {
      document.getElementById(`playbook-chapter-${rawSelectedModuleId}`)?.scrollIntoView({ block: "start" });
    });
  }, [rawSelectedModuleId]);

  function updateSearchParams(update: (params: URLSearchParams) => void, replace = true) {
    const next = new URLSearchParams(searchParams);
    update(next);
    setSearchParams(next, { replace });
  }
  function syncQueryParam(value: string) {
    updateSearchParams((next) => {
      if (value) next.set("q", value);
      else next.delete("q");
      next.delete("limite");
    });
  }
  function changeQuery(value: string) {
    shouldScrollSelectedModuleRef.current = false;
    setQueryInput(value);
    if (!isComposingRef.current) {
      syncQueryParam(value);
    }
  }
  function sectionHref(id: string, moduleId?: string): string {
    const next = new URLSearchParams(searchParams);
    if (moduleId) next.set("modulo", moduleId);
    const search = next.toString();
    return `${pathname}${search ? `?${search}` : ""}#${id}`;
  }
  function toggleChapter(moduleId: string, scrollIntoView = false) {
    shouldScrollSelectedModuleRef.current = scrollIntoView && searchParams.get("modulo") !== moduleId;
    updateSearchParams((next) => {
      if (next.get("modulo") === moduleId) next.delete("modulo");
      else next.set("modulo", moduleId);
    }, false);
  }
  function showMoreChapters() {
    updateSearchParams((next) => {
      next.set("limite", String(Math.min(filteredChapters.length, visibleCount + PLAYBOOK_PAGE_SIZE)));
    });
  }

  const overallPercent =
    totalChapters === 0 ? 0 : Math.round((unlockedCount / totalChapters) * 100);

  return (
    <div className="playbook-page">
      <Breadcrumb items={[{ label: "Início", to: paths.home }, { label: "Playbook Técnico", to: paths.playbook }]} />

      <header className="playbook-hero">
        <div className="playbook-hero__top">
          <div className="playbook-hero__title-block">
            <span className="eyebrow" style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
              <BookOpenCheck size={14} aria-hidden="true" />
              Guia Executivo de Engenharia · Arquitetura Java
            </span>
            <h1 className="page-title" style={{ marginTop: "6px", marginBottom: "8px" }}>
              Playbook Corporativo de Arquitetura
            </h1>
            <p className="page-subtitle" style={{ marginBottom: 0 }}>
              Padrões de produção, regras de ouro, anti-patterns de Code Review e templates prontos
              desbloqueados conforme você avança pelos módulos da trilha, além da referência de Gateway sempre disponível.
            </p>
          </div>

          <div className="playbook-hero__counter">
            <span className="playbook-hero__counter-badge">
              <Sparkles size={15} strokeWidth={2} aria-hidden="true" />
              {unlockedCount} / {totalChapters} capítulos desbloqueados
            </span>
            <span className="playbook-hero__counter-sub">
              {overallPercent}% do manual liberado na sua conta
            </span>
            <ProgressBar
              value={overallPercent}
              label={`Capítulos desbloqueados: ${unlockedCount} de ${totalChapters}`}
            />
          </div>
          <Card>
            <details className="playbook-reference" id={GATEWAY_PLAYBOOK_CHAPTER.id}>
              <summary className="playbook-chapter__header">
                <span className="playbook-chapter__module-tag">Referência · Governança de APIs</span>
                <h2 className="card-title playbook-chapter__title">{GATEWAY_PLAYBOOK_CHAPTER.title}</h2>
                <span className="playbook-chapter__subtitle">Checklist didático para corrigir solicitações antes de reenviar à homologação.</span>
              </summary>
              <div className="playbook-chapter__body">
                <SectionLinkActions
                  label="Referência · Governança de APIs"
                  href={sectionHref(GATEWAY_PLAYBOOK_CHAPTER.id)}
                />
                <section
                  className="playbook-section"
                  id="playbook-section-gateway-governanca-regras"
                  aria-labelledby="playbook-gateway-rules-title"
                >
                  <div className="playbook-section__heading-row">
                    <h3 className="playbook-section__title" id="playbook-gateway-rules-title">
                      Regras de configuração e segurança
                    </h3>
                    <SectionLinkActions
                      label="Regras de configuração e segurança"
                      href={sectionHref("playbook-section-gateway-governanca-regras")}
                    />
                  </div>
                  <ul className="playbook-rules">
                    <li><GlossaryHighlighter text="Use nome em kebab-case com prefixo de domínio e documente propósito e squad responsável." /></li>
                    <li><GlossaryHighlighter text="Configure upstream interno .svc.cluster.local, timeout de até 5000 ms (recomendado até 3000 ms) e no máximo dois retries." /></li>
                    <li><GlossaryHighlighter text="Cadastre consumidores e cota positiva; valide autenticação segura e escopos mínimos no formato acao:recurso." /></li>
                    <li><GlossaryHighlighter text="Revise escopo e visibilidade, obtenha aprovação de segurança para exposição pública e teste o contrato antes de reenviar." /></li>
                  </ul>
                  <Link to={paths.apiGovernance} className="playbook-chapter__area-link">Abrir a Auditoria de APIs →</Link>
                </section>
                <section
                  className="playbook-section playbook-reading-guide-section"
                  id="playbook-guide-gateway-governanca"
                  aria-labelledby="playbook-gateway-guide-title"
                >
                  <div className="playbook-section__heading-row">
                    <h3 className="playbook-section__title" id="playbook-gateway-guide-title">
                      Leitura rápida
                    </h3>
                    <SectionLinkActions
                      label="Leitura rápida · Governança de APIs"
                      href={sectionHref("playbook-guide-gateway-governanca")}
                    />
                  </div>
                  <div className="playbook-reading-guide">
                    <article className="playbook-reading-guide__item">
                      <h4>Objetivo</h4>
                      <p>Corrigir configuração, segurança e contrato antes de reenviar uma solicitação de API à homologação.</p>
                    </article>
                    <article className="playbook-reading-guide__item">
                      <h4>Exemplo</h4>
                      <p>Upstream interno com timeout recomendado de até 3000 ms e no máximo dois retries.</p>
                    </article>
                    <article className="playbook-reading-guide__item">
                      <h4>Comando</h4>
                      <p>Revise consumidores, cotas, autenticação, escopos e exposição pública no contrato.</p>
                    </article>
                    <article className="playbook-reading-guide__item">
                      <h4>Resultado esperado</h4>
                      <p>Solicitação pronta para nova auditoria, com os requisitos de segurança e contrato verificados.</p>
                    </article>
                  </div>
                </section>
              </div>
            </details>
          </Card>
        </div>
      </header>

      <section className="playbook-index" aria-label="Busca e índice do Playbook">
        <label className="playbook-index__search">
          <span className="visually-hidden">Buscar módulo do Playbook</span>
          <input
            ref={searchInputRef}
            type="search"
            value={query}
            onCompositionStart={() => {
              isComposingRef.current = true;
            }}
            onCompositionEnd={(event) => {
              isComposingRef.current = false;
              syncQueryParam(event.currentTarget.value);
            }}
            onChange={(event) => changeQuery(event.target.value)}
            placeholder="Buscar módulo..."
          />
        </label>
        <nav className="playbook-index__links" aria-label="Índice de capítulos">
          <button
            type="button"
            onClick={() => {
              const details = document.getElementById(GATEWAY_PLAYBOOK_CHAPTER.id);
              if (details instanceof HTMLDetailsElement) details.open = true;
              details?.scrollIntoView({ block: "start" });
            }}
          >
            Referência · Governança de APIs
          </button>
          {visibleChapters.map((chapter) => (
            <button key={chapter.moduleId} type="button" onClick={() => toggleChapter(chapter.moduleId, true)}>
              {chapter.badgeLabel}: {chapter.title}
            </button>
          ))}
        </nav>
        {filteredChapters.length === 0 && <p className="playbook-index__empty" role="status">Nenhum capítulo corresponde à busca.</p>}
        {visibleChapters.length < filteredChapters.length && (
          <Button type="button" variant="neutral" subtle onClick={showMoreChapters}>Mostrar mais capítulos</Button>
        )}
      </section>

      <div className="playbook-chapters">
        {visibleChapters.map((chapter) => {
          const isExpanded = selectedModuleId === chapter.moduleId;

          const codeLines = chapter.productionSnippet.code.trim().split("\n");

          return (
            <Card key={chapter.moduleId}>
              <article
                id={`playbook-chapter-${chapter.moduleId}`}
                className={`playbook-chapter${
                  chapter.unlocked ? " playbook-chapter--unlocked" : " playbook-chapter--locked"
                }`}
              >
                <div className="playbook-chapter__header">
                  <div className="playbook-chapter__meta">
                    <div className="playbook-chapter__badges">
                      <span className="playbook-chapter__module-tag">{chapter.badgeLabel}</span>
                      {chapter.unlocked ? (
                        <span className="playbook-chapter__status playbook-chapter__status--unlocked">
                          <CheckCircle2 size={13} strokeWidth={2} aria-hidden="true" />
                          Desbloqueado ({chapter.completedLessons}/{chapter.totalLessons} aulas ·{" "}
                          {chapter.progressPercent}%)
                        </span>
                      ) : (
                        <span className="playbook-chapter__status playbook-chapter__status--locked">
                          <Lock size={13} strokeWidth={2} aria-hidden="true" />
                          Bloqueado ({chapter.completedLessons}/{chapter.totalLessons} aulas)
                        </span>
                      )}
                    </div>

                    <h2 className="card-title playbook-chapter__title">{chapter.title}</h2>
                    <p className="playbook-chapter__subtitle"><GlossaryHighlighter text={chapter.subtitle} /></p>
                  </div>

                  <div className="playbook-chapter__header-actions">
                    <SectionLinkActions
                      label={`Capítulo ${chapter.title}`}
                      href={sectionHref(`playbook-chapter-${chapter.moduleId}`, chapter.moduleId)}
                    />
                    {chapter.unlocked ? (
                      <Button
                        type="button"
                        variant="neutral"
                        size="sm"
                        aria-expanded={isExpanded}
                        aria-controls={`playbook-content-${chapter.moduleId}`}
                        onClick={() => toggleChapter(chapter.moduleId)}
                      >
                        {isExpanded ? (
                          <>
                            <ChevronUp size={15} aria-hidden="true" />
                            Recolher capítulo
                          </>
                        ) : (
                          <>
                            <ChevronDown size={15} aria-hidden="true" />
                            Expandir capítulo
                          </>
                        )}
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        variant="neutral"
                        size="sm"
                        disabled
                        title="Conclua ao menos 1 aula deste módulo na trilha para liberar o capítulo"
                      >
                        <Lock size={14} aria-hidden="true" />
                        Capítulo bloqueado
                      </Button>
                    )}
                  </div>
                </div>

                {!chapter.unlocked && (
                  <div className="playbook-chapter__locked-notice" role="status">
                    <p>
                      Conclua ao menos 1 aula deste módulo na trilha para desbloquear as regras de ouro, armadilhas e templates deste capítulo.
                    </p>
                    <Link
                      to={paths.knowledgeArea(chapter.moduleId)}
                      className="playbook-chapter__area-link"
                    >
                      Estudar módulo {chapter.badgeLabel} →
                    </Link>
                  </div>
                )}

                {isExpanded && (
                  <div className="playbook-chapter__body" id={`playbook-content-${chapter.moduleId}`}>
                    <PlaybookReadingGuide
                      chapter={chapter}
                      hrefFor={(id) => sectionHref(id, chapter.moduleId)}
                    />
                    <section
                      className="playbook-section"
                      id={`playbook-section-${chapter.moduleId}-traps`}
                      aria-label="Armadilhas Comuns e Como Escapar Delas"
                    >
                      <div className="playbook-section__heading-row">
                        <h3 className="playbook-section__title">
                          <Flame size={16} aria-hidden="true" />
                          Armadilhas Comuns & Como Escapar Delas
                        </h3>
                        <SectionLinkActions
                          label={`Armadilhas · ${chapter.title}`}
                          href={sectionHref(`playbook-section-${chapter.moduleId}-traps`, chapter.moduleId)}
                        />
                      </div>
                      <p className="playbook-section__desc">
                        O que todo iniciante costuma digitar por intuição, o impacto real na operação
                        e a regra prática usada pelo time sênior.
                      </p>

                      <div className="playbook-traps-list">
                        {chapter.commonTraps.map((trap) => (
                          <div
                            key={trap.trapTitle}
                            id={`playbook-trap-${chapter.moduleId}-${slug(trap.trapTitle)}`}
                            className="playbook-trap-card"
                          >
                            <div className="playbook-trap-card__header">
                              <span className="playbook-trap-card__badge">
                                <AlertTriangle size={13} strokeWidth={2.2} aria-hidden="true" />
                                 Armadilha de Iniciante
                              </span>
                              <span className="playbook-trap-card__severity">
                                Risco em Produção
                              </span>
                              <SectionLinkActions
                                label={trap.trapTitle}
                                href={sectionHref(
                                  `playbook-trap-${chapter.moduleId}-${slug(trap.trapTitle)}`,
                                  chapter.moduleId,
                                )}
                              />
                            </div>

                            <h4 className="playbook-trap-card__title">{trap.trapTitle}</h4>

                            {trap.analogy && (
                              <p className="playbook-trap-card__analogy">
                                <strong>Analogia do dia a dia:</strong> <GlossaryHighlighter text={trap.analogy} />
                              </p>
                            )}

                            <p className="playbook-trap-card__what-happens">
                              <strong>Por que dá ruim em produção:</strong> <GlossaryHighlighter text={trap.whatHappens} />
                            </p>

                            <div className="playbook-diff-grid">
                              <div className="playbook-diff-pane playbook-diff-pane--bad">
                                <div className="playbook-diff-pane__head">
                                  <span>✗ O que o aprendiz faz</span>
                                </div>
                                <AccessibleCodeBlock codeText={trap.badExample} label="Exemplo de código incorreto">
                                  <pre className="playbook-diff-pane__code" tabIndex={0} aria-label="Exemplo de código incorreto">
                                    <code>{trap.badExample}</code>
                                  </pre>
                                </AccessibleCodeBlock>
                              </div>

                              <div className="playbook-diff-pane playbook-diff-pane--good">
                                <div className="playbook-diff-pane__head">
                                  <span>✓ Como o time sênior recomenda</span>
                                </div>
                                <AccessibleCodeBlock codeText={trap.goodExample} label="Exemplo de código recomendado">
                                  <pre className="playbook-diff-pane__code" tabIndex={0} aria-label="Exemplo de código recomendado">
                                    <code>{trap.goodExample}</code>
                                  </pre>
                                </AccessibleCodeBlock>
                              </div>
                            </div>

                            <div className="playbook-solution-box">
                              <div className="playbook-solution-box__head">
                                <Lightbulb size={15} strokeWidth={2.1} aria-hidden="true" />
                                <strong>Dica Prática de Ouro (Como o time sênior resolve)</strong>
                              </div>
                              <p className="playbook-solution-box__text"><GlossaryHighlighter text={trap.howToAvoid} /></p>
                              <MeetingBridgeButton label="Dúvida de 1:1" buildDraft={() => buildTrapDraft(trap)} />
                            </div>
                          </div>
                        ))}
                      </div>
                    </section>

                    <section
                      className="playbook-section"
                      id={`playbook-section-${chapter.moduleId}-rules`}
                      aria-label="Regras de Ouro de Arquitetura"
                    >
                      <div className="playbook-section__heading-row">
                        <h3 className="playbook-section__title">
                          <ShieldCheck size={16} aria-hidden="true" />
                          Regras de Ouro Rápidas do Módulo
                        </h3>
                        <SectionLinkActions
                          label={`Regras de ouro · ${chapter.title}`}
                          href={sectionHref(`playbook-section-${chapter.moduleId}-rules`, chapter.moduleId)}
                        />
                      </div>
                      <ul className="playbook-rules">
                        {chapter.goldenRules.map((rule) => (
                          <li key={rule} className="playbook-rules__item">
                            <span className="playbook-rules__bullet" aria-hidden="true">
                              ✓
                            </span>
                            <span><GlossaryHighlighter text={rule} /></span>
                          </li>
                        ))}
                      </ul>
                    </section>

                    <section
                      className="playbook-section"
                      id={`playbook-section-${chapter.moduleId}-snippet`}
                      aria-label="Snippet Pronto para Produção"
                    >
                      <div className="playbook-snippet-head">
                        <div>
                          <h3 className="playbook-section__title">
                            <FileCode2 size={16} aria-hidden="true" />
                            Blueprint de Produção · {chapter.productionSnippet.fileName}
                          </h3>
                          <p className="playbook-section__desc">
                            <GlossaryHighlighter text={chapter.productionSnippet.description} />
                          </p>
                        </div>
                        <SectionLinkActions
                          label={`Snippet de produção · ${chapter.title}`}
                          href={sectionHref(`playbook-section-${chapter.moduleId}-snippet`, chapter.moduleId)}
                        />
                      </div>

                      <div className="lesson-challenge__code-window">
                        <div className="lesson-challenge__code-topbar">
                          <div className="lesson-challenge__window-dots" aria-hidden="true">
                            <span className="dot dot--red" />
                            <span className="dot dot--yellow" />
                            <span className="dot dot--green" />
                          </div>
                          <span className="lesson-challenge__file-path">
                            {chapter.productionSnippet.fileName}
                          </span>
                          <span className="lesson-challenge__lang-tag">Java 21</span>
                        </div>

                        <AccessibleCodeBlock
                          codeText={chapter.productionSnippet.code.trim()}
                          label={`Snippet de produção ${chapter.productionSnippet.fileName}`}
                        >
                          <div className="lesson-challenge__code-body" role="region" aria-label={`Snippet de produção ${chapter.productionSnippet.fileName}`} tabIndex={0}>
                            <pre className="lesson-challenge__code-pre" tabIndex={0} aria-label="Trecho de código recomendado para produção">
                              {codeLines.map((line, idx) => (
                                <span
                                  key={`${chapter.moduleId}-ln-${idx + 1}`}
                                  className="lesson-challenge__code-line"
                                >
                                  <span className="lesson-challenge__line-num" aria-hidden="true">
                                    {idx + 1}
                                  </span>
                                  <code className="lesson-challenge__line-code">{line || " "}</code>
                                </span>
                              ))}
                            </pre>
                          </div>
                        </AccessibleCodeBlock>
                      </div>

                      <div className="playbook-chapter__footer">
                        <Link
                          to={paths.knowledgeArea(chapter.moduleId)}
                          className="playbook-chapter__area-link"
                        >
                          Ir para as aulas do módulo {chapter.badgeLabel} →
                        </Link>
                      </div>
                    </section>
                  </div>
                )}
              </article>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
