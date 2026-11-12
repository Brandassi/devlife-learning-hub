import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import ReviewSession from "../../components/review/ReviewSession";
import Breadcrumb from "../../components/ui/Breadcrumb";
import { paths } from "../../routes";
import { planReviewSession } from "../../services/reviewSessionService";

export default function Review() {
  const [searchParams] = useSearchParams();
  const conceptId = searchParams.get("concept") ?? undefined;
  // Planned once per concept and round: the queue changes while a session runs.
  const [round, setRound] = useState(0);
  const plan = useMemo(
    () => planReviewSession(conceptId),
    // A new round plans a new session from the updated queue.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [conceptId, round],
  );

  return (
    <>
      <Breadcrumb items={[{ label: "Início", to: paths.home }]} />

      <h1 className="page-title">Sessão de revisão</h1>

      <p className="page-subtitle">
        {conceptId
          ? "Teste o que você lembra sobre este conceito."
          : "Os conceitos com menor pontuação de revisão vêm primeiro."}
      </p>

      {plan.length === 0 ? (
        <p className="study-section__empty">
          {conceptId
            ? "Este conceito ainda não tem perguntas de revisão."
            : "Nada para revisar no momento."}{" "}
          <Link to={paths.home}>Voltar ao início</Link>
        </p>
      ) : (
        <ReviewSession
          key={round}
          plan={plan}
          onRestart={() => setRound((previous) => previous + 1)}
        />
      )}
    </>
  );
}
