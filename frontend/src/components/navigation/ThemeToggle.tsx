import { Moon, Sun } from "lucide-react";
import { toggleThemePreview, useThemePreview } from "../../platform/theme/themePreview";

export default function ThemeToggle() {
  const isLight = useThemePreview();
  const nextLabel = isLight ? "Modo escuro" : "Modo claro";

  return (
    <button
      type="button"
      className="theme-toggle"
      onClick={() => toggleThemePreview()}
      aria-label={`Alternar para ${nextLabel.toLowerCase()}`}
      title={`Alternar para ${nextLabel.toLowerCase()}`}
      data-theme-mode={isLight ? "light" : "dark"}
    >
      <span className="theme-toggle__icon" aria-hidden="true">
        {isLight ? <Moon size={16} strokeWidth={1.7} /> : <Sun size={16} strokeWidth={1.7} />}
      </span>
      <span className="theme-toggle__label">{nextLabel}</span>
    </button>
  );
}
