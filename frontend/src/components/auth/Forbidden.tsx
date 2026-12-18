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
        Você não tem acesso a esta área
      </h1>

      <p className="page-subtitle">
        O acesso depende das permissões do seu perfil. Se você acredita que deveria acessar esta página, fale com um administrador.
      </p>

      <Button to={mode ? startingPointFor(mode) : paths.home}>Voltar ao início</Button>
    </section>
  );
}
