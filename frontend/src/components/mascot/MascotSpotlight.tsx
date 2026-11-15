import { CheckCircle2, Sparkles, Trophy } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useThemePreview } from "../../platform/theme/themePreview";

type MascotVariant = "hero" | "empty-state" | "achievement";

interface MascotSpotlightProps {
  variant: MascotVariant;
  title: string;
  text?: string;
}

// Every image dropped into assets/mascot, by file name without extension. With none there yet this is an empty map,
// and each variant falls back to a labelled slot.
const files = import.meta.glob<string>("../../assets/mascot/*.{png,webp,svg}", { eager: true, query: "?url", import: "default" });

const urls = new Map<string, string>();

for (const [path, url] of Object.entries(files)) {
  const name = path.split("/").pop()?.replace(/\.(png|webp|svg)$/, "");

  if (name !== undefined && !urls.has(name)) {
    urls.set(name, url);
  }
}

// Which file each slot wants, best first.
const WANTS: Record<MascotVariant, readonly string[]> = {
  hero: ["cb-hero"],
  "empty-state": ["cb-empty", "cb-hero"],
  achievement: ["cb-congrats", "cb-hero"],
};

const ICONS: Record<MascotVariant, LucideIcon> = {
  hero: Sparkles,
  "empty-state": CheckCircle2,
  achievement: Trophy,
};

function imageFor(variant: MascotVariant): string | null {
  for (const name of WANTS[variant]) {
    const url = urls.get(name);

    if (url !== undefined) {
      return url;
    }
  }

  return null;
}

// The company mascot in three places: a quiet banner on the home page, the "all clear" state of an empty list and a
// congratulation when a lesson is completed. It only exists in the theme preview: with the preview off it renders
// nothing, so the default app has no trace of it.
export default function MascotSpotlight({ variant, title, text }: MascotSpotlightProps) {
  const preview = useThemePreview();

  if (!preview) {
    return null;
  }

  const image = imageFor(variant);
  const Icon = ICONS[variant];

  return (
    <aside className={`mascot mascot--${variant}`} aria-label={title}>
      <div className={`mascot__art${image === null ? " mascot__art--slot" : ""}`} aria-hidden="true">
        {image === null ? <Icon size={variant === "empty-state" ? 32 : 24} strokeWidth={1.5} /> : <img src={image} alt="" loading="lazy" />}
      </div>

      <div className="mascot__copy">
        <p className="mascot__title">{title}</p>

        {text && <p className="mascot__text">{text}</p>}
      </div>
    </aside>
  );
}
