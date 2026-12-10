import { Search as SearchIcon } from "lucide-react";
import Button from "../ui/Button";
import { useCommandBar } from "./commandBarContext";

interface SearchTriggerProps {
  label?: string;
  title?: string;
}

const shortcut = /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘K" : "Ctrl K";

// Opens the command bar; typing never happens inline in this field.
export default function SearchTrigger({ label = "Buscar", title }: SearchTriggerProps) {
  const { open } = useCommandBar();

  return (
    <Button
      variant="neutral"
      subtle
      fullWidth
      className="search-trigger"
      onClick={open}
      title={title}
    >
      <SearchIcon size={16} strokeWidth={1.6} aria-hidden="true" />
      <span className="search-trigger__label">{label}</span>
      <kbd className="search-trigger__key">{shortcut}</kbd>
    </Button>
  );
}
