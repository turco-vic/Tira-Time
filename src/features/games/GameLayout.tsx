import { Outlet, useNavigate, useOutletContext, useParams } from "react-router";
import { useGroup } from "../../app/GroupLayout";
import { games } from "../../data";
import type { GameDetails } from "../../data/repositories";
import { useData } from "../../data/useData";
import { Segmented } from "../../ui/controls";
import { BackLink, Status } from "../../ui/Screen";
import { useAutosave, type Autosave } from "./useAutosave";

type Context = { game: GameDetails; setGame: (game: GameDetails) => void; autosave: Autosave };
export const useGame = () => useOutletContext<Context>();

export function GameLayout() {
  const { group } = useGroup();
  const { gameId = "" } = useParams();
  // Sem cache: a lista de presentes é salva por inteiro e não pode partir de dados velhos.
  const { data, error, set } = useData(`game:${gameId}`, () => games.get(group.id, gameId), { cached: false });
  if (!data) return <Status error={error} />;
  return <LoadedGame key={data.id} game={data} setGame={set} />;
}

/** O salvamento fica acima das etapas: trocar de etapa não interrompe nem embaralha os pedidos. */
function LoadedGame({ game, setGame }: Omit<Context, "autosave">) {
  const { group } = useGroup();
  const autosave = useAutosave(group.id, game, setGame);
  return <Outlet context={{ game, setGame, autosave } satisfies Context} />;
}

/** Mínimo para um time existir no sorteio. A API usa o mesmo número. */
export const MIN_PER_TEAM = 2;

export const lostMatches = (game: GameDetails) =>
  game.matches.length ? "Os jogos e os gols desta pelada também são apagados." : undefined;

export type Step = "dados" | "presenca" | "configurar" | "times";
const steps: { id: Step; label: string }[] = [
  { id: "dados", label: "Pelada" },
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
      <BackLink to={`/g/${group.id}/jogos`} label="Peladas" />
      <Segmented
        label="Etapas"
        value={current}
        options={game.drawResult ? steps : steps.filter((s) => s.id !== "times")}
        onChange={(id) => navigate(`/g/${group.id}/jogos/${game.id}/${id}`, { replace: true })}
      />
    </>
  );
}
