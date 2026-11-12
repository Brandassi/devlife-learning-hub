import { useAuth } from "../../hooks/useAuth";
import { startingPointFor } from "../../platform/experience/experienceMode";
import { paths } from "../../routes";
import Button from "../ui/Button";

// Shown where a route is not for this person's role. It says so plainly and takes
// them to where they belong.
export default function Forbidden() {
  const { mode } = useAuth();

  return (
    <section className="forbidden" aria-labelledby="forbidden-title">
      <p className="eyebrow">Acesso restrito</p>

      <h1 className="page-title" id="forbidden-title">
        Esta área é só para administradores
      </h1>

      <p className="page-subtitle">
        Sua conta não tem permissão para ver esta página. Se você precisa de acesso, fale com um administrador do DevLife.
      </p>

      <Button to={mode ? startingPointFor(mode) : paths.home}>Voltar ao início</Button>
    </section>
  );
}
