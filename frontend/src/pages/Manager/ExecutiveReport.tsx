import { createPortal } from "react-dom";
import type { ExecutiveReportData, ReportSection } from "../../services/reportExportService";

const ALIGNMENT_LABELS: Record<string, string> = {
  NOVO: "Novo",
  CIENTE: "Ciente",
  EM_DISCUSSAO: "Em discussão",
};

function formatDate(iso: string, withTime = false): string {
  return new Date(iso).toLocaleString("pt-BR", withTime ? { dateStyle: "long", timeStyle: "short" } : { dateStyle: "short" });
}

function Unavailable({ section }: { section: ReportSection<unknown> }) {
  return <p className="executive-report__note">{section.note}</p>;
}

// Documento exibido somente na impressão: fica fora da árvore do aplicativo (no body), para que a impressão
// contenha apenas o dossiê e nenhum elemento da interface.
export default function ExecutiveReport({ data }: { data: ExecutiveReportData }) {
  const { collaborator, trail, studyTime, playbook, incidents, governance, feedback } = data;

  return createPortal(
    <div className="executive-report-root">
      <article className="executive-report" aria-label="Relatório Executivo de Evolução Técnica">
        <header className="executive-report__header">
          <p className="executive-report__brand">DevLife · Capacitação Técnica</p>
          <h1>Relatório Executivo de Evolução Técnica</h1>
          <p className="executive-report__subtitle">Dossiê de acompanhamento 1:1</p>
          <dl className="executive-report__identity">
            <div><dt>Colaborador</dt><dd>{collaborator.name}</dd></div>
            <div><dt>Cargo</dt><dd>{collaborator.jobTitle}</dd></div>
            <div><dt>Departamento</dt><dd>{collaborator.department}</dd></div>
            <div><dt>Trilha ativa</dt><dd>{data.courseTitle}</dd></div>
            {collaborator.email && <div><dt>E-mail</dt><dd>{collaborator.email}</dd></div>}
            <div><dt>Emitido em</dt><dd>{formatDate(data.generatedAt, true)}</dd></div>
          </dl>
        </header>

        <section className="executive-report__block" aria-labelledby="report-trail">
          <h2 id="report-trail">1. Progresso da trilha e tempo de estudo</h2>
          <ul className="executive-report__kpis">
            <li><strong>{trail.progressPercent.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%</strong><span>Conclusão da trilha</span></li>
            <li><strong>{trail.completedLessons} / {trail.totalLessons}</strong><span>Aulas concluídas</span></li>
            <li><strong>{trail.completedModules} / {trail.totalModules}</strong><span>Módulos concluídos</span></li>
            <li>
              <strong>{studyTime.data ? studyTime.data.label : "Indisponível"}</strong>
              <span>Tempo líquido de estudo</span>
            </li>
            <li><strong>{trail.exerciseMasteryPercent.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%</strong><span>Assertividade em Code Review</span></li>
          </ul>
          {!studyTime.available && <Unavailable section={studyTime} />}
          <table className="executive-report__table">
            <thead><tr><th>Módulo</th><th>Aulas</th><th>Conclusão</th></tr></thead>
            <tbody>
              {trail.modules.map((module) => (
                <tr key={module.id}>
                  <td>{module.title}</td>
                  <td>{module.completed} / {module.total}</td>
                  <td>{module.percent}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section className="executive-report__block" aria-labelledby="report-playbook">
          <h2 id="report-playbook">2. Playbook Técnico</h2>
          <p>
            <strong>{playbook.unlockedCount} de {playbook.totalChapters}</strong> capítulos disponíveis. O capítulo de
            Gateway é aberto a todos; <strong>{playbook.completedCount}</strong> dos demais têm o módulo da trilha concluído.
          </p>
        </section>

        <section className="executive-report__block" aria-labelledby="report-incidents">
          <h2 id="report-incidents">3. War Room Lab — Chamados de produção</h2>
          {incidents.data ? (
            <>
              <p>
                <strong>{incidents.data.resolvedCount} de {incidents.data.totalCount}</strong> incidentes mitigados.
                Sequência de dias resolvidos: <strong>{incidents.data.streak}</strong>.
              </p>
              <p>Assertividade nas primeiras tentativas conhecidas: <strong>{incidents.data.firstAttemptAccuracyPercent === null ? "Sem dados" : `${incidents.data.firstAttemptAccuracyPercent}%`}</strong>.</p>
              {incidents.note && <p className="executive-report__note">{incidents.note}</p>}
            </>
          ) : (
            <Unavailable section={incidents} />
          )}
        </section>

        <section className="executive-report__block" aria-labelledby="report-governance">
          <h2 id="report-governance">4. Maturidade em Governança de APIs</h2>
          {governance.data ? (
            <ul className="executive-report__kpis">
              <li><strong>{governance.data.inboxResolved} de {governance.data.inboxTotal}</strong><span>Solicitações homologadas no Inbox</span></li>
              <li><strong>{governance.data.auditedContracts} de {governance.data.totalContracts}</strong><span>Contratos OpenAPI auditados</span></li>
              <li>
                <strong>{governance.data.accuracyPercent === null ? "Sem decisões" : `${governance.data.accuracyPercent}%`}</strong>
                <span>Assertividade nas decisões</span>
              </li>
            </ul>
          ) : (
            <Unavailable section={governance} />
          )}
          {governance.data && <ul className="executive-report__kpis">
            <li><strong>Auditor de Contratos OpenAPI</strong><span>{governance.data.auditedContracts}/{governance.data.totalContracts} auditados · assertividade {governance.data.auditAccuracyPercent === null ? "sem dados" : `${governance.data.auditAccuracyPercent}%`} · linter {governance.data.activities ? `${governance.data.activities.lintedCount}/${governance.data.totalContracts}` : "indisponível"}</span></li>
            <li><strong>Homologador de Gateway</strong><span>{governance.data.inboxResolved}/{governance.data.inboxTotal} resolvidas · {governance.data.activities ? `${governance.data.activities.reportsCount} pareceres emitidos` : "pareceres indisponíveis"}</span></li>
            <li><strong>Engenheiro de Resiliência</strong><span>{governance.data.activities ? (governance.data.activities.circuit ? "Conquistado: Circuit Breaker ativado" : "Pendente") : "Indisponível"} · módulos {governance.data.activities ? `${governance.data.activities.modulesCompleted}/5` : "indisponíveis"}</span></li>
          </ul>}
        </section>

        <section className="executive-report__block" aria-labelledby="report-feedback">
          <h2 id="report-feedback">5. Mural de Alinhamento Técnico 1:1</h2>
          {feedback.unavailableReason ? (
            <p className="executive-report__note">{feedback.unavailableReason}</p>
          ) : feedback.entries.length === 0 ? (
            <p>Nenhum alinhamento registrado até o momento.</p>
          ) : (
            <>
              <ol className="executive-report__feedback">
                {feedback.entries.map((entry) => (
                  <li key={entry.id}>
                    <strong>{entry.goal}</strong>
                    <span>
                      {formatDate(entry.createdAt)} · {entry.managerName}
                      {entry.sprintTag ? ` · ${entry.sprintTag}` : ""} ·{" "}
                      {entry.studentAckAt ? `Lido em ${formatDate(entry.studentAckAt)}` : "Pendente de leitura"} ·{" "}
                      {ALIGNMENT_LABELS[entry.alignmentStatus] ?? entry.alignmentStatus}
                    </span>
                    {entry.notes && <p>{entry.notes}</p>}
                    {entry.studentReply && <p><em>Resposta do colaborador:</em> {entry.studentReply}</p>}
                  </li>
                ))}
              </ol>
              {feedback.totalCount > feedback.entries.length && (
                <p className="executive-report__note">
                  Exibindo os {feedback.entries.length} alinhamentos mais recentes de {feedback.totalCount}.
                </p>
              )}
            </>
          )}
        </section>

        <footer className="executive-report__signatures">
          <div><span className="executive-report__line" /><p>Assinatura de validação do gestor</p></div>
          <div><span className="executive-report__line" /><p>Ciente do colaborador: {collaborator.name}</p></div>
          <div><span className="executive-report__line" /><p>Data da validação</p></div>
        </footer>
      </article>
    </div>,
    document.body,
  );
}
