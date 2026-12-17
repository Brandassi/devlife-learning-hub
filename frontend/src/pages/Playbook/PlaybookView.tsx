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
  Lock,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import GlossaryHighlighter from "../../components/glossary/GlossaryHighlighter";
import MeetingBridgeButton from "../../components/mentorship/MeetingBridgeButton";
import Breadcrumb from "../../components/ui/Breadcrumb";
import Button from "../../components/ui/Button";
import Card from "../../components/ui/Card";
import ProgressBar from "../../components/ui/ProgressBar";
import { useProgressRevision } from "../../hooks/useProgressRevision";
import { paths } from "../../routes";
import { GATEWAY_PLAYBOOK_CHAPTER, getPlaybookChaptersWithStatus } from "../../services/architecturePlaybookService";
import { buildTrapDraft } from "../../services/studyNotesBridge";

export default function PlaybookView() {
  const { hash } = useLocation();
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

  const [expandedModules, setExpandedModules] = useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = {};
    const firstUnlocked = chapters.find((c) => c.unlocked) ?? chapters[0];
    if (firstUnlocked) {
      initial[firstUnlocked.moduleId] = true;
    }
    return initial;
  });
  const [copiedId, setCopiedId] = useState<string | null>(null);

  function toggleChapter(moduleId: string) {
    setExpandedModules((prev) => ({
      ...prev,
      [moduleId]: !prev[moduleId],
    }));
  }

  async function handleCopyCode(snippetId: string, code: string) {
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(code);
      }
    } catch {
      // Fallback caso clipboard não esteja disponível
    }
    setCopiedId(snippetId);
    window.setTimeout(() => {
      setCopiedId((current) => (current === snippetId ? null : current));
    }, 2200);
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
            <article className="playbook-chapter playbook-chapter--unlocked" id={GATEWAY_PLAYBOOK_CHAPTER.id}>
              <div className="playbook-chapter__header">
                <div className="playbook-chapter__meta">
                  <span className="playbook-chapter__module-tag">Referência · Governança de APIs</span>
                  <h2 className="card-title playbook-chapter__title">{GATEWAY_PLAYBOOK_CHAPTER.title}</h2>
                  <p className="playbook-chapter__subtitle"><GlossaryHighlighter text="Checklist didático para corrigir solicitações antes de reenviar à homologação." /></p>
                </div>
              </div>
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
            </article>
          </Card>
        </div>
      </header>

      <div className="playbook-chapters">
        {chapters.map((chapter) => {
          const isExpanded = Boolean(expandedModules[chapter.moduleId]);
          const snippetKey = `prod-${chapter.moduleId}`;
          const isCopied = copiedId === snippetKey;
          const codeLines = chapter.productionSnippet.code.trim().split("\n");

          return (
            <Card key={chapter.moduleId}>
              <article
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
                  <div className="playbook-chapter__body">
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
                                <pre className="playbook-diff-pane__code" tabIndex={0} aria-label="Exemplo de código incorreto">
                                  <code>{trap.badExample}</code>
                                </pre>
                              </div>

                              <div className="playbook-diff-pane playbook-diff-pane--good">
                                <div className="playbook-diff-pane__head">
                                  <span>✓ Como o time sênior recomenda</span>
                                </div>
                                <pre className="playbook-diff-pane__code" tabIndex={0} aria-label="Exemplo de código recomendado">
                                  <code>{trap.goodExample}</code>
                                </pre>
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

                        <Button
                          type="button"
                          variant={isCopied ? "primary" : "neutral"}
                          size="sm"
                          onClick={() =>
                            void handleCopyCode(snippetKey, chapter.productionSnippet.code)
                          }
                        >
                          {isCopied ? (
                            <>
                              <Check size={14} strokeWidth={2.2} aria-hidden="true" />
                              Copiado!
                            </>
                          ) : (
                            <>
                              <Copy size={14} strokeWidth={1.8} aria-hidden="true" />
                              Copiar snippet
                            </>
                          )}
                        </Button>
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
                          <pre className="lesson-challenge__code-pre">
                            <code>{chapter.productionSnippet.code.trim()}</code>
                          </pre>
                        </div>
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
