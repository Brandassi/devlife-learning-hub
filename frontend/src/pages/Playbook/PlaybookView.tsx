import {
  AlertTriangle,
  BookOpenCheck,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileCode2,
  Flame,
  Lightbulb,
  Lock,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { useEffect, useMemo } from "react";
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
import { GATEWAY_PLAYBOOK_CHAPTER, getPlaybookChaptersWithStatus } from "../../services/architecturePlaybookService";
import { buildTrapDraft } from "../../services/studyNotesBridge";

const PLAYBOOK_PAGE_SIZE = 4;

function normalizeSearch(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("pt-BR")
    .trim();
}

export default function PlaybookView() {
  const { hash } = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const query = searchParams.get("q") ?? "";
  const selectedModuleId = searchParams.get("modulo");
  useEffect(() => {
    if (hash === `#${GATEWAY_PLAYBOOK_CHAPTER.id}`) document.getElementById(GATEWAY_PLAYBOOK_CHAPTER.id)?.scrollIntoView();
  }, [hash]);
  const revision = useProgressRevision();
  const { chapters, unlockedCount, totalChapters } = useMemo(
    () => {
      void revision;
      return getPlaybookChaptersWithStatus();
    },
    [revision],
  );

  const filteredChapters = useMemo(() => {
    const normalizedQuery = normalizeSearch(query);
    if (!normalizedQuery) return chapters;
    return chapters.filter((chapter) =>
      normalizeSearch(`${chapter.title} ${chapter.subtitle} ${chapter.badgeLabel} ${chapter.moduleId}`)
        .includes(normalizedQuery),
    );
  }, [chapters, query]);
  const selectedIndex = filteredChapters.findIndex((chapter) => chapter.moduleId === selectedModuleId);
  const requestedLimit = Number.parseInt(searchParams.get("limite") ?? "", 10);
  const visibleCount = Math.max(
    PLAYBOOK_PAGE_SIZE,
    Number.isSafeInteger(requestedLimit) && requestedLimit > 0
      ? requestedLimit
      : PLAYBOOK_PAGE_SIZE,
    selectedIndex + 1,
  );
  const visibleChapters = filteredChapters.slice(0, visibleCount);

  useEffect(() => {
    if (selectedModuleId) {
      document.getElementById(`playbook-chapter-${selectedModuleId}`)?.scrollIntoView({ block: "start" });
    }
  }, [selectedModuleId]);

  function updateSearchParams(update: (params: URLSearchParams) => void, replace = true) {
    const next = new URLSearchParams(searchParams);
    update(next);
    setSearchParams(next, { replace });
  }
  function changeQuery(value: string) {
    const normalizedQuery = normalizeSearch(value);
    const firstMatch = normalizedQuery
      ? chapters.find((chapter) =>
        normalizeSearch(`${chapter.title} ${chapter.subtitle} ${chapter.badgeLabel} ${chapter.moduleId}`)
          .includes(normalizedQuery),
      )
      : undefined;
    updateSearchParams((next) => {
      if (value) next.set("q", value);
      else next.delete("q");
      if (firstMatch) next.set("modulo", firstMatch.moduleId);
      else next.delete("modulo");
      next.delete("limite");
    });
  }
  function toggleChapter(moduleId: string) {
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
                <section className="playbook-section">
                  <h3 className="playbook-section__title">Regras de configuração e segurança</h3>
                  <ul className="playbook-rules">
                    <li><GlossaryHighlighter text="Use nome em kebab-case com prefixo de domínio e documente propósito e squad responsável." /></li>
                    <li><GlossaryHighlighter text="Configure upstream interno .svc.cluster.local, timeout de até 5000 ms (recomendado até 3000 ms) e no máximo dois retries." /></li>
                    <li><GlossaryHighlighter text="Cadastre consumidores e cota positiva; valide autenticação segura e escopos mínimos no formato acao:recurso." /></li>
                    <li><GlossaryHighlighter text="Revise escopo e visibilidade, obtenha aprovação de segurança para exposição pública e teste o contrato antes de reenviar." /></li>
                  </ul>
                  <Link to={paths.apiGovernance} className="playbook-chapter__area-link">Abrir o Estúdio e a Fila de Governança →</Link>
                </section>
              </div>
            </details>
          </Card>
        </div>
      </header>

      <section className="playbook-index" aria-label="Busca e índice do Playbook">
        <label className="playbook-index__search">
          <span className="visually-hidden">Buscar módulo do Playbook</span>
          <input type="search" value={query} onChange={(event) => changeQuery(event.target.value)} placeholder="Buscar módulo..." />
        </label>
        <nav className="playbook-index__links" aria-label="Índice de capítulos">
          <button type="button" onClick={() => document.getElementById(GATEWAY_PLAYBOOK_CHAPTER.id)?.scrollIntoView({ block: "start" })}>
            Referência · Governança de APIs
          </button>
          {visibleChapters.map((chapter) => (
            <button key={chapter.moduleId} type="button" onClick={() => toggleChapter(chapter.moduleId)}>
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
                          Em Progresso ({chapter.completedLessons}/{chapter.totalLessons} aulas)
                        </span>
                      )}
                    </div>

                    <h2 className="card-title playbook-chapter__title">{chapter.title}</h2>
                    <p className="playbook-chapter__subtitle"><GlossaryHighlighter text={chapter.subtitle} /></p>
                  </div>

                  <div className="playbook-chapter__header-actions">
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
                  </div>
                </div>

                {isExpanded && (
                  <div className="playbook-chapter__body" id={`playbook-content-${chapter.moduleId}`}>
                    <section
                      className="playbook-section"
                      aria-label="Armadilhas Comuns e Como Escapar Delas"
                    >
                      <h3 className="playbook-section__title">
                        <Flame size={16} aria-hidden="true" />
                        Armadilhas Comuns & Como Escapar Delas
                      </h3>
                      <p className="playbook-section__desc">
                        O que todo iniciante costuma digitar por intuição, o impacto real na operação
                        e a regra prática usada pelo time sênior.
                      </p>

                      <div className="playbook-traps-list">
                        {chapter.commonTraps.map((trap) => (
                          <div key={trap.trapTitle} className="playbook-trap-card">
                            <div className="playbook-trap-card__header">
                              <span className="playbook-trap-card__badge">
                                <AlertTriangle size={13} strokeWidth={2.2} aria-hidden="true" />
                                 Armadilha de Iniciante
                              </span>
                              <span className="playbook-trap-card__severity">
                                Risco em Produção
                              </span>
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

                    <section className="playbook-section" aria-label="Regras de Ouro de Arquitetura">
                      <h3 className="playbook-section__title">
                        <ShieldCheck size={16} aria-hidden="true" />
                        Regras de Ouro Rápidas do Módulo
                      </h3>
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

                    <section className="playbook-section" aria-label="Snippet Pronto para Produção">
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
                            <div className="lesson-challenge__gutter" aria-hidden="true">
                              {codeLines.map((_, idx) => (
                                <span
                                  key={`${chapter.moduleId}-ln-${idx + 1}`}
                                  className="lesson-challenge__line-num"
                                >
                                  {idx + 1}
                                </span>
                              ))}
                            </div>
                            <AccessibleCodeBlock codeText={chapter.productionSnippet.code.trim()} label="Trecho de código recomendado para produção">
                              <pre className="lesson-challenge__code-pre" tabIndex={0} aria-label="Trecho de código recomendado para produção">
                                <code>{chapter.productionSnippet.code.trim()}</code>
                              </pre>
                            </AccessibleCodeBlock>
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
