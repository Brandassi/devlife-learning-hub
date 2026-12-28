import { Plus, X } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
import { useDialogFocus } from "../../hooks/useDialogFocus";
import { addCustomTerm, isTermDuplicate, updateCustomTerm } from "../../services/apprenticeGlossaryService";
import type { GlossaryTerm } from "../../types/glossary";

const NEW_CATEGORY = "__new__";

interface AddTermModalProps {
  categories: readonly string[];
  onClose: () => void;
  onCreated: (term: GlossaryTerm) => void;
  termToEdit?: GlossaryTerm;
}

type FieldName = "term" | "category" | "simpleDefinition" | "everydayAnalogy" | "technicalContext";
type Errors = Partial<Record<FieldName | "form", string>>;

export default function AddTermModal({ categories, onClose, onCreated, termToEdit }: AddTermModalProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const firstInputRef = useRef<HTMLInputElement>(null);
  const [term, setTerm] = useState(termToEdit?.term ?? "");
  const [categoryChoice, setCategoryChoice] = useState(termToEdit?.category ?? categories[0] ?? NEW_CATEGORY);
  const [newCategory, setNewCategory] = useState("");
  const [simpleDefinition, setSimpleDefinition] = useState(termToEdit?.simpleDefinition ?? "");
  const [everydayAnalogy, setEverydayAnalogy] = useState(termToEdit?.everydayAnalogy ?? "");
  const [technicalContext, setTechnicalContext] = useState(termToEdit?.technicalContext ?? "");
  const [codeSnippet, setCodeSnippet] = useState(termToEdit?.codeSnippet ?? "");
  const [errors, setErrors] = useState<Errors>({});
  const [submitting, setSubmitting] = useState(false);
  const inFlightRef = useRef(false);

  const handleClose = () => {
    if (inFlightRef.current) return;
    onClose();
  };

  useDialogFocus(dialogRef, handleClose, true, firstInputRef);

  const category = categoryChoice === NEW_CATEGORY ? newCategory : categoryChoice;
  const duplicate = term.trim() !== "" && isTermDuplicate(term, termToEdit?.id);

  const validate = (): Errors => {
    const found: Errors = {};

    if (!term.trim()) found.term = "Informe o termo ou conceito.";
    else if (isTermDuplicate(term, termToEdit?.id)) found.term = "Já existe um conceito com esse nome.";
    if (!category.trim()) found.category = "Escolha ou informe uma categoria.";
    if (!simpleDefinition.trim()) found.simpleDefinition = "Explique o conceito em linguagem simples.";
    if (!everydayAnalogy.trim()) found.everydayAnalogy = "Escreva uma analogia do cotidiano.";
    if (!technicalContext.trim()) found.technicalContext = "Informe onde o conceito aparece no dia a dia.";

    return found;
  };

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (inFlightRef.current) {
      return;
    }

    const found = validate();
    setErrors(found);

    if (Object.keys(found).length > 0) {
      const first = dialogRef.current?.querySelector<HTMLElement>("[aria-invalid='true']");
      first?.focus();
      return;
    }

    inFlightRef.current = true;
    setSubmitting(true);
    try {
      const input = { term, category, simpleDefinition, everydayAnalogy, technicalContext, codeSnippet };
      onCreated(termToEdit ? updateCustomTerm(termToEdit.id, input) : addCustomTerm(input));
    } catch (error) {
      inFlightRef.current = false;
      setSubmitting(false);
      setErrors({ form: error instanceof Error ? error.message : "Não foi possível salvar o conceito." });
    }
  };

  const termError = errors.term ?? (duplicate ? "Já existe um conceito com esse nome." : undefined);
  const describedBy = (name: FieldName) => (errors[name] || (name === "term" && termError) ? `glossary-${name}-error` : undefined);

  return (
    <div
      className="glossary-modal__backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) handleClose();
      }}
    >
      <div
        ref={dialogRef}
        className="glossary-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="glossary-modal-title"
        tabIndex={-1}
      >
        <header className="glossary-modal__header">
          <h2 id="glossary-modal-title">{termToEdit ? "Editar conceito autoral" : "Novo conceito autoral"}</h2>
          <button type="button" className="glossary-modal__close" onClick={handleClose} aria-label="Fechar" disabled={submitting}>
            <X size={18} aria-hidden="true" />
          </button>
        </header>

        <form className="glossary-form" onSubmit={onSubmit} noValidate>
          <div className="glossary-form__field">
            <label htmlFor="glossary-term">Termo / Conceito</label>
            <input
              id="glossary-term"
              ref={firstInputRef}
              type="text"
              value={term}
              placeholder="Ex.: Circuit Breaker, Dead Letter Queue"
              maxLength={80}
              aria-required="true"
              aria-invalid={termError ? "true" : undefined}
              aria-describedby={describedBy("term")}
              onChange={(event) => {
                setTerm(event.target.value);
                setErrors((current) => ({ ...current, term: undefined, form: undefined }));
              }}
            />
            {termError ? <p className="glossary-form__error" id="glossary-term-error" role="alert">{termError}</p> : null}
          </div>

          <div className="glossary-form__field">
            <label htmlFor="glossary-category">Categoria</label>
            <select
              id="glossary-category"
              value={categoryChoice}
              aria-invalid={errors.category && categoryChoice !== NEW_CATEGORY ? "true" : undefined}
              onChange={(event) => {
                setCategoryChoice(event.target.value);
                setErrors((current) => ({ ...current, category: undefined, form: undefined }));
              }}
            >
              {categories.map((item) => <option key={item} value={item}>{item}</option>)}
              <option value={NEW_CATEGORY}>+ Criar nova categoria…</option>
            </select>
            {categoryChoice === NEW_CATEGORY ? (
              <input
                type="text"
                value={newCategory}
                maxLength={40}
                placeholder="Nome da nova categoria"
                aria-label="Nome da nova categoria"
                aria-required="true"
                aria-invalid={errors.category ? "true" : undefined}
                aria-describedby={describedBy("category")}
                onChange={(event) => {
                  setNewCategory(event.target.value);
                  setErrors((current) => ({ ...current, category: undefined, form: undefined }));
                }}
              />
            ) : null}
            {errors.category ? <p className="glossary-form__error" id="glossary-category-error" role="alert">{errors.category}</p> : null}
          </div>

          <div className="glossary-form__field">
            <label htmlFor="glossary-simple">O que é em linguagem simples</label>
            <textarea
              id="glossary-simple"
              rows={3}
              value={simpleDefinition}
              aria-required="true"
              aria-invalid={errors.simpleDefinition ? "true" : undefined}
              aria-describedby={describedBy("simpleDefinition")}
              onChange={(event) => setSimpleDefinition(event.target.value)}
            />
            {errors.simpleDefinition ? <p className="glossary-form__error" id="glossary-simpleDefinition-error" role="alert">{errors.simpleDefinition}</p> : null}
          </div>

          <div className="glossary-form__field">
            <label htmlFor="glossary-analogy">Analogia do cotidiano</label>
            <textarea
              id="glossary-analogy"
              rows={3}
              value={everydayAnalogy}
              aria-required="true"
              aria-invalid={errors.everydayAnalogy ? "true" : undefined}
              aria-describedby={describedBy("everydayAnalogy")}
              onChange={(event) => setEverydayAnalogy(event.target.value)}
            />
            {errors.everydayAnalogy ? <p className="glossary-form__error" id="glossary-everydayAnalogy-error" role="alert">{errors.everydayAnalogy}</p> : null}
          </div>

          <div className="glossary-form__field">
            <label htmlFor="glossary-context">Onde vejo no dia a dia / Contexto técnico</label>
            <textarea
              id="glossary-context"
              rows={3}
              value={technicalContext}
              aria-required="true"
              aria-invalid={errors.technicalContext ? "true" : undefined}
              aria-describedby={describedBy("technicalContext")}
              onChange={(event) => setTechnicalContext(event.target.value)}
            />
            {errors.technicalContext ? <p className="glossary-form__error" id="glossary-technicalContext-error" role="alert">{errors.technicalContext}</p> : null}
          </div>

          <div className="glossary-form__field">
            <label htmlFor="glossary-code">Snippet de código / Exemplo prático <span>(opcional)</span></label>
            <textarea
              id="glossary-code"
              className="glossary-form__code"
              rows={4}
              value={codeSnippet}
              spellCheck={false}
              onChange={(event) => setCodeSnippet(event.target.value)}
            />
          </div>

          {errors.form ? <p className="glossary-form__error" role="alert">{errors.form}</p> : null}

          <div className="glossary-form__actions">
            <button type="button" className="glossary-filter" onClick={handleClose} disabled={submitting}>Cancelar</button>
            <button type="submit" className="glossary-form__submit" disabled={submitting} aria-busy={submitting}>
              <Plus size={16} aria-hidden="true" />
              {submitting ? "Salvando…" : termToEdit ? "Salvar alterações" : "Salvar conceito"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
