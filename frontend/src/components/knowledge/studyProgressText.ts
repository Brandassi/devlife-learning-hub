import type { ConceptStatus } from "../../types/Concept";
import type { LessonProgressMode } from "../../services/videoService";

export function getStudyProgressHint(
  status: ConceptStatus,
  watchedPercent: number,
  hasVideo: boolean,
  mode: LessonProgressMode,
): string {
  if (status === "COMPLETED") {
    return "Concluído com sucesso.";
  }

  if (!hasVideo || mode === "manual") {
    return "Conclusão manual ao finalizar seus estudos. A reprodução não é medida neste modo.";
  }

  if (mode === "position") {
    return `Posição do vídeo: ${Math.floor(watchedPercent)}%. Este modo salva a posição do player, não a cobertura efetivamente assistida.`;
  }

  if (status === "IN_PROGRESS") {
    return `Cobertura assistida: ${Math.floor(watchedPercent)}% · conclusão automática ao atingir 98% de reprodução efetiva.`;
  }

  return "A cobertura é medida durante a reprodução; a aula conclui automaticamente ao atingir 98% de reprodução efetiva.";
}
