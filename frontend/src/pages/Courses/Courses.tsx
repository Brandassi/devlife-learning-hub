import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Cloud,
  Code2,
  Cpu,
  Database,
  Layers,
  Pencil,
  Plus,
  Smartphone,
  Sparkles,
  Trash2,
} from "lucide-react";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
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
  deleteCourse,
  getCourses,
  hasUsefulCourseDescription,
  isNativeCourseId,
  setActiveCourse,
  subscribeActiveCourse,
  isLearningPathAvailable,
} from "../../services/courseService";
import type { Course } from "../../types/Course";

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
  const [createOpen, setCreateOpen] = useState(false);
  const [editingCourse, setEditingCourse] = useState<Course | null>(null);

  useEffect(() => {
    return subscribeActiveCourse(() => {
      setCatalog(getCourses());
    });
  }, []);

  function handleSelectCourse(course: Course) {
    if (!isLearningPathAvailable(course) || !setActiveCourse(course.id)) return;
    navigate(paths.journey);
  }

  function closeEditor() {
    setCreateOpen(false);
    setEditingCourse(null);
  }

  function handleDeleteCourse(course: Course) {
    if (isNativeCourseId(course.id)) {
      toast.error("Cursos nativos não podem ser excluídos.");
      return;
    }
    if (!window.confirm(`Excluir “${course.title}”? O histórico de aulas ficará guardado neste navegador, mas não aparecerá mais na jornada.`)) {
      return;
    }
    try {
      deleteCourse(course.id);
      setCatalog(getCourses());
      toast.success("Curso excluído", { description: course.title });
    } catch (error) {
      toast.error("Não foi possível excluir o curso", {
        description: error instanceof Error ? error.message : "Tente novamente.",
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
              Explore as formações técnicas da Devlife. Selecione sua trilha ativa para acompanhar os módulos,
              aulas práticas e evolução na jornada.
            </p>
          </div>

          <Button variant="primary" onClick={() => { setEditingCourse(null); setCreateOpen(true); }}>
            <Plus size={16} strokeWidth={2} aria-hidden="true" />
            Novo Curso
          </Button>
        </div>
      </header>

      <CourseCreateModal
        open={createOpen}
        initialCourse={editingCourse}
        onClose={closeEditor}
        onCreated={() => setCatalog(getCourses())}
        onSaved={() => {
          setCatalog(getCourses());
          toast.success("Curso atualizado", { description: editingCourse?.title });
        }}
      />

      <section className="courses-grid" aria-label="Catálogo de trilhas corporativas">
        {catalog.map((course) => {
          const isActive = course.id === activeCourse.id;
          const progress = Math.round(course.progress ?? 0);
          const isAvailable = isLearningPathAvailable(course);
          const isCustom = !isNativeCourseId(course.id);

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
                  {course.level && (
                    <span className="course-card__status">
                      {course.level}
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

              {(isAvailable || isCustom) && (
                <div className="course-card__metrics" aria-label="Carga didática">
                  <span>
                    <BookOpen size={15} strokeWidth={1.7} aria-hidden="true" />
                    <strong>{course.modulesCount}</strong> {course.modulesCount === 1 ? "módulo" : "módulos"}
                  </span>
                  <span className="course-card__dot" aria-hidden="true">·</span>
                  <span>
                    <strong>{course.lessonsCount}</strong> {course.lessonsCount === 1 ? "aula" : "aulas"}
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
                    {isCustom && course.status === "DRAFT" ? "Adicione aulas para publicar esta trilha" : "Conteúdo em preparação"}
                  </span>
                )}
                {isCustom && (
                  <div className="course-card__custom-actions" aria-label={`Ações para ${course.title}`}>
                    <Button type="button" variant="neutral" size="sm" onClick={() => { setEditingCourse(course); setCreateOpen(true); }}>
                      <Pencil size={14} aria-hidden="true" /> Editar
                    </Button>
                    <Button type="button" variant="danger" size="sm" onClick={() => handleDeleteCourse(course)}>
                      <Trash2 size={14} aria-hidden="true" /> Excluir
                    </Button>
                  </div>
                )}
              </div>
            </Card>
          );
        })}
      </section>
    </section>
  );
}
