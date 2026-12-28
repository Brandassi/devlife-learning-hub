import { Film, Link2, Plus, Sparkles, Trash2, X } from "lucide-react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { FormEvent, KeyboardEvent as ReactKeyboardEvent } from "react";
import { useDialogFocus } from "../../hooks/useDialogFocus";
import {
  buildLinkedLocalLessons,
  createCourse,
  extractYouTubePlaylistId,
  getLocalVideoAssets,
  resolveCourseEditorSubmission,
  slugifyCourseTitle,
  updateCourse,
  type LocalVideoAsset,
  type LocalVideoPairingRow,
} from "../../services/courseService";
import { filterAvailableLocalVideos } from "../../services/videoService";
import {
  extractYouTubeVideoId,
  importYouTubePlaylist,
  type ImportedPlaylist,
} from "../../services/youtubePlaylistService";
import type {
  Course,
  CourseCategory,
  CourseLevel,
  CourseModuleItem,
  CourseVideoLesson,
  VideoIngestionSource,
} from "../../types/Course";
import Button from "../ui/Button";

const CATEGORIES: readonly CourseCategory[] = [
  "Backend",
  "Frontend",
  "DevOps",
  "Arquitetura",
  "Banco de Dados",
  "Mobile",
];

const LEVELS: readonly CourseLevel[] = ["Iniciante", "Intermediário", "Avançado"];

interface CourseCreateModalProps {
  open: boolean;
  onClose: () => void;
  onCreated?: (course: Course) => void;
  initialCourse?: Course | null;
  onSaved?: (course: Course) => void;
}

function makeStableId(): string {
  return `custom-${typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`}`;
}

function makeLessonId(courseId: string, videoId: string, used: Set<string>): string {
  const base = `${courseId}--lesson--${videoId}`;
  let candidate = base;
  let suffix = 2;
  while (used.has(candidate)) candidate = `${base}--${suffix++}`;
  used.add(candidate);
  return candidate;
}

export default function CourseCreateModal({
  open,
  onClose,
  onCreated,
  initialCourse = null,
  onSaved,
}: CourseCreateModalProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const candidateLocalAssets = useMemo(() => getLocalVideoAssets(), []);
  const [availableLocalAssets, setAvailableLocalAssets] = useState<LocalVideoAsset[]>([]);
  const [checkingLocalAssets, setCheckingLocalAssets] = useState(false);
  const [draftId, setDraftId] = useState(() => initialCourse?.id ?? makeStableId());
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<CourseCategory>("Backend");
  const [level, setLevel] = useState<CourseLevel>("Intermediário");
  const [description, setDescription] = useState("");
  const [slug, setSlug] = useState("");
  const [slugEdited, setSlugEdited] = useState(false);

  const [videoSource, setVideoSource] = useState<VideoIngestionSource>("youtube-playlist");
  const [playlistUrl, setPlaylistUrl] = useState("");
  const [playlistCount, setPlaylistCount] = useState(250);
  const [playlistLessons, setPlaylistLessons] = useState<CourseVideoLesson[]>([]);
  const [playlistError, setPlaylistError] = useState<string | null>(null);
  const [playlistInfo, setPlaylistInfo] = useState<ImportedPlaylist | null>(null);
  const [fetchingOembed, setFetchingOembed] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [modules, setModules] = useState<CourseModuleItem[]>([]);
  const [lessons, setLessons] = useState<CourseVideoLesson[]>([]);
  const [showPendingPlaylistNotice, setShowPendingPlaylistNotice] = useState(false);
  const [showPendingLocalNotice, setShowPendingLocalNotice] = useState(false);
  const modulesRef = useRef(modules);
  const lessonsRef = useRef(lessons);
  const pendingPlaylistNoticeRef = useRef<HTMLDivElement>(null);
  const pendingLocalNoticeRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    modulesRef.current = modules;
    lessonsRef.current = lessons;
  }, [modules, lessons]);

  const [localPairings, setLocalPairings] = useState<LocalVideoPairingRow[]>([]);

  const [errors, setErrors] = useState<{ title?: string; description?: string; slug?: string }>({});

  useDialogFocus(dialogRef, onClose, open);

  useEffect(() => {
    if (!open) return;
    const course = initialCourse ?? null;
    // Reset the editable draft when the modal opens or switches records; this is intentional prop-to-form synchronization.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setDraftId(course?.id ?? makeStableId());
    setTitle(course?.title ?? "");
    setCategory((course?.category as CourseCategory) ?? "Backend");
    setLevel(course?.level ?? "Intermediário");
    setDescription(course?.description ?? "");
    setSlug(course?.slug ?? "");
    setSlugEdited(Boolean(course));
    setVideoSource(course?.videoSource ?? "youtube-playlist");
    setPlaylistUrl(course?.youtubePlaylistUrl ?? "");
    setPlaylistCount(Math.max(1, Math.min(250, course?.lessons?.length ?? 250)));
    setPlaylistLessons([]);
    setPlaylistError(null);
    setPlaylistInfo(null);
    setFetchingOembed(false);
    setFormError(null);
    setSaving(false);
    setShowPendingPlaylistNotice(false);
    setShowPendingLocalNotice(false);
    setErrors({});
    setModules(course?.modules ?? []);
    setLessons(
      (course?.lessons ?? []).map((lesson) => ({
        ...lesson,
        videoId: lesson.videoId ?? extractYouTubeVideoId(lesson.videoUrl) ?? undefined,
      })),
    );
    setLocalPairings([]);
    setAvailableLocalAssets([]);
    setCheckingLocalAssets(false);
  }, [initialCourse, open]);

  useEffect(() => {
    if (!open || videoSource !== "local-mp4" || candidateLocalAssets.length === 0) {
      return undefined;
    }

    let active = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setCheckingLocalAssets(true);
    void filterAvailableLocalVideos(candidateLocalAssets)
      .then((verified) => {
        if (!active) return;
        setAvailableLocalAssets(verified);
        const validFiles = new Set(verified.map((asset) => asset.file));
        setLocalPairings((current) => current.filter((row) => validFiles.has(row.file)));
      })
      .finally(() => {
        if (active) setCheckingLocalAssets(false);
      });

    return () => {
      active = false;
    };
  }, [candidateLocalAssets, open, videoSource]);

  if (!open) {
    return null;
  }

  function handleTitleChange(nextTitle: string) {
    setTitle(nextTitle);
    if (!slugEdited) {
      setSlug(slugifyCourseTitle(nextTitle));
    }
  }

  function handleSlugChange(nextSlug: string) {
    setSlugEdited(true);
    setSlug(slugifyCourseTitle(nextSlug));
  }

  async function handleImportPlaylist() {
    setPlaylistError(null);
    setFetchingOembed(true);
    setPlaylistInfo(null);
    try {
      const imported = await importYouTubePlaylist(playlistUrl, { maxItems: playlistCount });
      setPlaylistInfo(imported);
      const importedLessons = imported.lessons.map((lesson) => ({
        ...lesson,
        moduleId: modulesRef.current[0]?.id,
        moduleTitle: modulesRef.current[0]?.title,
      }));
      if (!initialCourse || lessonsRef.current.length === 0) {
        applyPlaylistItems(importedLessons, false);
      } else {
        setPlaylistLessons(importedLessons);
      }
    } catch (error) {
      setPlaylistError(error instanceof Error ? error.message : "Não foi possível importar a playlist.");
    } finally {
      setFetchingOembed(false);
    }
  }

  function handlePlaylistLessonTitle(index: number, nextLessonTitle: string) {
    setPlaylistLessons((current) =>
      current.map((item, idx) => (idx === index ? { ...item, title: nextLessonTitle } : item)),
    );
  }

  function handlePreviewMove(index: number, offset: number) {
    setPlaylistLessons((current) => {
      const target = index + offset;
      if (target < 0 || target >= current.length) return current;
      const next = [...current];
      [next[index], next[target]] = [next[target], next[index]];
      return next.map((lesson, order) => ({ ...lesson, order: order + 1 }));
    });
  }

  function handlePreviewModule(index: number, moduleId: string) {
    const module = modules.find((item) => item.id === moduleId);
    setPlaylistLessons((current) =>
      current.map((lesson, lessonIndex) =>
        lessonIndex === index
          ? { ...lesson, moduleId, moduleTitle: module?.title }
          : lesson,
      ),
    );
  }

  function handleAddModule() {
    const nextOrder = modules.length + 1;
    setModules((current) => [
      ...current,
      {
        id: `${draftId}--module--${nextOrder}-${Date.now()}`,
        title: `Módulo ${nextOrder}`,
        order: nextOrder,
        lessonIds: [],
        description: "",
      },
    ]);
  }

  function handleModuleChange(index: number, field: "title" | "description", value: string) {
    setModules((current) =>
      current.map((module, moduleIndex) =>
        moduleIndex === index ? { ...module, [field]: value } : module,
      ),
    );
  }

  function handleModuleMove(index: number, offset: number) {
    setModules((current) => {
      const target = index + offset;
      if (target < 0 || target >= current.length) return current;
      const next = [...current];
      [next[index], next[target]] = [next[target], next[index]];
      return next.map((module, order) => ({ ...module, order: order + 1 }));
    });
  }

  function handleRemoveModule(index: number) {
    if (modules.length <= 1 && lessons.length > 0) {
      setFormError("Mantenha ao menos um módulo enquanto o curso tiver aulas.");
      return;
    }
    const removed = modules[index];
    const replacement = modules.find((_, moduleIndex) => moduleIndex !== index);
    setModules((current) => current.filter((_, moduleIndex) => moduleIndex !== index));
    if (replacement) {
      setLessons((current) =>
        current.map((lesson) =>
          lesson.moduleId === removed.id
            ? { ...lesson, moduleId: replacement.id, moduleTitle: replacement.title }
            : lesson,
        ),
      );
    }
  }

  function handleAddLesson() {
    let targetModule = modules[0];
    if (!targetModule) {
      targetModule = {
        id: `${draftId}--module--1`,
        title: "Módulo 1",
        order: 1,
        lessonIds: [],
      };
      setModules([targetModule]);
    }
    const id = `${draftId}--lesson--manual-${Date.now()}`;
    setLessons((current) => [
      ...current,
      {
        id,
        order: current.length + 1,
        title: `Aula ${current.length + 1}`,
        moduleId: targetModule.id,
        moduleTitle: targetModule.title,
        source: "youtube-playlist",
        videoUrl: "",
      },
    ]);
  }

  function handleLessonChange(
    index: number,
    field: "title" | "description" | "videoUrl" | "moduleId",
    value: string,
  ) {
    setLessons((current) =>
      current.map((lesson, lessonIndex) => {
        if (lessonIndex !== index) return lesson;
        const module = field === "moduleId" ? modules.find((item) => item.id === value) : undefined;
        return {
          ...lesson,
          [field]: value,
          ...(field === "moduleId" ? { moduleTitle: module?.title } : {}),
        };
      }),
    );
  }

  function handleLessonMove(index: number, offset: number) {
    setLessons((current) => {
      const target = index + offset;
      if (target < 0 || target >= current.length) return current;
      const next = [...current];
      [next[index], next[target]] = [next[target], next[index]];
      return next.map((lesson, order) => ({ ...lesson, order: order + 1 }));
    });
  }

  function handleRemoveLesson(index: number) {
    setLessons((current) => current.filter((_, lessonIndex) => lessonIndex !== index));
  }

  function applyPlaylistItems(previewLessons: CourseVideoLesson[], replace: boolean) {
    const currentModules = modulesRef.current;
    const currentLessons = lessonsRef.current;
    if (replace && !window.confirm("Substituir as aulas atuais? Aulas removidas sairão da jornada, mas o histórico local será preservado.")) {
      return;
    }
    const currentByVideo = new Map(
      currentLessons
        .map((lesson) => [lesson.videoId ?? extractYouTubeVideoId(lesson.videoUrl), lesson] as const)
        .filter((entry): entry is readonly [string, CourseVideoLesson] => Boolean(entry[0])),
    );
    const usedIds = new Set(replace ? [] : currentLessons.map((lesson) => lesson.id));
    const firstModule = currentModules[0] ?? {
      id: `${draftId}--module--1`,
      title: "Módulo 1",
      order: 1,
      lessonIds: [],
    };
    const nextModules = currentModules.length > 0 ? currentModules : [firstModule];
    const imported = previewLessons
      .filter((lesson) => {
        const videoId = lesson.videoId ?? extractYouTubeVideoId(lesson.videoUrl);
        return Boolean(videoId) && (replace || !currentByVideo.has(videoId!));
      })
      .map((lesson) => {
        const videoId = lesson.videoId ?? extractYouTubeVideoId(lesson.videoUrl)!;
        const matched = currentByVideo.get(videoId);
        const moduleId = lesson.moduleId && nextModules.some((module) => module.id === lesson.moduleId)
          ? lesson.moduleId
          : firstModule.id;
        return {
          ...lesson,
          id: matched?.id ?? makeLessonId(draftId, videoId, usedIds),
          videoId,
          moduleId,
          moduleTitle: nextModules.find((module) => module.id === moduleId)?.title,
          source: "youtube-playlist" as const,
        };
      });
    const retained = replace ? [] : currentLessons;
    const combined = [...retained, ...imported].map((lesson, order) => ({ ...lesson, order: order + 1 }));
    setModules(nextModules.map((module, order) => ({
      ...module,
      order: order + 1,
      lessonIds: combined.filter((lesson) => lesson.moduleId === module.id).map((lesson) => lesson.id),
    })));
    setLessons(combined);
    setPlaylistLessons([]);
    setShowPendingPlaylistNotice(false);
    setFormError(null);
  }

  function applyPlaylistPreview(replace: boolean) {
    applyPlaylistItems(playlistLessons, replace);
  }

  function discardPlaylistPreview() {
    setPlaylistLessons([]);
    setShowPendingPlaylistNotice(false);
  }

  function handleAddLocalRow() {
    if (availableLocalAssets.length === 0) {
      return;
    }
    const nextIndex = localPairings.length;
    const asset = availableLocalAssets[nextIndex % availableLocalAssets.length];
    setLocalPairings((current) => [
      ...current,
      {
        id: `local-${Date.now()}-${nextIndex}`,
        title: asset.defaultTitle,
        file: asset.file,
      },
    ]);
  }

  function handleAutoPairLocalVideos() {
    if (availableLocalAssets.length === 0) {
      return;
    }
    setLocalPairings(
      availableLocalAssets.slice(0, 8).map((asset, idx) => ({
        id: `local-auto-${idx + 1}`,
        title: asset.defaultTitle,
        file: asset.file,
      })),
    );
  }

  function handleLocalPairingChange(index: number, field: "title" | "file", value: string) {
    setLocalPairings((current) =>
      current.map((row, idx) => {
        if (idx !== index) {
          return row;
        }
        if (field === "file") {
          const matched = availableLocalAssets.find((asset) => asset.file === value);
          return {
            ...row,
            file: value,
            title: row.title.trim() ? row.title : (matched?.defaultTitle ?? row.title),
          };
        }
        return { ...row, title: value };
      }),
    );
  }

  function handleRemoveLocalRow(index: number) {
    setLocalPairings((current) => {
      const next = current.filter((_, idx) => idx !== index);
      if (next.length === 0) {
        setShowPendingLocalNotice(false);
      }
      return next;
    });
  }

  function applyLocalPairings(replace: boolean) {
    if (
      replace &&
      lessonsRef.current.length > 0 &&
      !window.confirm("Substituir as aulas atuais? Aulas removidas sairão da jornada, mas o histórico local será preservado.")
    ) {
      return;
    }
    const availableFiles = new Set(availableLocalAssets.map((asset) => asset.file));
    const linked = buildLinkedLocalLessons({
      draftId,
      currentModules: modulesRef.current,
      currentLessons: lessonsRef.current,
      pairings: localPairings,
      availableFiles,
      replace,
    });
    setModules(linked.modules);
    setLessons(linked.lessons);
    setLocalPairings([]);
    setShowPendingLocalNotice(false);
    setFormError(null);
  }

  function discardLocalPairings() {
    setLocalPairings([]);
    setShowPendingLocalNotice(false);
  }

  function handleSourceTabKeyDown(event: ReactKeyboardEvent<HTMLButtonElement>) {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const nextSource = event.key === "ArrowLeft" || event.key === "Home" ? "youtube-playlist" : "local-mp4";
    setVideoSource(nextSource);
    document.getElementById(nextSource === "youtube-playlist" ? "course-source-youtube-tab" : "course-source-local-tab")?.focus();
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (saving) return;

    const trimmedTitle = title.trim();
    const trimmedDescription = description.trim();
    const effectiveSlug = slugifyCourseTitle(slug.trim() || trimmedTitle);

    const nextErrors: { title?: string; description?: string; slug?: string } = {};
    if (!trimmedTitle) {
      nextErrors.title = "Informe o título do curso ou trilha.";
    }
    if (!trimmedDescription) {
      nextErrors.description = "Informe uma descrição didática para a trilha.";
    }
    if (!effectiveSlug) {
      nextErrors.slug = "Informe um identificador válido.";
    }

    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      return;
    }

    if (playlistLessons.length > 0) {
      setShowPendingPlaylistNotice(true);
      window.requestAnimationFrame(() => {
        pendingPlaylistNoticeRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
        pendingPlaylistNoticeRef.current?.focus({ preventScroll: true });
      });
      return;
    }
    if (localPairings.length > 0) {
      setShowPendingLocalNotice(true);
      window.requestAnimationFrame(() => {
        pendingLocalNoticeRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
        pendingLocalNoticeRef.current?.focus({ preventScroll: true });
      });
      return;
    }
    if (playlistUrl.trim() && !extractYouTubePlaylistId(playlistUrl)) {
      setPlaylistError("O endereço não contém um ID de playlist válido.");
      return;
    }

    const resolved = resolveCourseEditorSubmission({
      draftId,
      initialCourse,
      modules,
      lessons,
    });
    if (!resolved.ok) {
      setFormError(resolved.error);
      return;
    }

    setSaving(true);
    setFormError(null);
    try {
      const input = {
        id: draftId,
        title: trimmedTitle,
        category,
        level,
        description: trimmedDescription,
        slug: effectiveSlug,
        videoSource: resolved.videoSource,
        youtubePlaylistUrl: playlistUrl.trim() || undefined,
        youtubePlaylistId: playlistInfo?.playlistId ?? extractYouTubePlaylistId(playlistUrl) ?? undefined,
        authorName: playlistInfo?.authorName,
        modules: resolved.modules,
        lessons: resolved.lessons,
      };
      const saved = initialCourse
        ? updateCourse(initialCourse.id, input)
        : createCourse(input);
      if (initialCourse) onSaved?.(saved);
      else onCreated?.(saved);
      onClose();
    } catch (error) {
      setFormError(error instanceof Error ? error.message : "Não foi possível salvar o curso. Tente novamente.");
    } finally {
      setSaving(false);
    }
  }

  const detectedPlaylistId = extractYouTubePlaylistId(playlistUrl);

  return (
    <div className="course-modal-overlay" role="presentation">
      <button
        type="button"
        className="course-modal-backdrop"
        aria-label="Fechar modal"
        onClick={onClose}
      />

      <div
        ref={dialogRef}
        className="course-modal course-modal--wide"
        role="dialog"
        aria-modal="true"
        aria-labelledby="course-create-modal-title"
        tabIndex={-1}
      >
        <header className="course-modal__header">
          <div>
            <span className="eyebrow">Catálogo de Capacitação</span>
            <h2 id="course-create-modal-title" className="course-modal__title">
              {initialCourse ? "Editar curso" : "Novo Curso"}
            </h2>
          </div>

          <button
            type="button"
            className="course-modal__close"
            onClick={onClose}
            aria-label="Fechar"
          >
            <X size={18} strokeWidth={1.8} aria-hidden="true" />
          </button>
        </header>

        <form className="course-modal__form" onSubmit={handleSubmit} noValidate>
          <div className="field">
            <label className="field__label" htmlFor="course-title">
              Título do Curso / Trilha
            </label>
            <input
              id="course-title"
              className="field__input course-modal__title-input"
              type="text"
              maxLength={100}
              placeholder="Ex.: Arquitetura de Microsserviços com Spring Boot"
              value={title}
              onChange={(event) => handleTitleChange(event.target.value)}
              aria-invalid={errors.title ? "true" : undefined}
              aria-describedby={errors.title ? "course-title-error" : undefined}
            />
            {errors.title && (
              <span id="course-title-error" className="field__error" role="alert">
                {errors.title}
              </span>
            )}
          </div>

          <div className="course-modal__row">
            <div className="field">
              <label className="field__label" htmlFor="course-category">
                Categoria
              </label>
              <select
                id="course-category"
                className="field__input field__select"
                value={category}
                onChange={(event) => setCategory(event.target.value as CourseCategory)}
              >
                {CATEGORIES.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </div>

            <div className="field">
              <label className="field__label" htmlFor="course-level">
                Nível
              </label>
              <select
                id="course-level"
                className="field__input field__select"
                value={level}
                onChange={(event) => setLevel(event.target.value as CourseLevel)}
              >
                {LEVELS.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="field">
            <label className="field__label" htmlFor="course-slug">
              Slug / Identificador único
            </label>
            <input
              id="course-slug"
              className="field__input"
              type="text"
              placeholder="arquitetura-de-microsservicos"
              value={slug}
              onChange={(event) => handleSlugChange(event.target.value)}
              readOnly={Boolean(initialCourse)}
              aria-describedby={initialCourse ? "course-slug-hint" : errors.slug ? "course-slug-error" : undefined}
              aria-invalid={errors.slug ? "true" : undefined}
            />
            {initialCourse && <span id="course-slug-hint" className="field__hint">Identificador estável: não muda ao renomear o curso.</span>}
            {errors.slug && (
              <span id="course-slug-error" className="field__error" role="alert">
                {errors.slug}
              </span>
            )}
          </div>

          <div className="field">
            <label className="field__label" htmlFor="course-description">
              Descrição do Curso
            </label>
            <textarea
              id="course-description"
              className="field__input course-modal__textarea"
              rows={3}
              placeholder="Resumo didático dos módulos, aulas práticas e objetivos da formação."
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              aria-invalid={errors.description ? "true" : undefined}
              aria-describedby={errors.description ? "course-description-error" : undefined}
            />
            {errors.description && (
              <span id="course-description-error" className="field__error" role="alert">
                {errors.description}
              </span>
            )}
          </div>

          <section className="course-ingestion" aria-label="Ingestão inteligente de vídeos">
            <div className="course-ingestion__header">
              <div>
                <span className="eyebrow">Recursos de Vídeo</span>
                <h3 className="course-ingestion__title">Ingestão de Vídeos das Aulas</h3>
              </div>

              <div className="course-ingestion__tabs" role="tablist" aria-label="Fonte dos vídeos" aria-orientation="horizontal">
                <button
                  type="button"
                  id="course-source-youtube-tab"
                  role="tab"
                  aria-selected={videoSource === "youtube-playlist"}
                  aria-controls={videoSource === "youtube-playlist" ? "course-source-youtube-panel" : undefined}
                  tabIndex={videoSource === "youtube-playlist" ? 0 : -1}
                  className={`course-ingestion__tab${
                    videoSource === "youtube-playlist" ? " course-ingestion__tab--active" : ""
                  }`}
                  onClick={() => setVideoSource("youtube-playlist")}
                  onKeyDown={handleSourceTabKeyDown}
                >
                  <Link2 size={14} strokeWidth={1.8} aria-hidden="true" />
                  Playlist do YouTube
                </button>
                <button
                  type="button"
                  id="course-source-local-tab"
                  role="tab"
                  aria-selected={videoSource === "local-mp4"}
                  aria-controls={videoSource === "local-mp4" ? "course-source-local-panel" : undefined}
                  tabIndex={videoSource === "local-mp4" ? 0 : -1}
                  className={`course-ingestion__tab${
                    videoSource === "local-mp4" ? " course-ingestion__tab--active" : ""
                  }`}
                  onClick={() => setVideoSource("local-mp4")}
                  onKeyDown={handleSourceTabKeyDown}
                >
                  <Film size={14} strokeWidth={1.8} aria-hidden="true" />
                  Vídeos Locais (.mp4)
                </button>
              </div>
            </div>

            {videoSource === "youtube-playlist" ? (
              <div id="course-source-youtube-panel" className="course-ingestion__panel" role="tabpanel" aria-labelledby="course-source-youtube-tab" tabIndex={0}>
                <div className="course-ingestion__playlist-bar">
                  <div className="field" style={{ flex: 1 }}>
                    <label className="field__label" htmlFor="course-youtube-playlist">
                      URL ou ID da Playlist do YouTube
                    </label>
                    <input
                      id="course-youtube-playlist"
                      className="field__input"
                      type="url"
                      placeholder="https://www.youtube.com/playlist?list=PL..."
                      value={playlistUrl}
                      onChange={(event) => setPlaylistUrl(event.target.value)}
                    />
                  </div>

                  <div className="field course-ingestion__count-field">
                    <label className="field__label" htmlFor="course-playlist-count">
                      Qtd. Aulas
                    </label>
                    <input
                      id="course-playlist-count"
                      className="field__input"
                      type="number"
                      min={1}
                      max={250}
                      value={playlistCount}
                      onChange={(event) => setPlaylistCount(Math.max(1, Math.min(250, Number(event.target.value) || 1)))}
                    />
                  </div>

                  <div className="course-ingestion__playlist-btn">
                    <Button
                      type="button"
                      variant="neutral"
                      size="sm"
                      disabled={fetchingOembed}
                      aria-busy={fetchingOembed}
                      onClick={() => void handleImportPlaylist()}
                    >
                      <Sparkles size={14} strokeWidth={1.8} aria-hidden="true" />
                      {fetchingOembed ? "Importando playlist…" : "Importar playlist"}
                    </Button>
                  </div>
                </div>
                <p className="field__hint">
                  Uma chave VITE configurada fica pública no navegador; restrinja por domínio/referrer e acompanhe a cota. Sem chave, a lista é consultada pelo player oficial.
                </p>

                {(detectedPlaylistId || playlistInfo) && (
                  <p className="field__hint" role="status" aria-live="polite">
                    {detectedPlaylistId && (
                      <>
                        Playlist detectada: <code>{detectedPlaylistId}</code>
                      </>
                    )}
                    {playlistInfo && (
                      <span>
                        {" "}· {playlistInfo.totalResults} item(ns); {playlistInfo.lessons.length} importado(s)
                        {playlistInfo.ignoredCount > 0 ? `; ${playlistInfo.ignoredCount} ignorado(s)` : ""}
                        {playlistInfo.truncated ? "; limite seguro atingido" : ""}
                        {playlistInfo.titleFallbackCount > 0
                          ? `; ${playlistInfo.titleFallbackCount} título(s) precisam de revisão manual`
                          : ""}
                      </span>
                    )}
                  </p>
                )}

                {playlistError && (
                  <span className="field__error" role="alert">
                    {playlistError}
                  </span>
                )}

                {playlistLessons.length > 0 && (
                  <>
                    <div className="course-ingestion__table-wrap">
                      <table className="course-ingestion__table" aria-label="Aulas importadas da playlist">
                        <thead>
                          <tr>
                            <th scope="col">#</th>
                            <th scope="col">Título da Aula</th>
                            <th scope="col">Vídeo / Módulo</th>
                            <th scope="col"><span className="visually-hidden">Ordenação e remoção</span></th>
                          </tr>
                        </thead>
                        <tbody>
                          {playlistLessons.map((lesson, idx) => (
                            <tr key={lesson.id}>
                              <td>{String(lesson.order).padStart(2, "0")}</td>
                              <td>
                                <input
                                  type="text"
                                  className="field__input course-ingestion__inline-input"
                                  value={lesson.title}
                                  aria-label={`Título da aula importada ${lesson.order}`}
                                  onChange={(event) => handlePlaylistLessonTitle(idx, event.target.value)}
                                />
                              </td>
                              <td>
                                <div className="course-ingestion__preview-details">
                                  <code className="course-ingestion__code">{lesson.videoId}</code>
                                  <select
                                    className="field__input field__select course-ingestion__inline-select"
                                    aria-label={`Módulo da aula importada ${lesson.order}`}
                                    value={lesson.moduleId ?? modules[0]?.id ?? `${draftId}--module--1`}
                                    onChange={(event) => handlePreviewModule(idx, event.target.value)}
                                  >
                                    {(modules.length ? modules : [{ id: `${draftId}--module--1`, title: "Módulo 1", order: 1, lessonIds: [] }]).map((module) => (
                                      <option key={module.id} value={module.id}>{module.title}</option>
                                    ))}
                                  </select>
                                </div>
                              </td>
                              <td className="course-ingestion__row-actions">
                                <button type="button" className="course-modal__close" aria-label={`Mover prévia da aula ${lesson.order} para cima`} onClick={() => handlePreviewMove(idx, -1)} disabled={idx === 0}>↑</button>
                                <button type="button" className="course-modal__close" aria-label={`Mover prévia da aula ${lesson.order} para baixo`} onClick={() => handlePreviewMove(idx, 1)} disabled={idx === playlistLessons.length - 1}>↓</button>
                                <button type="button" className="course-modal__close" aria-label={`Remover prévia da aula ${lesson.order}`} onClick={() => setPlaylistLessons((current) => current.filter((_, lessonIndex) => lessonIndex !== idx))}>
                                  <Trash2 size={14} aria-hidden="true" />
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <ol className="course-ingestion__mobile-list" aria-label="Aulas importadas da playlist">
                      {playlistLessons.map((lesson, idx) => (
                        <li className="course-ingestion__mobile-card" key={`mobile:${lesson.id}`}>
                          <strong>Aula {String(lesson.order).padStart(2, "0")}</strong>
                          <label>
                            <span>Título da aula</span>
                            <input
                              type="text"
                              className="field__input course-ingestion__inline-input"
                              value={lesson.title}
                              aria-label={`Título da aula importada ${lesson.order}`}
                              onChange={(event) => handlePlaylistLessonTitle(idx, event.target.value)}
                            />
                          </label>
                          <div className="course-ingestion__mobile-video">
                            <span>Vídeo</span>
                            <code className="course-ingestion__code">{lesson.videoId}</code>
                          </div>
                          <label>
                            <span>Módulo</span>
                            <select
                              className="field__input field__select course-ingestion__inline-select"
                              aria-label={`Módulo da aula importada ${lesson.order}`}
                              value={lesson.moduleId ?? modules[0]?.id ?? `${draftId}--module--1`}
                              onChange={(event) => handlePreviewModule(idx, event.target.value)}
                            >
                              {(modules.length ? modules : [{ id: `${draftId}--module--1`, title: "Módulo 1", order: 1, lessonIds: [] }]).map((module) => (
                                <option key={module.id} value={module.id}>{module.title}</option>
                              ))}
                            </select>
                          </label>
                          <div className="course-ingestion__row-actions">
                            <button type="button" className="course-modal__close" aria-label={`Mover prévia da aula ${lesson.order} para cima`} onClick={() => handlePreviewMove(idx, -1)} disabled={idx === 0}>↑</button>
                            <button type="button" className="course-modal__close" aria-label={`Mover prévia da aula ${lesson.order} para baixo`} onClick={() => handlePreviewMove(idx, 1)} disabled={idx === playlistLessons.length - 1}>↓</button>
                            <button type="button" className="course-modal__close" aria-label={`Remover prévia da aula ${lesson.order}`} onClick={() => setPlaylistLessons((current) => current.filter((_, lessonIndex) => lessonIndex !== idx))}>
                              <Trash2 size={14} aria-hidden="true" />
                            </button>
                          </div>
                        </li>
                      ))}
                    </ol>
                    <div className="course-ingestion__local-toolbar">
                      <span className="field__hint">Confira os itens antes de aplicar. O reimport não substitui aulas sem confirmação.</span>
                      {!showPendingPlaylistNotice && (
                        <div className="course-ingestion__local-actions">
                          <Button type="button" variant="neutral" size="sm" onClick={() => applyPlaylistPreview(false)}>Adicionar apenas aulas novas</Button>
                          {initialCourse && (
                            <Button type="button" variant="danger" size="sm" onClick={() => applyPlaylistPreview(true)}>Substituir aulas…</Button>
                          )}
                        </div>
                      )}
                      {showPendingPlaylistNotice && (
                        <div
                          ref={pendingPlaylistNoticeRef}
                          className="course-ingestion__pending-notice"
                          tabIndex={-1}
                          aria-labelledby="course-playlist-pending-title"
                        >
                          <p id="course-playlist-pending-title" role="alert">A prévia ainda não foi aplicada à estrutura. Escolha como continuar para salvar as alterações.</p>
                          <div className="course-ingestion__local-actions">
                            <Button type="button" variant="neutral" size="sm" onClick={() => applyPlaylistPreview(false)}>Adicionar apenas aulas novas</Button>
                            {initialCourse && (
                              <Button type="button" variant="danger" size="sm" onClick={() => applyPlaylistPreview(true)}>Substituir aulas…</Button>
                            )}
                            <Button type="button" variant="neutral" size="sm" onClick={discardPlaylistPreview}>Descartar prévia</Button>
                          </div>
                        </div>
                      )}
                    </div>
                  </>
                )}
              </div>
            ) : (
              <div id="course-source-local-panel" className="course-ingestion__panel" role="tabpanel" aria-labelledby="course-source-local-tab" tabIndex={0}>
                <div className="course-ingestion__local-toolbar">
                  <span className="field__hint" role="status" aria-live="polite">
                    {checkingLocalAssets ? (
                      <>Verificando arquivos <code>.mp4</code> reais em <code>public/videos/</code>…</>
                    ) : (
                      <>
                        {availableLocalAssets.length} arquivos <code>.mp4</code> encontrados em <code>public/videos/</code>
                      </>
                    )}
                  </span>
                  <div className="course-ingestion__local-actions">
                    <Button
                      type="button"
                      variant="neutral"
                      size="sm"
                      disabled={checkingLocalAssets || availableLocalAssets.length === 0}
                      onClick={handleAutoPairLocalVideos}
                    >
                      <Sparkles size={14} strokeWidth={1.8} aria-hidden="true" />
                      Auto-parear (.mp4)
                    </Button>
                    <Button
                      type="button"
                      variant="neutral"
                      size="sm"
                      disabled={checkingLocalAssets || availableLocalAssets.length === 0}
                      onClick={handleAddLocalRow}
                    >
                      <Plus size={14} strokeWidth={1.8} aria-hidden="true" />
                      Adicionar Aula
                    </Button>
                  </div>
                </div>

                {!checkingLocalAssets && availableLocalAssets.length === 0 ? (
                  <p className="field__hint" role="status">
                    Nenhum vídeo local <code>.mp4</code> disponível neste ambiente. Para cursos publicados no Firebase Hosting, utilize a aba de Playlist/Links do YouTube.
                  </p>
                ) : localPairings.length === 0 ? (
                  <p className="field__hint" role="status">
                    Nenhuma aula local pré-selecionada. Use <strong>Auto-parear (.mp4)</strong> ou <strong>Adicionar Aula</strong> e clique em <strong>Vincular à estrutura</strong> para incluir aulas no curso.
                  </p>
                ) : (
                  <>
                    <div className="course-ingestion__table-wrap">
                      <table className="course-ingestion__table" aria-label="Pareamento de vídeos locais">
                        <thead>
                          <tr>
                            <th scope="col">#</th>
                            <th scope="col">Aula da Trilha</th>
                            <th scope="col">Arquivo .mp4 (public/videos/)</th>
                            <th scope="col">
                              <span className="visually-hidden">Remover</span>
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {localPairings.map((row, idx) => (
                            <tr key={row.id}>
                              <td>{String(idx + 1).padStart(2, "0")}</td>
                              <td>
                                <input
                                  type="text"
                                  className="field__input course-ingestion__inline-input"
                                  value={row.title}
                                  aria-label={`Nome da aula ${idx + 1}`}
                                  onChange={(event) => handleLocalPairingChange(idx, "title", event.target.value)}
                                />
                              </td>
                              <td>
                                <select
                                  className="field__input field__select course-ingestion__inline-select"
                                  value={row.file}
                                  aria-label={`Arquivo MP4 da aula ${idx + 1}`}
                                  onChange={(event) => handleLocalPairingChange(idx, "file", event.target.value)}
                                >
                                  {availableLocalAssets.map((asset) => (
                                    <option key={asset.file} value={asset.file}>
                                      {asset.file} ({asset.defaultTitle})
                                    </option>
                                  ))}
                                </select>
                              </td>
                              <td>
                                <button
                                  type="button"
                                  className="course-modal__close"
                                  aria-label={`Remover aula ${idx + 1}`}
                                  onClick={() => handleRemoveLocalRow(idx)}
                                >
                                  <Trash2 size={14} strokeWidth={1.8} aria-hidden="true" />
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    <div className="course-ingestion__local-toolbar">
                      <span className="field__hint">Revise os vídeos selecionados e vincule-os explicitamente à estrutura do curso.</span>
                      {!showPendingLocalNotice ? (
                        <div className="course-ingestion__local-actions">
                          <Button type="button" variant="neutral" size="sm" onClick={() => applyLocalPairings(false)}>
                            Vincular à estrutura
                          </Button>
                          {initialCourse && lessons.length > 0 && (
                            <Button type="button" variant="danger" size="sm" onClick={() => applyLocalPairings(true)}>
                              Substituir aulas…
                            </Button>
                          )}
                          <Button type="button" variant="neutral" size="sm" onClick={discardLocalPairings}>
                            Descartar seleção
                          </Button>
                        </div>
                      ) : (
                        <div
                          ref={pendingLocalNoticeRef}
                          className="course-ingestion__pending-notice"
                          tabIndex={-1}
                          aria-labelledby="course-local-pending-title"
                        >
                          <p id="course-local-pending-title" role="alert">
                            Há vídeos locais selecionados ainda não vinculados à estrutura. Escolha como continuar antes de salvar.
                          </p>
                          <div className="course-ingestion__local-actions">
                            <Button type="button" variant="neutral" size="sm" onClick={() => applyLocalPairings(false)}>
                              Vincular à estrutura
                            </Button>
                            {initialCourse && lessons.length > 0 && (
                              <Button type="button" variant="danger" size="sm" onClick={() => applyLocalPairings(true)}>
                                Substituir aulas…
                              </Button>
                            )}
                            <Button type="button" variant="neutral" size="sm" onClick={discardLocalPairings}>
                              Descartar seleção
                            </Button>
                          </div>
                        </div>
                      )}
                    </div>
                  </>
                )}
              </div>
            )}
          </section>

          <section className="course-editor-structure" aria-labelledby="course-structure-title">
            <header className="course-editor-structure__header">
              <div>
                <span className="eyebrow">Conteúdo do curso</span>
                <h3 id="course-structure-title">Módulos e aulas</h3>
                <p className="field__hint">A ordem e os vínculos são salvos no navegador deste usuário. O progresso das aulas preservadas permanece separado por curso.</p>
              </div>
              <Button type="button" variant="neutral" size="sm" onClick={handleAddModule}>
                <Plus size={15} aria-hidden="true" /> Adicionar módulo
              </Button>
            </header>

            {modules.length === 0 && (
              <p className="course-editor-structure__empty" role="status">Nenhum módulo ainda. Adicione um módulo para organizar as aulas.</p>
            )}

            <div className="course-editor-structure__modules">
              {modules.map((module, index) => (
                <article className="course-editor-module" key={module.id}>
                  <div className="course-editor-module__heading">
                    <strong>Módulo {index + 1}</strong>
                    <div className="course-ingestion__row-actions">
                      <button type="button" className="course-modal__close" aria-label={`Mover módulo ${module.title} para cima`} onClick={() => handleModuleMove(index, -1)} disabled={index === 0}>↑</button>
                      <button type="button" className="course-modal__close" aria-label={`Mover módulo ${module.title} para baixo`} onClick={() => handleModuleMove(index, 1)} disabled={index === modules.length - 1}>↓</button>
                      <button type="button" className="course-modal__close" aria-label={`Remover módulo ${module.title}`} onClick={() => handleRemoveModule(index)}>
                        <Trash2 size={14} aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                  <label className="field__label" htmlFor={`course-module-title-${index}`}>Título do módulo</label>
                  <input
                    id={`course-module-title-${index}`}
                    className="field__input"
                    value={module.title}
                    onChange={(event) => handleModuleChange(index, "title", event.target.value)}
                  />
                  <label className="field__label" htmlFor={`course-module-description-${index}`}>Resumo do módulo</label>
                  <textarea
                    id={`course-module-description-${index}`}
                    className="field__input course-modal__textarea"
                    rows={2}
                    value={module.description ?? ""}
                    onChange={(event) => handleModuleChange(index, "description", event.target.value)}
                  />
                </article>
              ))}
            </div>

            <div className="course-editor-structure__lessons-header">
              <h4>Aulas ({lessons.length})</h4>
              <Button type="button" variant="neutral" size="sm" onClick={handleAddLesson}>
                <Plus size={15} aria-hidden="true" /> Adicionar aula
              </Button>
            </div>
            {lessons.length === 0 ? (
              <p className="course-editor-structure__empty" role="status">Nenhuma aula adicionada. Cursos sem aulas ficam como rascunho e não podem ser selecionados.</p>
            ) : (
              <ol className="course-editor-structure__lessons">
                {lessons.map((lesson, index) => (
                  <li className="course-editor-lesson" key={lesson.id}>
                    <div className="course-editor-lesson__heading">
                      <strong>Aula {index + 1}</strong>
                      <div className="course-ingestion__row-actions">
                        <button type="button" className="course-modal__close" aria-label={`Mover aula ${lesson.title} para cima`} onClick={() => handleLessonMove(index, -1)} disabled={index === 0}>↑</button>
                        <button type="button" className="course-modal__close" aria-label={`Mover aula ${lesson.title} para baixo`} onClick={() => handleLessonMove(index, 1)} disabled={index === lessons.length - 1}>↓</button>
                        <button type="button" className="course-modal__close" aria-label={`Remover aula ${lesson.title}`} onClick={() => handleRemoveLesson(index)}>
                          <Trash2 size={14} aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                    <label className="field__label" htmlFor={`course-lesson-title-${index}`}>Título da aula</label>
                    <input
                      id={`course-lesson-title-${index}`}
                      className="field__input"
                      value={lesson.title}
                      onChange={(event) => handleLessonChange(index, "title", event.target.value)}
                    />
                    <label className="field__label" htmlFor={`course-lesson-description-${index}`}>Resumo da aula</label>
                    <textarea
                      id={`course-lesson-description-${index}`}
                      className="field__input course-modal__textarea"
                      rows={2}
                      value={lesson.description ?? ""}
                      onChange={(event) => handleLessonChange(index, "description", event.target.value)}
                    />
                    <label className="field__label" htmlFor={`course-lesson-module-${index}`}>Módulo</label>
                    <select
                      id={`course-lesson-module-${index}`}
                      className="field__input field__select"
                      value={lesson.moduleId ?? modules[0]?.id ?? ""}
                      onChange={(event) => handleLessonChange(index, "moduleId", event.target.value)}
                      disabled={modules.length === 0}
                    >
                      {modules.map((module) => <option key={module.id} value={module.id}>{module.title}</option>)}
                    </select>
                    {lesson.source === "local-mp4" ? (
                      <p className="field__hint">Vídeo local: <code>{lesson.localFile}</code></p>
                    ) : (
                      <>
                        <label className="field__label" htmlFor={`course-lesson-video-${index}`}>Link ou ID do vídeo YouTube (opcional)</label>
                        <input
                          id={`course-lesson-video-${index}`}
                          className="field__input"
                          type="url"
                          value={lesson.videoUrl}
                          placeholder="https://youtu.be/… ou ID de 11 caracteres"
                          onChange={(event) => handleLessonChange(index, "videoUrl", event.target.value)}
                        />
                        <span className="field__hint">
                          {lesson.videoUrl.trim()
                            ? (extractYouTubeVideoId(lesson.videoUrl) ? `ID: ${extractYouTubeVideoId(lesson.videoUrl)}` : "O link será validado ao salvar.")
                            : "Sem vídeo: a conclusão poderá ser manual."}
                        </span>
                      </>
                    )}
                  </li>
                ))}
              </ol>
            )}
          </section>

          {formError && <p className="field__error" role="alert">{formError}</p>}

          <div className="course-modal__actions">
            <Button type="button" variant="neutral" onClick={onClose}>
              Cancelar
            </Button>
            <Button type="submit" variant="primary" disabled={saving} aria-busy={saving}>
              {saving ? "Salvando…" : initialCourse ? "Salvar alterações" : "Salvar trilha"}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
