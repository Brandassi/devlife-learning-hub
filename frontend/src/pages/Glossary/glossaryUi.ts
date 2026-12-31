const CATEGORY_ACCENTS = new Map<string, string>([
  ["Redes & APIs", "#2563EB"],
  ["Arquitetura & Nuvem", "#0D9488"],
  ["Rotina de Engenharia", "#EA580C"],
  ["Java & Fundamentos", "#9333EA"],
]);

export function categoryAccent(category: string): string {
  return CATEGORY_ACCENTS.get(category) ?? "#0A84FF";
}

export function isEditableTarget(target: EventTarget | null): boolean {
  return target instanceof HTMLElement
    && (target.isContentEditable || target.matches("input, textarea, select"));
}
