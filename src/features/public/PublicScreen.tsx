import { useParams } from "react-router";
import { games } from "../../data";
import { NotFound } from "../../data/repositories";
import { useData } from "../../data/useData";
import { formatGameDate } from "../../domain/formatDate";
import { reserveName } from "../../domain/playerNames";
import { Status } from "../../ui/Screen";
import type { LineupTeam } from "../teams/Lineup";
import { MatchScore } from "../matches/MatchScore";
import { FaceOff, StackedPitches } from "../teams/views";
import styles from "./PublicScreen.module.css";

export function PublicScreen() {
  const { slug = "" } = useParams();
  const { data: game, error } = useData(`public:${slug}`, () => games.public(slug), { cached: false });
  if (!game) return <Status error={error instanceof NotFound ? new Error("Este link não existe, ou os times ainda não foram sorteados.") : error} />;

  // A API pública não manda ids: a vaga identifica o jogador.
  const teams = game.teams.map(
    (team, t): LineupTeam => ({
      name: team.name,
      shirt: team.shirt,
      overall: null,
      slots: team.slots.map((s, i) => ({
        slot: { id: `${i}`, x: s.x, y: s.y },
        label: s.label,
        player: s.player === null ? null : { id: `${t}-${i}`, name: s.player, unknown: false },
        overall: null,
        outOfPosition: false,
        rotating: s.rotating,
      })),
    }),
  );
  const [top, bottom] = teams;
  const shirts = teams.flatMap((t) => (t.shirt ? [`${t.name}: ${t.shirt}`] : []));

  return (
    <main className={game.fixed ? `${styles.screen} ${styles.withFixed}` : styles.screen}>
      <header className={styles.header}>
        <p>{game.groupName}</p>
        <h1>{formatGameDate(game.startsAt)}</h1>
        <p>{game.location}</p>
      </header>
      {game.fixed && (
        <p className={styles.fixed}>
          <b>{game.fixed.title}</b> {game.fixed.players.join(", ")}
        </p>
      )}
      {teams.length === 2 && top && bottom ? (
        <>
          <FaceOff field={game.field} top={top} bottom={bottom} />
          {shirts.length > 0 && (
            <section className={styles.reserves}>
              <h2>Camisetas</h2>
              <p>{shirts.join(", ")}</p>
            </section>
          )}
        </>
      ) : (
        <StackedPitches field={game.field} teams={teams} />
      )}
      {game.matches.length > 0 && (
        <section className={styles.reserves}>
          <h2>Partidas de {game.matchMinutes} min</h2>
          <ol className={styles.matches}>
            {game.matches.map((m, i) => (
              <li key={i}>
                <MatchScore {...m} names={game.teams.map((t) => t.name)} />
              </li>
            ))}
          </ol>
        </section>
      )}
      {game.reserves.length > 0 && (
        <section className={styles.reserves}>
          <h2>Reservas</h2>
          <p>{game.reserves.map((name, i) => reserveName(name, game.teams[game.reserveTeams[i] ?? -1]?.name)).join(", ")}</p>
        </section>
      )}
    </main>
  );
}
