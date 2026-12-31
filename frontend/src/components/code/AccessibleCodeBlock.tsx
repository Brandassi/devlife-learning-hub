import { Check, Copy, WrapText } from "lucide-react";
import { useState } from "react";
import type { ReactNode, MouseEvent, KeyboardEvent } from "react";
import Button from "../ui/Button";

interface AccessibleCodeBlockProps {
  codeText: string;
  label: string;
  children: ReactNode;
}

export default function AccessibleCodeBlock({
  codeText,
  label,
  children,
}: AccessibleCodeBlockProps) {
  const [wrap, setWrap] = useState(false);
  const [copyState, setCopyState] = useState<"idle" | "copied" | "error">("idle");

  async function copyCode() {
    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error("A área de transferência não está disponível.");
      }

      await navigator.clipboard.writeText(codeText);
      setCopyState("copied");
    } catch (error) {
      console.error("[devlife] Falha ao copiar código:", error);
      setCopyState("error");
    }
  }

  function stopPropagation(event: MouseEvent<HTMLDivElement> | KeyboardEvent<HTMLDivElement>) {
    event.stopPropagation();
  }

  return (
    <div
      className="accessible-code-block"
      data-wrap={wrap}
      role="group"
      aria-label={`Controles do trecho: ${label}`}
      onClick={stopPropagation}
      onKeyDown={stopPropagation}
    >
      <div className="accessible-code-block__toolbar">
        <Button type="button" size="sm" variant="neutral" onClick={() => void copyCode()}>
          {copyState === "copied" ? (
            <>
              <Check size={14} aria-hidden="true" />
              Copiado!
            </>
          ) : (
            <>
              <Copy size={14} aria-hidden="true" />
              Copiar código
            </>
          )}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="neutral"
          aria-pressed={wrap}
          onClick={() => setWrap((current) => !current)}
        >
          {wrap ? <Check size={14} aria-hidden="true" /> : <WrapText size={14} aria-hidden="true" />}
          Quebrar linhas
        </Button>
        {copyState === "copied" && (
          <span className="accessible-code-block__status" role="status">
            Copiado!
          </span>
        )}
        {copyState === "error" && (
          <span className="accessible-code-block__error" role="alert">
            Não foi possível copiar. Verifique a permissão da área de transferência.
          </span>
        )}
      </div>
      {children}
    </div>
  );
}
