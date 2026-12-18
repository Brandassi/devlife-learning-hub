import { paths } from "../../routes";
import Button from "./Button";
import SearchTrigger from "../search/SearchTrigger";

interface NotFoundProps {
  message?: string;
}

export default function NotFound({
  message = "Conteúdo não encontrado",
}: NotFoundProps) {
  return (
    <section className="not-found" aria-labelledby="not-found-title">
      <p className="eyebrow">Página indisponível</p>
      <h1 className="page-title" id="not-found-title">Página não encontrada</h1>
      <p className="page-subtitle">{message}</p>
      <div className="not-found__actions">
        <SearchTrigger label="Buscar no DevLife" />
        <Button to={paths.home} variant="primary">Voltar ao Início</Button>
      </div>
    </section>
  );
}
