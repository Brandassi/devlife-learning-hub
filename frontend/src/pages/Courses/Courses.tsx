import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Cloud,
  Code2,
  Cpu,
  Database,
  Download,
  Layers,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Smartphone,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import { useNavigate } from "react-router-dom";
import CourseConfirmDialog from "../../components/courses/CourseConfirmDialog";
import CourseCreateModal from "../../components/courses/CourseCreateModal";
import Breadcrumb from "../../components/ui/Breadcrumb";
import Button from "../../components/ui/Button";
import Card from "../../components/ui/Card";
import ProgressBar from "../../components/ui/ProgressBar";
import { useActiveCourse } from "../../hooks/useActiveCourse";
import { useProgressRevision } from "../../hooks/useProgressRevision";
import { paths } from "../../routes";
import { toast } from "sonner";
import {
  clearCorruptedCourseStorage,
  deleteCourse,
  exportCourseToJson,
  getCourseEditorSeed,
  getCourses,
  getCourseStorageDiagnostics,
  getDeletedNativeCourses,
  hasUsefulCourseDescription,
  importCourseFromJson,
  isLearningPathAvailable,
  isNativeCourseId,
  restoreAllNativeCourses,
  restoreNativeCourse,
  setActiveCourse,
  subscribeActiveCourse,
} from "../../services/courseService";
import type { Course, CourseCategory, CourseLevel } from "../../types/Course";

const CATEGORY_FILTERS: ReadonlyArray<"ALL" | CourseCategory> = [
  "ALL",
  "Backend",
  "Frontend",
  "DevOps",
  "Arquitetura",
  "Banco de Dados",
  "Mobile",
];

const LEVEL_FILTERS: ReadonlyArray<"ALL" | CourseLevel> = [
  "ALL",
  "Iniciante",
  "Intermediário",
  "Avançado",
];

function normalizeText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("pt-BR")
    .trim();
}

function CourseIcon({ category }: { category: string }) {
  switch (category) {
    case "Frontend":
      return <Layers size={20} strokeWidth={1.8} aria-hidden="true" />;
    case "DevOps":
      return <Cloud size={20} strokeWidth={1.8} aria-hidden="true" />;
    case "Arquitetura":
      return <Cpu size={20} strokeWidth={1.8} aria-hidden="true" />;
    case "Banco de Dados":
      return <Database size={20} strokeWidth={1.8} aria-hidden="true" />;
    case "Mobile":
      return <Smartphone size={20} strokeWidth={1.8} aria-hidden="true" />;
    default:
      return <Code2 size={20} strokeWidth={1.8} aria-hidden="true" />;
  }
}

export default function Courses() {
  useProgressRevision();
  const navigate = useNavigate();
  const activeCourse = useActiveCourse();
  const [catalog, setCatalog] = useState<Course[]>(() => getCourses());
  const [deletedNative, setDeletedNative] = useState<Course[]>(() => getDeletedNativeCourses());
  const [storageIssues, setStorageIssues] = useState(() => getCourseStorageDiagnostics());
  const [createOpen, setCreateOpen] = useState(false);
  const [editingCourse, setEditingCourse] = useState<Course | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<"ALL" | CourseCategory>("ALL");
  const [levelFilter, setLevelFilter] = useState<"ALL" | CourseLevel>("ALL");
  const [confirmState, setConfirmState] = useState<
    | { kind: "delete" | "restore"; course: Course }
    | { kind: "restore-all" }
    | null
  >(null);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const importFileRef = useRef<HTMLInputElement>(null);

  const hasNativeChanges = useMemo(
    () =>
      deletedNative.length > 0 ||
      catalog.some((course) => isNativeCourseId(course.id) && Boolean(course.isCustomized)),
    [catalog, deletedNative.length],
  );

  function refreshCatalog() {
    setCatalog(getCourses());
    setDeletedNative(getDeletedNativeCourses());
    setStorageIssues(getCourseStorageDiagnostics());
  }

  useEffect(() => {
    return subscribeActiveCourse(() => {
      setCatalog(getCourses());
      setDeletedNative(getDeletedNativeCourses());
      setStorageIssues(getCourseStorageDiagnostics());
    });
  }, []);

  const filteredCatalog = useMemo(() => {
    const normalizedQuery = normalizeText(searchQuery);
    return catalog.filter((course) => {
      if (categoryFilter !== "ALL" && course.category !== categoryFilter) {
        return false;
      }
      const effectiveLevel: CourseLevel = course.level ?? "Intermediário";
      if (levelFilter !== "ALL" && effectiveLevel !== levelFilter) {
        return false;
      }
      if (!normalizedQuery) {
        return true;
      }
      const haystack = normalizeText(
        `${course.title} ${course.category} ${effectiveLevel} ${course.description} ${course.slug}`,
      );
      return haystack.includes(normalizedQuery);
    });
  }, [catalog, categoryFilter, levelFilter, searchQuery]);

  const hasActiveFilters =
    Boolean(searchQuery.trim()) || categoryFilter !== "ALL" || levelFilter !== "ALL";

  function clearFilters() {
    setSearchQuery("");
    setCategoryFilter("ALL");
    setLevelFilter("ALL");
    searchInputRef.current?.focus();
  }

  function handleSelectCourse(course: Course) {
    if (!isLearningPathAvailable(course) || !setActiveCourse(course.id)) return;
    navigate(paths.journey);
  }

  function openCourseEditor(course: Course) {
    setEditingCourse(getCourseEditorSeed(course));
    setCreateOpen(true);
  }

  function closeEditor() {
    setCreateOpen(false);
    setEditingCourse(null);
  }

  function confirmDeleteOrRestore() {
    if (!confirmState) return;
    const currentConfirm = confirmState;
    setConfirmState(null);

    if (currentConfirm.kind === "restore-all") {
      try {
        restoreAllNativeCourses();
        refreshCatalog();
        toast.success("Cursos padrão de fábrica restaurados");
      } catch (error) {
        toast.error("Não foi possível restaurar os cursos padrão", {
          description: error instanceof Error ? error.message : "Tente novamente.",
        });
      }
      return;
    }

    const { kind, course } = currentConfirm;

    if (kind === "delete") {
      try {
        deleteCourse(course.id);
        refreshCatalog();
        toast.success("Curso excluído", { description: course.title });
      } catch (error) {
        toast.error("Não foi possível excluir o curso", {
          description: error instanceof Error ? error.message : "Tente novamente.",
        });
      }
      return;
    }

    try {
      const restored = restoreNativeCourse(course.id);
      refreshCatalog();
      toast.success("Curso restaurado ao padrão original", { description: restored.title });
    } catch (error) {
      toast.error("Não foi possível restaurar o curso", {
        description: error instanceof Error ? error.message : "Tente novamente.",
      });
    }
  }

  function handleExportCourse(course: Course) {
    try {
      const json = exportCourseToJson(course);
      const blob = new Blob([json], { type: "application/json;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `${course.slug || course.id}.devlife-course.json`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast.success("Curso exportado em JSON", { description: course.title });
    } catch (error) {
      toast.error("Não foi possível exportar o curso", {
        description: error instanceof Error ? error.message : "Tente novamente.",
      });
    }
  }

  async function handleImportFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file) return;

    try {
      const rawText = await file.text();
      const imported = importCourseFromJson(rawText);
      refreshCatalog();
      toast.success("Curso importado com sucesso", { description: imported.title });
    } catch (error) {
      toast.error("Falha ao importar JSON do curso", {
        description: error instanceof Error ? error.message : "Verifique o formato do arquivo.",
      });
    }
  }

  return (
    <section className="courses-page">
      <Breadcrumb
        items={[
          { label: "Início", to: paths.home },
          { label: "Catálogo de Trilhas", to: paths.courses },
        ]}
      />

      <header className="courses-page__header">
        <div className="courses-page__header-top">
          <div>
            <span className="eyebrow">Catálogo de Formação Devlife</span>
            <h1 className="page-title">Trilhas de Capacitação</h1>
            <p className="page-subtitle">
              Explore, personalize e publique formações técnicas. Todos os cursos permitem edição estruturada e exportação em JSON.
            </p>
          </div>

          <div className="courses-page__header-actions">
            <input
              ref={importFileRef}
              type="file"
              accept=".json,application/json"
              className="visually-hidden"
              aria-label="Selecionar arquivo JSON de curso para importar"
              onChange={(event) => void handleImportFile(event)}
            />
            <Button
              type="button"
              variant="neutral"
              onClick={() => importFileRef.current?.click()}
            >
              <Upload size={16} strokeWidth={1.8} aria-hidden="true" />
              Importar JSON
            </Button>
            <Button
              type="button"
              variant="primary"
              onClick={() => {
                setEditingCourse(null);
                setCreateOpen(true);
              }}
            >
              <Plus size={16} strokeWidth={2} aria-hidden="true" />
              Novo Curso
            </Button>
          </div>
        </div>
      </header>

      {storageIssues.length > 0 && (
        <div className="courses-storage-alert" role="alert">
          <AlertTriangle size={18} aria-hidden="true" />
          <div className="courses-storage-alert__body">
            <strong>Registro local corrompido detectado</strong>
            <p>{storageIssues[0].message}</p>
          </div>
          <Button
            type="button"
            variant="neutral"
            size="sm"
            onClick={() => {
              clearCorruptedCourseStorage();
              refreshCatalog();
              toast.success("Armazenamento de cursos limpo com segurança");
            }}
          >
            Limpar registro corrompido
          </Button>
        </div>
      )}

      <section className="courses-toolbar" aria-label="Busca e filtros do catálogo de trilhas">
        <div className="courses-toolbar__top">
          <div className="courses-search">
            <Search size={17} aria-hidden="true" />
            <label className="visually-hidden" htmlFor="courses-search-input">
              Buscar curso por título, categoria ou descrição
            </label>
            <input
              ref={searchInputRef}
              id="courses-search-input"
              type="search"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder="Buscar trilha por título, tecnologia ou objetivo…"
            />
            {searchQuery && (
              <button
                type="button"
                className="courses-search__clear"
                aria-label="Limpar busca de cursos"
                onClick={() => {
                  setSearchQuery("");
                  searchInputRef.current?.focus();
                }}
              >
                <X size={15} aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="courses-level-filter">
            <label className="visually-hidden" htmlFor="courses-level-select">
              Filtrar por nível
            </label>
            <select
              id="courses-level-select"
              className="field__input field__select courses-level-select"
              value={levelFilter}
              onChange={(event) => setLevelFilter(event.target.value as "ALL" | CourseLevel)}
            >
              {LEVEL_FILTERS.map((lvl) => (
                <option key={lvl} value={lvl}>
                  {lvl === "ALL" ? "Todos os níveis" : `Nível: ${lvl}`}
                </option>
              ))}
            </select>
          </div>

          <span className="courses-toolbar__count" role="status" aria-live="polite">
            Mostrando {filteredCatalog.length} de {catalog.length}{" "}
            {catalog.length === 1 ? "trilha" : "trilhas"}
          </span>

          {hasNativeChanges && (
            <Button
              type="button"
              variant="neutral"
              size="sm"
              className="courses-restore-defaults-btn"
              onClick={() => setConfirmState({ kind: "restore-all" })}
            >
              <RotateCcw size={14} strokeWidth={1.8} aria-hidden="true" />
              Restaurar cursos padrão
              {deletedNative.length > 0 ? ` (${deletedNative.length})` : ""}
            </Button>
          )}
        </div>

        <div className="courses-category-pills" role="group" aria-label="Filtrar por categoria">
          {CATEGORY_FILTERS.map((cat) => {
            const active = categoryFilter === cat;
            return (
              <button
                key={cat}
                type="button"
                className={`courses-filter-pill${active ? " courses-filter-pill--active" : ""}`}
                aria-pressed={active}
                onClick={() => setCategoryFilter(cat)}
              >
                {cat === "ALL" ? "Todas as categorias" : cat}
              </button>
            );
          })}
          {hasActiveFilters && (
            <button type="button" className="incident-filter__clear" onClick={clearFilters}>
              Limpar filtros
            </button>
          )}
        </div>
      </section>

      <CourseCreateModal
        open={createOpen}
        initialCourse={editingCourse}
        onClose={closeEditor}
        onCreated={(created) => {
          refreshCatalog();
          toast.success("Curso criado", { description: created.title });
        }}
        onSaved={(saved) => {
          refreshCatalog();
          toast.success("Curso atualizado", { description: saved.title });
        }}
      />

      <CourseConfirmDialog
        open={confirmState !== null}
        title={
          confirmState?.kind === "restore-all"
            ? "Restaurar todos os cursos padrão?"
            : confirmState?.kind === "delete"
              ? `Excluir “${confirmState.course.title}”?`
              : `Restaurar “${confirmState?.course.title ?? ""}” ao original?`
        }
        description={
          confirmState?.kind === "restore-all"
            ? "Todas as trilhas nativas excluídas ou personalizadas voltarão aos seus metadados e estruturas originais de fábrica. Seus cursos customizados próprios e todo o histórico de aulas concluídas serão preservados."
            : confirmState?.kind === "delete"
              ? isNativeCourseId(confirmState.course.id)
                ? "Esta trilha nativa será removida do catálogo atual. O histórico de aulas concluídas é preservado e você poderá recuperá-la a qualquer momento clicando em “Restaurar cursos padrão”."
                : "O curso customizado sairá do catálogo, mas o histórico local de aulas concluídas continuará preservado neste navegador."
              : "As personalizações aplicadas a esta trilha nativa serão removidas e os metadados originais de fábrica serão restaurados."
        }
        confirmLabel={
          confirmState?.kind === "restore-all"
            ? "Restaurar cursos padrão"
            : confirmState?.kind === "delete"
              ? "Excluir curso"
              : "Restaurar original"
        }
        confirmVariant={confirmState?.kind === "delete" ? "danger" : "warning"}
        onCancel={() => setConfirmState(null)}
        onConfirm={confirmDeleteOrRestore}
      />

      {filteredCatalog.length === 0 ? (
        <Card className="courses-empty-state">
          <div role="status">
            <p>
              {catalog.length === 0
                ? "Nenhum curso disponível no catálogo no momento."
                : "Nenhuma trilha corresponde aos filtros selecionados."}
            </p>
          </div>
          <div className="courses-page__header-actions">
            {hasActiveFilters && (
              <Button type="button" variant="neutral" size="sm" onClick={clearFilters}>
                Limpar filtros
              </Button>
            )}
            {hasNativeChanges && (
              <Button
                type="button"
                variant="primary"
                size="sm"
                onClick={() => setConfirmState({ kind: "restore-all" })}
              >
                <RotateCcw size={14} aria-hidden="true" /> Restaurar cursos padrão
              </Button>
            )}
          </div>
        </Card>
      ) : (
        <section className="courses-grid" aria-label="Catálogo de trilhas corporativas">
          {filteredCatalog.map((course) => {
            const isActive = course.id === activeCourse.id;
            const progress = Math.round(course.progress ?? 0);
            const isAvailable = isLearningPathAvailable(course);
            const isCustom = !isNativeCourseId(course.id);
            const isNativeCustomized = !isCustom && Boolean(course.isCustomized);

            return (
              <Card
                key={course.id}
                className={`course-card${isActive ? " course-card--active" : ""}`}
              >
                <div className="course-card__top">
                  <span className="course-card__icon">
                    <CourseIcon category={course.category} />
                  </span>

                  <div className="course-card__badges">
                    <span className="course-card__category" data-category={course.category}>
                      {course.category}
                    </span>
                    <span className="course-card__status">
                      {course.level ?? "Intermediário"}
                    </span>
                    {isNativeCustomized && (
                      <span className="course-card__status course-card__status--customized">
                        Personalizado
                      </span>
                    )}
                    {!isAvailable ? (
                      <span className="course-card__status course-card__status--coming-soon">
                        {course.status === "DRAFT" ? "Rascunho" : "Em breve"}
                      </span>
                    ) : isActive ? (
                      <span className="course-card__status course-card__status--enrolled">
                        <CheckCircle2 size={13} strokeWidth={2} aria-hidden="true" />
                        {`Matriculado · ${progress}%`}
                      </span>
                    ) : (
                      <span className="course-card__status">
                        <Sparkles size={13} strokeWidth={1.8} aria-hidden="true" />
                        Disponível
                      </span>
                    )}
                  </div>
                </div>

                <div className="course-card__body">
                  <h2 className="course-card__title">{course.title}</h2>
                  {hasUsefulCourseDescription(course.description) && (
                    <p className="course-card__description">{course.description.trim()}</p>
                  )}
                </div>

                {(isAvailable || isCustom || isNativeCustomized) && (
                  <div className="course-card__metrics" aria-label="Carga didática">
                    <span>
                      <BookOpen size={15} strokeWidth={1.7} aria-hidden="true" />
                      <strong>{course.modulesCount}</strong>{" "}
                      {course.modulesCount === 1 ? "módulo" : "módulos"}
                    </span>
                    <span className="course-card__dot" aria-hidden="true">·</span>
                    <span>
                      <strong>{course.lessonsCount}</strong>{" "}
                      {course.lessonsCount === 1 ? "aula" : "aulas"}
                    </span>
                  </div>
                )}

                {isAvailable && (
                  <div className="course-card__progress">
                    <div className="course-card__progress-row">
                      <span>Progresso na trilha</span>
                      <strong>{progress}%</strong>
                    </div>
                    <ProgressBar value={progress} label={`Progresso em ${course.title}`} />
                  </div>
                )}

                <div className="course-card__actions">
                  {isAvailable ? (
                    <Button
                      variant={isActive ? "primary" : "neutral"}
                      fullWidth
                      onClick={() => handleSelectCourse(course)}
                    >
                      {isActive ? "Continuar trilha" : "Acessar trilha"}
                      <ArrowRight size={16} strokeWidth={1.8} aria-hidden="true" />
                    </Button>
                  ) : (
                    <span className="course-card__coming-soon" role="status">
                      {course.status === "DRAFT"
                        ? "Adicione aulas no editor para publicar esta trilha"
                        : "Conteúdo em preparação — clique em Editar para publicar aulas"}
                    </span>
                  )}

                  <div className="course-card__custom-actions" aria-label={`Ações para ${course.title}`}>
                    <Button
                      type="button"
                      variant="neutral"
                      size="sm"
                      onClick={() => openCourseEditor(course)}
                    >
                      <Pencil size={14} aria-hidden="true" /> Editar
                    </Button>
                    <Button
                      type="button"
                      variant="neutral"
                      size="sm"
                      onClick={() => handleExportCourse(course)}
                    >
                      <Download size={14} aria-hidden="true" /> Exportar JSON
                    </Button>
                    {isNativeCustomized && (
                      <Button
                        type="button"
                        variant="neutral"
                        size="sm"
                        onClick={() => setConfirmState({ kind: "restore", course })}
                      >
                        <RotateCcw size={14} aria-hidden="true" /> Restaurar original
                      </Button>
                    )}
                    <Button
                      type="button"
                      variant="danger"
                      size="sm"
                      onClick={() => setConfirmState({ kind: "delete", course })}
                    >
                      <Trash2 size={14} aria-hidden="true" /> Excluir
                    </Button>
                  </div>
                </div>
              </Card>
            );
          })}
        </section>
      )}
    </section>
  );
}
