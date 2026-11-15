const lineColors: Record<string, string> = {
  fundamentals: "#0038D1",
  structures: "#10B981",
  collections: "#8B5CF6",
  oop: "#F59E0B",
  exceptions: "#EF4444",
  io: "#D97706",
  gui: "#06B6D4",
  threads: "#D946EF",
  jdbc: "#EAB308",
};

export function getMetroLineColor(areaId: string | undefined): string {
  return (areaId && lineColors[areaId]) || "#64748B";
}
