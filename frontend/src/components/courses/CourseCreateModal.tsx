import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  Film,
  Link2,
  Plus,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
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
import CourseConfirmDialog from "./CourseConfirmDialog";

const CATEGORIES: readonly CourseCategory[] = [
  "Backend",
  "Frontend",
  "DevOps",
  "Arquitetura",
  "Banco de Dados",
  "Mobile",
];

const LEVELS: readonly CourseLevel[] = ["Iniciante", "Intermediário", "Avançado"];

type WizardStep = 1 | 2 | 3;

const WIZARD_STEPS: ReadonlyArray<{ step: WizardStep; title: string; subtitle: string }> = [
  { step: 1, title: "Dados Gerais", subtitle: "Identidade, nível e capa" },
  { step: 2, title: "Ingestão Automática", subtitle: "Playlist YouTube ou .mp4" },
  { step: 3, title: "Grade de Módulos e Aulas", subtitle: "Acordeões sob demanda" },
];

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

function isValidOptionalHttpsUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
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

  const [wizardStep, setWizardStep] = useState<WizardStep>(1);
  const [draftId, setDraftId] = useState(() => initialCourse?.id ?? makeStableId());
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<CourseCategory>("Backend");
  const [level, setLevel] = useState<CourseLevel>("Intermediário");
  const [description, setDescription] = useState("");
  const [slug, setSlug] = useState("");
  const [slugEdited, setSlugEdited] = useState(false);
  const [thumbnailUrl, setThumbnailUrl] = useState("");
  const [authorContact, setAuthorContact] = useState("");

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
  const [openModuleIds, setOpenModuleIds] = useState<Set<string>>(() => new Set());
  const [showPendingPlaylistNotice, setShowPendingPlaylistNotice] = useState(false);
  const [showPendingLocalNotice, setShowPendingLocalNotice] = useState(false);
  const [pendingConfirmAction, setPendingConfirmAction] = useState<{
    kind: "replace-playlist" | "replace-local";
    title: string;
    description: string;
  } | null>(null);

  const modulesRef = useRef(modules);
  const lessonsRef = useRef(lessons);
  const pendingPlaylistNoticeRef = useRef<HTMLDivElement>(null);
  const pendingLocalNoticeRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    modulesRef.current = modules;
    lessonsRef.current = lessons;
  }, [modules, lessons]);

  const [localPairings, setLocalPairings] = useState<LocalVideoPairingRow[]>([]);

  const [errors, setErrors] = useState<{
    title?: string;
    description?: string;
    slug?: string;
    thumbnailUrl?: string;
  }>({});

  useDialogFocus(dialogRef, onClose, open && pendingConfirmAction === null);

  useEffect(() => {
    if (!open) return;
    const course = initialCourse ?? null;
    const seededModules = course?.modules ?? [];
    // Reset the editable draft when the modal opens or switches records; this is intentional prop-to-form synchronization.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setWizardStep(1);
    setDraftId(course?.id ?? makeStableId());
    setTitle(course?.title ?? "");
    setCategory((course?.category as CourseCategory) ?? "Backend");
    setLevel(course?.level ?? "Intermediário");
    setDescription(course?.description ?? "");
    setSlug(course?.slug ?? "");
    setSlugEdited(Boolean(course));
    setThumbnailUrl(course?.thumbnailUrl ?? "");
    setAuthorContact(course?.authorName ?? "");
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
    setPendingConfirmAction(null);
    setErrors({});
    setModules(seededModules);
    setOpenModuleIds(seededModules[0] ? new Set([seededModules[0].id]) : new Set());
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

  function validateGeneralStep(): boolean {
    const trimmedTitle = title.trim();
    const trimmedDescription = description.trim();
    const effectiveSlug = slugifyCourseTitle(slug.trim() || trimmedTitle);

    const nextErrors: {
      title?: string;
      description?: string;
      slug?: string;
      thumbnailUrl?: string;
    } = {};
    if (!trimmedTitle) {
      nextErrors.title = "Informe o título do curso ou trilha.";
    }
    if (!trimmedDescription) {
      nextErrors.description = "Informe uma descrição didática para a trilha.";
    }
    if (!effectiveSlug) {
      nextErrors.slug = "Informe um identificador válido.";
    }
    if (!isValidOptionalHttpsUrl(thumbnailUrl)) {
      nextErrors.thumbnailUrl = "Informe uma URL HTTP/HTTPS válida para a imagem de capa.";
    }

    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  }

  function goToWizardStep(targetStep: WizardStep) {
    if (targetStep === wizardStep) return;
    if (targetStep > 1 && !validateGeneralStep()) {
      setWizardStep(1);
      return;
    }
    if (targetStep === 3) {
      if (playlistLessons.length > 0) {
        setWizardStep(2);
        setShowPendingPlaylistNotice(true);
        window.requestAnimationFrame(() => {
          pendingPlaylistNoticeRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
          pendingPlaylistNoticeRef.current?.focus({ preventScroll: true });
        });
        return;
      }
      if (localPairings.length > 0) {
        setWizardStep(2);
        setShowPendingLocalNotice(true);
        window.requestAnimationFrame(() => {
          pendingLocalNoticeRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
          pendingLocalNoticeRef.current?.focus({ preventScroll: true });
        });
        return;
      }
      if (playlistUrl.trim() && !extractYouTubePlaylistId(playlistUrl)) {
        setWizardStep(2);
        setPlaylistError("O endereço não contém um ID de playlist válido.");
        return;
      }
    }
    setWizardStep(targetStep);
  }

  function handleTitleChange(nextTitle: string) {
    setTitle(nextTitle);
    if (errors.title) setErrors((prev) => ({ ...prev, title: undefined }));
    if (!slugEdited) {
      setSlug(slugifyCourseTitle(nextTitle));
    }
  }

  function handleSlugChange(nextSlug: string) {
    setSlugEdited(true);
    if (errors.slug) setErrors((prev) => ({ ...prev, slug: undefined }));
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

  function toggleModuleAccordion(moduleId: string, nextOpen: boolean) {
    setOpenModuleIds((current) => {
      const next = new Set(current);
      if (nextOpen) next.add(moduleId);
      else next.delete(moduleId);
      return next;
    });
  }

  function handleAddModule() {
    const nextOrder = modules.length + 1;
    const newId = `${draftId}--module--${nextOrder}-${Date.now()}`;
    setModules((current) => [
      ...current,
      {
        id: newId,
        title: `Módulo ${nextOrder}`,
        order: nextOrder,
        lessonIds: [],
        description: "",
      },
    ]);
    setOpenModuleIds((current) => new Set(current).add(newId));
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
      setOpenModuleIds((current) => new Set(current).add(replacement.id));
    }
  }

  function handleAddLesson(preferredModuleId?: string) {
    let targetModule =
      (preferredModuleId ? modules.find((m) => m.id === preferredModuleId) : undefined) ??
      modules[0];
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
    setOpenModuleIds((current) => new Set(current).add(targetModule.id));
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

  function applyPlaylistItems(
    previewLessons: CourseVideoLesson[],
    replace: boolean,
    confirmed = false,
  ) {
    const currentModules = modulesRef.current;
    const currentLessons = lessonsRef.current;
    if (replace && !confirmed && currentLessons.length > 0) {
      setPendingConfirmAction({
        kind: "replace-playlist",
        title: "Substituir as aulas atuais?",
        description:
          "Aulas removidas sairão da jornada atual deste curso, mas o histórico local de progresso permanecerá preservado.",
      });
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
    setOpenModuleIds((current) => {
      const next = new Set(current);
      if (nextModules[0]) next.add(nextModules[0].id);
      return next;
    });
    setLessons(combined);
    setPlaylistLessons([]);
    setShowPendingPlaylistNotice(false);
    setFormError(null);
  }

  function applyPlaylistPreview(replace: boolean, confirmed = false) {
    applyPlaylistItems(playlistLessons, replace, confirmed);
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

  function applyLocalPairings(replace: boolean, confirmed = false) {
    if (replace && !confirmed && lessonsRef.current.length > 0) {
      setPendingConfirmAction({
        kind: "replace-local",
        title: "Substituir as aulas atuais?",
        description:
          "Aulas removidas sairão da jornada atual deste curso, mas o histórico local de progresso permanecerá preservado.",
      });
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
    if (linked.modules[0]) {
      setOpenModuleIds((current) => new Set(current).add(linked.modules[0].id));
    }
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

    if (!validateGeneralStep()) {
      setWizardStep(1);
      return;
    }

    const trimmedTitle = title.trim();
    const trimmedDescription = description.trim();
    const effectiveSlug = slugifyCourseTitle(slug.trim() || trimmedTitle);

    if (playlistLessons.length > 0) {
      setWizardStep(2);
      setShowPendingPlaylistNotice(true);
      window.requestAnimationFrame(() => {
        pendingPlaylistNoticeRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
        pendingPlaylistNoticeRef.current?.focus({ preventScroll: true });
      });
      return;
    }
    if (localPairings.length > 0) {
      setWizardStep(2);
      setShowPendingLocalNotice(true);
      window.requestAnimationFrame(() => {
        pendingLocalNoticeRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
        pendingLocalNoticeRef.current?.focus({ preventScroll: true });
      });
      return;
    }
    if (playlistUrl.trim() && !extractYouTubePlaylistId(playlistUrl)) {
      setWizardStep(2);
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
      setWizardStep(3);
      setFormError(resolved.error);
      const invalidLesson = lessons.find(
        (lesson) =>
          !lesson.title.trim() ||
          (lesson.source !== "local-mp4" &&
            Boolean(lesson.videoUrl.trim()) &&
            !extractYouTubeVideoId(lesson.videoUrl)),
      );
      const ownerModuleId = invalidLesson?.moduleId ?? modules[0]?.id;
      if (ownerModuleId) {
        setOpenModuleIds((current) => new Set(current).add(ownerModuleId));
      }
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
        authorName: authorContact.trim() || playlistInfo?.authorName || undefined,
        thumbnailUrl: thumbnailUrl.trim() || undefined,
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
  const playlistUrlInvalid = Boolean(playlistUrl.trim() && !detectedPlaylistId);
  const effectivePlaylistError =
    playlistError ?? (playlistUrlInvalid ? "Informe uma URL ou ID válido de playlist do YouTube (ex.: PL…)." : null);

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
            <span className="eyebrow">Catálogo de Capacitação · Etapa {wizardStep} de 3</span>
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

        <nav className="course-wizard-stepper" aria-label="Etapas de configuração do curso">
          <ol className="course-wizard-stepper__list">
            {WIZARD_STEPS.map((item) => {
              const isCurrent = wizardStep === item.step;
              const isCompleted = wizardStep > item.step;
              return (
                <li key={item.step} className="course-wizard-stepper__item">
                  <button
                    type="button"
                    className={`course-wizard-step${isCurrent ? " course-wizard-step--active" : ""}${
                      isCompleted ? " course-wizard-step--done" : ""
                    }`}
                    aria-current={isCurrent ? "step" : undefined}
                    onClick={() => goToWizardStep(item.step)}
                  >
                    <span className="course-wizard-step__num" aria-hidden="true">
                      {isCompleted ? <Check size={14} strokeWidth={2.5} /> : item.step}
                    </span>
                    <span className="course-wizard-step__text">
                      <strong>{item.title}</strong>
                      <small>{item.subtitle}</small>
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        </nav>

        <form className="course-modal__form" onSubmit={handleSubmit} noValidate>
          {wizardStep === 1 && (
            <section className="course-wizard-panel" aria-label="Etapa 1: Dados Gerais">
              <div className="field" data-invalid={errors.title ? "true" : undefined}>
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

              <div className="field" data-invalid={errors.slug ? "true" : undefined}>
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
                  aria-describedby={
                    initialCourse
                      ? "course-slug-hint"
                      : errors.slug
                        ? "course-slug-error"
                        : undefined
                  }
                  aria-invalid={errors.slug ? "true" : undefined}
                />
                {initialCourse && (
                  <span id="course-slug-hint" className="field__hint">
                    Identificador estável: não muda ao renomear o curso.
                  </span>
                )}
                {errors.slug && (
                  <span id="course-slug-error" className="field__error" role="alert">
                    {errors.slug}
                  </span>
                )}
              </div>

              <div className="field" data-invalid={errors.description ? "true" : undefined}>
                <label className="field__label" htmlFor="course-description">
                  Descrição do Curso
                </label>
                <textarea
                  id="course-description"
                  className="field__input course-modal__textarea"
                  rows={3}
                  placeholder="Resumo didático dos módulos, aulas práticas e objetivos da formação."
                  value={description}
                  onChange={(event) => {
                    setDescription(event.target.value);
                    if (errors.description) setErrors((prev) => ({ ...prev, description: undefined }));
                  }}
                  aria-invalid={errors.description ? "true" : undefined}
                  aria-describedby={errors.description ? "course-description-error" : undefined}
                />
                {errors.description && (
                  <span id="course-description-error" className="field__error" role="alert">
                    {errors.description}
                  </span>
                )}
              </div>

              <div className="course-modal__row">
                <div className="field" data-invalid={errors.thumbnailUrl ? "true" : undefined}>
                  <label className="field__label" htmlFor="course-thumbnail-url">
                    URL da Capa (opcional)
                  </label>
                  <input
                    id="course-thumbnail-url"
                    className="field__input"
                    type="url"
                    placeholder="https://exemplo.com/capa-trilha.webp"
                    value={thumbnailUrl}
                    onChange={(event) => {
                      setThumbnailUrl(event.target.value);
                      if (errors.thumbnailUrl) {
                        setErrors((prev) => ({ ...prev, thumbnailUrl: undefined }));
                      }
                    }}
                    aria-invalid={errors.thumbnailUrl ? "true" : undefined}
                    aria-describedby={errors.thumbnailUrl ? "course-thumbnail-error" : undefined}
                  />
                  {errors.thumbnailUrl && (
                    <span id="course-thumbnail-error" className="field__error" role="alert">
                      {errors.thumbnailUrl}
                    </span>
                  )}
                </div>

                <div className="field">
                  <label className="field__label" htmlFor="course-author-contact">
                    Instrutor / Contato de apoio (opcional)
                  </label>
                  <input
                    id="course-author-contact"
                    className="field__input"
                    type="text"
                    placeholder="Ex.: Squad Arquitetura · ramal / canal"
                    value={authorContact}
                    onChange={(event) => setAuthorContact(event.target.value)}
                  />
                </div>
              </div>
            </section>
          )}

          {wizardStep === 2 && (
            <section className="course-ingestion course-wizard-panel" aria-label="Ingestão inteligente de vídeos">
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
                    <div
                      className="field"
                      style={{ flex: 1 }}
                      data-invalid={effectivePlaylistError ? "true" : undefined}
                    >
                      <label className="field__label" htmlFor="course-youtube-playlist">
                        URL ou ID da Playlist do YouTube
                      </label>
                      <input
                        id="course-youtube-playlist"
                        className="field__input"
                        type="url"
                        placeholder="https://www.youtube.com/playlist?list=PL..."
                        value={playlistUrl}
                        onChange={(event) => {
                          setPlaylistUrl(event.target.value);
                          if (playlistError) setPlaylistError(null);
                        }}
                        aria-invalid={effectivePlaylistError ? "true" : undefined}
                        aria-describedby={
                          effectivePlaylistError
                            ? "course-youtube-playlist-error"
                            : "course-youtube-playlist-hint"
                        }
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
                        disabled={fetchingOembed || !playlistUrl.trim() || playlistUrlInvalid}
                        aria-busy={fetchingOembed}
                        onClick={() => void handleImportPlaylist()}
                      >
                        <Sparkles size={14} strokeWidth={1.8} aria-hidden="true" />
                        {fetchingOembed ? "Importando playlist…" : "Importar playlist"}
                      </Button>
                    </div>
                  </div>
                  <p id="course-youtube-playlist-hint" className="field__hint">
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

                  {effectivePlaylistError && (
                    <span id="course-youtube-playlist-error" className="field__error" role="alert">
                      {effectivePlaylistError}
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
                            {playlistLessons.map((lesson, idx) => {
                              const titleEmpty = !lesson.title.trim();
                              const errId = `playlist-preview-title-err-${idx}`;
                              return (
                                <tr key={lesson.id}>
                                  <td>{String(lesson.order).padStart(2, "0")}</td>
                                  <td>
                                    <input
                                      type="text"
                                      className="field__input course-ingestion__inline-input"
                                      value={lesson.title}
                                      aria-label={`Título da aula importada ${lesson.order}`}
                                      aria-invalid={titleEmpty ? "true" : undefined}
                                      aria-describedby={titleEmpty ? errId : undefined}
                                      onChange={(event) => handlePlaylistLessonTitle(idx, event.target.value)}
                                    />
                                    {titleEmpty && (
                                      <span id={errId} className="field__error" role="alert">
                                        Informe o título desta aula importada.
                                      </span>
                                    )}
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
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                      <ol className="course-ingestion__mobile-list" aria-label="Aulas importadas da playlist">
                        {playlistLessons.map((lesson, idx) => {
                          const titleEmpty = !lesson.title.trim();
                          const mobileErrId = `playlist-mobile-title-err-${idx}`;
                          return (
                            <li className="course-ingestion__mobile-card" key={`mobile:${lesson.id}`}>
                              <strong>Aula {String(lesson.order).padStart(2, "0")}</strong>
                              <label>
                                <span>Título da aula</span>
                                <input
                                  type="text"
                                  className="field__input course-ingestion__inline-input"
                                  value={lesson.title}
                                  aria-label={`Título da aula importada ${lesson.order}`}
                                  aria-invalid={titleEmpty ? "true" : undefined}
                                  aria-describedby={titleEmpty ? mobileErrId : undefined}
                                  onChange={(event) => handlePlaylistLessonTitle(idx, event.target.value)}
                                />
                              </label>
                              {titleEmpty && (
                                <span id={mobileErrId} className="field__error" role="alert">
                                  Informe o título desta aula importada.
                                </span>
                              )}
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
                          );
                        })}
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
                            {localPairings.map((row, idx) => {
                              const rowTitleEmpty = !row.title.trim();
                              const rowErrId = `local-pairing-title-err-${idx}`;
                              return (
                                <tr key={row.id}>
                                  <td>{String(idx + 1).padStart(2, "0")}</td>
                                  <td>
                                    <input
                                      type="text"
                                      className="field__input course-ingestion__inline-input"
                                      value={row.title}
                                      aria-label={`Nome da aula ${idx + 1}`}
                                      aria-invalid={rowTitleEmpty ? "true" : undefined}
                                      aria-describedby={rowTitleEmpty ? rowErrId : undefined}
                                      onChange={(event) => handleLocalPairingChange(idx, "title", event.target.value)}
                                    />
                                    {rowTitleEmpty && (
                                      <span id={rowErrId} className="field__error" role="alert">
                                        Informe o título da aula local.
                                      </span>
                                    )}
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
                              );
                            })}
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

              <p className="field__hint" role="status">
                Grade atual preparada: <strong>{modules.length}</strong> {modules.length === 1 ? "módulo" : "módulos"} e{" "}
                <strong>{lessons.length}</strong> {lessons.length === 1 ? "aula" : "aulas"}. Avance para a Etapa 3 para organizar em acordeões.
              </p>
            </section>
          )}

          {wizardStep === 3 && (
            <section className="course-editor-structure course-wizard-panel" aria-labelledby="course-structure-title">
              <header className="course-editor-structure__header">
                <div>
                  <span className="eyebrow">Conteúdo do curso · {lessons.length} aulas</span>
                  <h3 id="course-structure-title">Módulos e aulas</h3>
                  <p className="field__hint">
                    Abra cada módulo sob demanda para editar ou reordenar suas aulas. O progresso das aulas preservadas permanece separado por curso.
                  </p>
                </div>
                <div className="course-ingestion__local-actions">
                  <Button type="button" variant="neutral" size="sm" onClick={handleAddModule}>
                    <Plus size={15} aria-hidden="true" /> Adicionar módulo
                  </Button>
                  <Button type="button" variant="neutral" size="sm" onClick={() => handleAddLesson()}>
                    <Plus size={15} aria-hidden="true" /> Adicionar aula
                  </Button>
                </div>
              </header>

              {modules.length === 0 ? (
                <p className="course-editor-structure__empty" role="status">
                  Nenhum módulo ainda. Adicione um módulo ou aula para estruturar esta trilha (cursos sem aulas ficam como rascunho).
                </p>
              ) : (
                <div className="course-editor-structure__modules">
                  {modules.map((module, moduleIndex) => {
                    const isOpen = openModuleIds.has(module.id);
                    const moduleLessons = lessons
                      .map((lesson, globalIdx) => ({ lesson, globalIdx }))
                      .filter(({ lesson }) => (lesson.moduleId ?? modules[0]?.id) === module.id);
                    const modTitleEmpty = !module.title.trim();
                    const modErrId = `course-module-title-err-${moduleIndex}`;

                    return (
                      <details
                        key={module.id}
                        className="course-module-accordion"
                        open={isOpen}
                        onToggle={(event) => toggleModuleAccordion(module.id, event.currentTarget.open)}
                      >
                        <summary className="course-module-accordion__summary">
                          <span className="course-module-accordion__title-wrap">
                            <ChevronDown size={16} className="course-module-accordion__chevron" aria-hidden="true" />
                            <strong>
                              Módulo {moduleIndex + 1} · {module.title.trim() || "Sem título"}
                            </strong>
                          </span>
                          <span className="course-module-accordion__count">
                            {moduleLessons.length} {moduleLessons.length === 1 ? "aula" : "aulas"}
                          </span>
                        </summary>

                        {isOpen && (
                          <div className="course-module-accordion__body">
                            <div className="course-editor-module__heading">
                              <span>Configurações do módulo</span>
                              <div className="course-ingestion__row-actions">
                                <button
                                  type="button"
                                  className="course-modal__close"
                                  aria-label={`Mover módulo ${module.title} para cima`}
                                  onClick={() => handleModuleMove(moduleIndex, -1)}
                                  disabled={moduleIndex === 0}
                                >
                                  ↑
                                </button>
                                <button
                                  type="button"
                                  className="course-modal__close"
                                  aria-label={`Mover módulo ${module.title} para baixo`}
                                  onClick={() => handleModuleMove(moduleIndex, 1)}
                                  disabled={moduleIndex === modules.length - 1}
                                >
                                  ↓
                                </button>
                                <button
                                  type="button"
                                  className="course-modal__close"
                                  aria-label={`Remover módulo ${module.title}`}
                                  onClick={() => handleRemoveModule(moduleIndex)}
                                >
                                  <Trash2 size={14} aria-hidden="true" />
                                </button>
                              </div>
                            </div>

                            <div className="field" data-invalid={modTitleEmpty ? "true" : undefined}>
                              <label className="field__label" htmlFor={`course-module-title-${moduleIndex}`}>
                                Título do módulo
                              </label>
                              <input
                                id={`course-module-title-${moduleIndex}`}
                                className="field__input"
                                value={module.title}
                                aria-invalid={modTitleEmpty ? "true" : undefined}
                                aria-describedby={modTitleEmpty ? modErrId : undefined}
                                onChange={(event) => handleModuleChange(moduleIndex, "title", event.target.value)}
                              />
                              {modTitleEmpty && (
                                <span id={modErrId} className="field__error" role="alert">
                                  Informe um título para o módulo {moduleIndex + 1}.
                                </span>
                              )}
                            </div>

                            <div className="field">
                              <label className="field__label" htmlFor={`course-module-description-${moduleIndex}`}>
                                Resumo do módulo (opcional)
                              </label>
                              <textarea
                                id={`course-module-description-${moduleIndex}`}
                                className="field__input course-modal__textarea"
                                rows={2}
                                value={module.description ?? ""}
                                onChange={(event) =>
                                  handleModuleChange(moduleIndex, "description", event.target.value)
                                }
                              />
                            </div>

                            <div className="course-editor-structure__lessons-header">
                              <h4>Aulas deste módulo ({moduleLessons.length})</h4>
                              <Button
                                type="button"
                                variant="neutral"
                                size="sm"
                                onClick={() => handleAddLesson(module.id)}
                              >
                                <Plus size={14} aria-hidden="true" /> Nova aula neste módulo
                              </Button>
                            </div>

                            {moduleLessons.length === 0 ? (
                              <p className="course-editor-structure__empty" role="status">
                                Nenhuma aula vinculada a este módulo ainda.
                              </p>
                            ) : (
                              <ol className="course-editor-structure__lessons">
                                {moduleLessons.map(({ lesson, globalIdx }) => {
                                  const lessonTitleEmpty = !lesson.title.trim();
                                  const lessonTitleErrId = `course-lesson-title-err-${globalIdx}`;
                                  const rawUrl = lesson.videoUrl.trim();
                                  const extractedId = rawUrl ? extractYouTubeVideoId(rawUrl) : null;
                                  const lessonVideoInvalid =
                                    lesson.source !== "local-mp4" && Boolean(rawUrl) && !extractedId;
                                  const lessonVideoErrId = `course-lesson-video-err-${globalIdx}`;
                                  const lessonVideoHintId = `course-lesson-video-hint-${globalIdx}`;

                                  return (
                                    <li className="course-editor-lesson" key={lesson.id}>
                                      <div className="course-editor-lesson__heading">
                                        <strong>Aula {globalIdx + 1}</strong>
                                        <div className="course-ingestion__row-actions">
                                          <button
                                            type="button"
                                            className="course-modal__close"
                                            aria-label={`Mover aula ${lesson.title} para cima`}
                                            onClick={() => handleLessonMove(globalIdx, -1)}
                                            disabled={globalIdx === 0}
                                          >
                                            ↑
                                          </button>
                                          <button
                                            type="button"
                                            className="course-modal__close"
                                            aria-label={`Mover aula ${lesson.title} para baixo`}
                                            onClick={() => handleLessonMove(globalIdx, 1)}
                                            disabled={globalIdx === lessons.length - 1}
                                          >
                                            ↓
                                          </button>
                                          <button
                                            type="button"
                                            className="course-modal__close"
                                            aria-label={`Remover aula ${lesson.title}`}
                                            onClick={() => handleRemoveLesson(globalIdx)}
                                          >
                                            <Trash2 size={14} aria-hidden="true" />
                                          </button>
                                        </div>
                                      </div>

                                      <div className="field" data-invalid={lessonTitleEmpty ? "true" : undefined}>
                                        <label className="field__label" htmlFor={`course-lesson-title-${globalIdx}`}>
                                          Título da aula
                                        </label>
                                        <input
                                          id={`course-lesson-title-${globalIdx}`}
                                          className="field__input"
                                          value={lesson.title}
                                          aria-invalid={lessonTitleEmpty ? "true" : undefined}
                                          aria-describedby={lessonTitleEmpty ? lessonTitleErrId : undefined}
                                          onChange={(event) =>
                                            handleLessonChange(globalIdx, "title", event.target.value)
                                          }
                                        />
                                        {lessonTitleEmpty && (
                                          <span id={lessonTitleErrId} className="field__error" role="alert">
                                            Informe o título da aula {globalIdx + 1}.
                                          </span>
                                        )}
                                      </div>

                                      <div className="field">
                                        <label className="field__label" htmlFor={`course-lesson-description-${globalIdx}`}>
                                          Resumo da aula (opcional)
                                        </label>
                                        <textarea
                                          id={`course-lesson-description-${globalIdx}`}
                                          className="field__input course-modal__textarea"
                                          rows={2}
                                          value={lesson.description ?? ""}
                                          onChange={(event) =>
                                            handleLessonChange(globalIdx, "description", event.target.value)
                                          }
                                        />
                                      </div>

                                      <div className="field">
                                        <label className="field__label" htmlFor={`course-lesson-module-${globalIdx}`}>
                                          Módulo
                                        </label>
                                        <select
                                          id={`course-lesson-module-${globalIdx}`}
                                          className="field__input field__select"
                                          value={lesson.moduleId ?? modules[0]?.id ?? ""}
                                          onChange={(event) =>
                                            handleLessonChange(globalIdx, "moduleId", event.target.value)
                                          }
                                        >
                                          {modules.map((mod) => (
                                            <option key={mod.id} value={mod.id}>
                                              {mod.title}
                                            </option>
                                          ))}
                                        </select>
                                      </div>

                                      {lesson.source === "local-mp4" ? (
                                        <p className="field__hint">
                                          Vídeo local: <code>{lesson.localFile}</code>
                                        </p>
                                      ) : (
                                        <div className="field" data-invalid={lessonVideoInvalid ? "true" : undefined}>
                                          <label className="field__label" htmlFor={`course-lesson-video-${globalIdx}`}>
                                            Link ou ID do vídeo YouTube (opcional)
                                          </label>
                                          <input
                                            id={`course-lesson-video-${globalIdx}`}
                                            className="field__input"
                                            type="url"
                                            value={lesson.videoUrl}
                                            placeholder="https://youtu.be/… ou ID de 11 caracteres"
                                            aria-invalid={lessonVideoInvalid ? "true" : undefined}
                                            aria-describedby={
                                              lessonVideoInvalid ? lessonVideoErrId : lessonVideoHintId
                                            }
                                            onChange={(event) =>
                                              handleLessonChange(globalIdx, "videoUrl", event.target.value)
                                            }
                                          />
                                          {lessonVideoInvalid ? (
                                            <span id={lessonVideoErrId} className="field__error" role="alert">
                                              Informe uma URL válida do YouTube ou ID de 11 caracteres.
                                            </span>
                                          ) : (
                                            <span id={lessonVideoHintId} className="field__hint">
                                              {rawUrl
                                                ? `ID detectado: ${extractedId}`
                                                : "Sem vídeo: a conclusão poderá ser manual."}
                                            </span>
                                          )}
                                        </div>
                                      )}
                                    </li>
                                  );
                                })}
                              </ol>
                            )}
                          </div>
                        )}
                      </details>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {formError && <p className="field__error" role="alert">{formError}</p>}

          <div className="course-modal__actions course-wizard-footer">
            <div className="course-wizard-footer__left">
              <Button type="button" variant="neutral" onClick={onClose}>
                Cancelar
              </Button>
              {wizardStep > 1 && (
                <Button
                  type="button"
                  variant="neutral"
                  onClick={() => goToWizardStep((wizardStep - 1) as WizardStep)}
                >
                  <ArrowLeft size={15} aria-hidden="true" />
                  Voltar
                </Button>
              )}
            </div>

            <div className="course-wizard-footer__right">
              {wizardStep < 3 && (
                <Button
                  type="button"
                  variant="neutral"
                  onClick={() => goToWizardStep((wizardStep + 1) as WizardStep)}
                >
                  Avançar
                  <ArrowRight size={15} aria-hidden="true" />
                </Button>
              )}
              <Button type="submit" variant="primary" disabled={saving} aria-busy={saving}>
                {saving ? "Salvando…" : initialCourse ? "Salvar alterações" : "Salvar trilha"}
              </Button>
            </div>
          </div>
        </form>
      </div>

      <CourseConfirmDialog
        open={pendingConfirmAction !== null}
        title={pendingConfirmAction?.title ?? ""}
        description={pendingConfirmAction?.description ?? ""}
        confirmLabel="Confirmar substituição"
        confirmVariant="danger"
        onCancel={() => setPendingConfirmAction(null)}
        onConfirm={() => {
          const kind = pendingConfirmAction?.kind;
          setPendingConfirmAction(null);
          if (kind === "replace-playlist") {
            applyPlaylistPreview(true, true);
          } else if (kind === "replace-local") {
            applyLocalPairings(true, true);
          }
        }}
      />
    </div>
  );
}
