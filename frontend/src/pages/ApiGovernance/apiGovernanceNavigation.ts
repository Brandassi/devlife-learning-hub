export type GovernanceSection = "guide" | "audit";

export function resolveGovernanceSection(value: string | null): GovernanceSection {
  return value === "audit" ? "audit" : "guide";
}

export function normalizeGovernanceSearch(searchParams: URLSearchParams): URLSearchParams | null {
  const section = searchParams.get("secao");

  if (section === null || section === "audit") {
    return null;
  }

  const normalized = new URLSearchParams(searchParams);
  normalized.delete("secao");
  return normalized;
}
