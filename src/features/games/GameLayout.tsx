import { Outlet, useNavigate, useOutletContext, useParams } from "react-router";
import { useGroup } from "../../app/GroupLayout";
import { games } from "../../data";
import type { GameDetails } from "../../data/repositories";
import { useData } from "../../data/useData";
import { Segmented } from "../../ui/controls";
import { BackLink, Status } from "../../ui/Screen";

type Context = { game: GameDetails; setGame: (game: GameDetails) => void };
export const useGame = () => useOutletContext<Context>();

export function GameLayout() {
  const { group } = useGroup();
  const { gameId = "" } = useParams();
  // Sem cache: a lista de presentes é salva por inteiro e não pode partir de dados velhos.
  const { data, error, set } = useData(`game:${gameId}`, () => games.get(group.id, gameId), { cached: false });
  if (!data) return <Status error={error} />;
  return <Outlet context={{ game: data, setGame: set } satisfies Context} />;
}

/** Mínimo para um time existir no sorteio. A API usa o mesmo número. */
export const MIN_PER_TEAM = 2;

export type Step = "dados" | "presenca" | "configurar" | "times";
const steps: { id: Step; label: string }[] = [
  { id: "dados", label: "Jogo" },
  { id: "presenca", label: "Presença" },
  { id: "configurar", label: "Configurar" },
  { id: "times", label: "Times" },
];

/** Topo das etapas do jogo. A etapa Times só aparece depois do sorteio. */
export function GameSteps({ current, game }: { current: Step; game: GameDetails }) {
  const { group } = useGroup();
  const navigate = useNavigate();
  return (
    <>
      <BackLink to={`/g/${group.id}/jogos`} label="Jogos" />
      <Segmented
        label="Etapas"
        value={current}
        options={game.drawResult ? steps : steps.filter((s) => s.id !== "times")}
        onChange={(id) => navigate(`/g/${group.id}/jogos/${game.id}/${id}`, { replace: true })}
      />
    </>
  );
}
