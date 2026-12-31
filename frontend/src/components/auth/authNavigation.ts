export type AuthViewMode = "signin" | "create" | "forgot";

export function parseAuthModeParam(raw: string | null): AuthViewMode {
  if (raw === "criar" || raw === "create") return "create";
  if (raw === "recuperar" || raw === "forgot") return "forgot";
  return "signin";
}

export function serializeAuthModeParam(mode: AuthViewMode): string | null {
  if (mode === "create") return "criar";
  if (mode === "forgot") return "recuperar";
  return null;
}

export function extractAndScrubPasswordResetCode(
  locationSearch: string,
  pathname: string,
  replaceUrl: (cleanUrl: string) => void,
): string | null {
  const search = new URLSearchParams(locationSearch);
  const actionMode = search.get("mode");
  const rawCode = search.get("oobCode")?.trim() ?? "";
  if (actionMode !== "resetPassword" || !rawCode) {
    return null;
  }

  for (const sensitiveParam of ["mode", "oobCode", "apiKey", "continueUrl", "lang"]) {
    search.delete(sensitiveParam);
  }
  search.set("modo", "recuperar");
  const nextQuery = search.toString();
  replaceUrl(`${pathname}${nextQuery ? `?${nextQuery}` : ""}`);
  return rawCode;
}
