import Search from "./Search";

interface CommandBarProps {
  onClose: () => void;
}

export default function CommandBar({ onClose }: CommandBarProps) {
  return (
    <div className="command-bar" onMouseDown={onClose}>
      <div
        className="command-bar__panel"
        role="dialog"
        aria-modal="true"
        aria-label="Barra de comandos"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <Search
          autoFocus
          placeholder="Buscar conceitos, notas, conteúdo e recursos"
          onNavigate={onClose}
        />
      </div>
    </div>
  );
}
