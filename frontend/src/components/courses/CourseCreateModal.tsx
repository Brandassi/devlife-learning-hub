import { Film, Link2, Plus, Sparkles, Trash2, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import {
  createCourse,
  extractYouTubePlaylistId,
  fetchYouTubeOEmbed,
  generatePlaylistLessons,
  getLocalVideoAssets,
  slugifyCourseTitle,
  type YouTubeOEmbedMetadata,
} from "../../services/courseService";
import type {
  Course,
  CourseCategory,
  CourseLevel,
  CourseVideoLesson,
  VideoIngestionSource,
} from "../../types/Course";
import { videoAssetUrl } from "../../utils/videoAssetUrl";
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
}

export default function CourseCreateModal({ open, onClose, onCreated }: CourseCreateModalProps) {
  const localAssets = useMemo(() => getLocalVideoAssets(), []);
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<CourseCategory>("Backend");
  const [level, setLevel] = useState<CourseLevel>("Intermediário");
  const [description, setDescription] = useState("");
  const [slug, setSlug] = useState("");
  const [slugEdited, setSlugEdited] = useState(false);

  const [videoSource, setVideoSource] = useState<VideoIngestionSource>("youtube-playlist");
  const [playlistUrl, setPlaylistUrl] = useState("");
  const [playlistCount, setPlaylistCount] = useState(6);
  const [playlistLessons, setPlaylistLessons] = useState<CourseVideoLesson[]>([]);
  const [playlistError, setPlaylistError] = useState<string | null>(null);
  const [oembedMeta, setOembedMeta] = useState<YouTubeOEmbedMetadata | null>(null);
  const [fetchingOembed, setFetchingOembed] = useState(false);

  const [localPairings, setLocalPairings] = useState<
    { id: string; title: string; file: string }[]
  >(() =>
    localAssets.slice(0, 4).map((asset, idx) => ({
      id: `local-${idx + 1}`,
      title: asset.defaultTitle,
      file: asset.file,
    })),
  );

  const [errors, setErrors] = useState<{ title?: string; description?: string; slug?: string }>({});

  useEffect(() => {
    if (!open) {
      return undefined;
    }

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.stopPropagation();
        onClose();
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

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
    const meta = await fetchYouTubeOEmbed(playlistUrl);
    setFetchingOembed(false);

    if (meta) {
      setOembedMeta(meta);
      if (!title.trim()) {
        handleTitleChange(meta.title);
      }
      if (!description.trim()) {
        setDescription(`Formação importada via YouTube (${meta.authorName}): ${meta.title}.`);
      }
    }

    const baseTitle = title.trim() || meta?.title || "Formação Técnica";
    const parsed = generatePlaylistLessons(playlistUrl, baseTitle, playlistCount);
    if (!parsed) {
      setPlaylistError("Informe uma URL ou ID válido de playlist do YouTube (ex.: youtube.com/playlist?list=PL...).");
      return;
    }
    setPlaylistLessons(
      parsed.lessons.map((lesson) => ({
        ...lesson,
        authorName: meta?.authorName,
        thumbnailUrl: meta?.thumbnailUrl,
      })),
    );
  }

  function handlePlaylistLessonTitle(index: number, nextLessonTitle: string) {
    setPlaylistLessons((current) =>
      current.map((item, idx) => (idx === index ? { ...item, title: nextLessonTitle } : item)),
    );
  }

  function handleAddLocalRow() {
    const nextIndex = localPairings.length;
    const asset = localAssets[nextIndex % Math.max(1, localAssets.length)];
    setLocalPairings((current) => [
      ...current,
      {
        id: `local-${Date.now()}-${nextIndex}`,
        title: asset?.defaultTitle ?? `Aula ${nextIndex + 1}`,
        file: asset?.file ?? "",
      },
    ]);
  }

  function handleAutoPairLocalVideos() {
    setLocalPairings(
      localAssets.slice(0, 8).map((asset, idx) => ({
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
          const matched = localAssets.find((asset) => asset.file === value);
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
    setLocalPairings((current) => current.filter((_, idx) => idx !== index));
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();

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

    let resolvedLessons: CourseVideoLesson[] = [];
    let resolvedPlaylistId: string | undefined;

    if (videoSource === "youtube-playlist") {
      if (playlistLessons.length > 0) {
        resolvedLessons = playlistLessons;
        resolvedPlaylistId = playlistLessons[0]?.playlistId;
      } else if (playlistUrl.trim()) {
        const generated = generatePlaylistLessons(playlistUrl, trimmedTitle, playlistCount);
        if (generated) {
          resolvedLessons = generated.lessons;
          resolvedPlaylistId = generated.playlistId;
        }
      }
    } else {
      resolvedLessons = localPairings
        .filter((row) => row.file && row.title.trim())
        .map((row, idx) => ({
          id: `${effectiveSlug}-aula-${idx + 1}`,
          order: idx + 1,
          title: row.title.trim(),
          source: "local-mp4" as const,
          localFile: row.file,
          videoUrl: videoAssetUrl(row.file),
        }));
    }

    const created = createCourse({
      title: trimmedTitle,
      category,
      level,
      description: trimmedDescription,
      slug: effectiveSlug,
      videoSource,
      youtubePlaylistUrl: playlistUrl.trim() || undefined,
      youtubePlaylistId: resolvedPlaylistId ?? (extractYouTubePlaylistId(playlistUrl) || undefined),
      authorName: oembedMeta?.authorName,
      thumbnailUrl: oembedMeta?.thumbnailUrl,
      lessons: resolvedLessons,
      lessonsCount: resolvedLessons.length > 0 ? resolvedLessons.length : undefined,
    });

    setTitle("");
    setCategory("Backend");
    setLevel("Intermediário");
    setDescription("");
    setSlug("");
    setSlugEdited(false);
    setPlaylistUrl("");
    setPlaylistLessons([]);
    setPlaylistError(null);
    setOembedMeta(null);
    setErrors({});

    onCreated?.(created);
    onClose();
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
        className="course-modal course-modal--wide"
        role="dialog"
        aria-modal="true"
        aria-labelledby="course-create-modal-title"
      >
        <header className="course-modal__header">
          <div>
            <span className="eyebrow">Catálogo de Capacitação</span>
            <h2 id="course-create-modal-title" className="course-modal__title">
              Novo Curso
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
              placeholder="Ex.: Arquitetura de Microsserviços com Spring Boot"
              value={title}
              onChange={(event) => handleTitleChange(event.target.value)}
              aria-invalid={errors.title ? "true" : undefined}
              autoFocus
            />
            {errors.title && (
              <span className="field__error" role="alert">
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
              aria-invalid={errors.slug ? "true" : undefined}
            />
            {errors.slug && (
              <span className="field__error" role="alert">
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
            />
            {errors.description && (
              <span className="field__error" role="alert">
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

              <div className="course-ingestion__tabs" role="tablist" aria-label="Fonte dos vídeos">
                <button
                  type="button"
                  role="tab"
                  aria-selected={videoSource === "youtube-playlist"}
                  className={`course-ingestion__tab${
                    videoSource === "youtube-playlist" ? " course-ingestion__tab--active" : ""
                  }`}
                  onClick={() => setVideoSource("youtube-playlist")}
                >
                  <Link2 size={14} strokeWidth={1.8} aria-hidden="true" />
                  Playlist do YouTube
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={videoSource === "local-mp4"}
                  className={`course-ingestion__tab${
                    videoSource === "local-mp4" ? " course-ingestion__tab--active" : ""
                  }`}
                  onClick={() => setVideoSource("local-mp4")}
                >
                  <Film size={14} strokeWidth={1.8} aria-hidden="true" />
                  Vídeos Locais (.mp4)
                </button>
              </div>
            </div>

            {videoSource === "youtube-playlist" ? (
              <div className="course-ingestion__panel">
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
                      max={50}
                      value={playlistCount}
                      onChange={(event) => setPlaylistCount(Number(event.target.value) || 1)}
                    />
                  </div>

                  <div className="course-ingestion__playlist-btn">
                    <Button
                      type="button"
                      variant="neutral"
                      size="sm"
                      disabled={fetchingOembed}
                      onClick={() => void handleImportPlaylist()}
                    >
                      <Sparkles size={14} strokeWidth={1.8} aria-hidden="true" />
                      {fetchingOembed ? "Consultando oEmbed…" : "Gerar Aulas da Playlist"}
                    </Button>
                  </div>
                </div>

                {(detectedPlaylistId || oembedMeta) && (
                  <p className="field__hint">
                    {detectedPlaylistId && (
                      <>
                        Playlist detectada: <code>{detectedPlaylistId}</code>
                      </>
                    )}
                    {oembedMeta && (
                      <>
                        {" "}
                        · Título oEmbed: <strong>{oembedMeta.title}</strong> ({oembedMeta.authorName})
                      </>
                    )}
                  </p>
                )}

                {playlistError && (
                  <span className="field__error" role="alert">
                    {playlistError}
                  </span>
                )}

                {playlistLessons.length > 0 && (
                  <div className="course-ingestion__table-wrap">
                    <table className="course-ingestion__table" aria-label="Aulas importadas da playlist">
                      <thead>
                        <tr>
                          <th scope="col">#</th>
                          <th scope="col">Título da Aula</th>
                          <th scope="col">Link Embutido</th>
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
                                aria-label={`Título da aula ${lesson.order}`}
                                onChange={(event) => handlePlaylistLessonTitle(idx, event.target.value)}
                              />
                            </td>
                            <td>
                              <code className="course-ingestion__code">{lesson.videoUrl}</code>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            ) : (
              <div className="course-ingestion__panel">
                <div className="course-ingestion__local-toolbar">
                  <span className="field__hint">
                    {localAssets.length} arquivos <code>.mp4</code> encontrados em <code>public/videos/</code>
                  </span>
                  <div className="course-ingestion__local-actions">
                    <Button type="button" variant="neutral" size="sm" onClick={handleAutoPairLocalVideos}>
                      <Sparkles size={14} strokeWidth={1.8} aria-hidden="true" />
                      Auto-parear (.mp4)
                    </Button>
                    <Button type="button" variant="neutral" size="sm" onClick={handleAddLocalRow}>
                      <Plus size={14} strokeWidth={1.8} aria-hidden="true" />
                      Adicionar Aula
                    </Button>
                  </div>
                </div>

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
                              {localAssets.map((asset) => (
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
              </div>
            )}
          </section>

          <div className="course-modal__actions">
            <Button type="button" variant="neutral" onClick={onClose}>
              Cancelar
            </Button>
            <Button type="submit" variant="primary">
              Salvar Trilha
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
