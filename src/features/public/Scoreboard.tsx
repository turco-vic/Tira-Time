import type { PublicGame } from "../../data/repositories";
import { standings } from "../../domain/matches";
import { MatchScore } from "../matches/MatchScore";
import { Summary } from "../matches/Summary";
import styles from "./Scoreboard.module.css";

type PublicMatch = PublicGame["matches"][number];

/** "João 2, Beto, gol contra": os autores de um time, na ordem do primeiro gol. */
function authors(match: PublicMatch, team: number) {
  const count = new Map<string, number>();
  for (const goal of match.goals) {
    if (goal.team !== team) continue;
    const who = goal.ownGoal ? "gol contra" : goal.player;
    if (who) count.set(who, (count.get(who) ?? 0) + 1);
  }
  return [...count].map(([who, n]) => (n > 1 ? `${who} ${n}` : who)).join(", ");
}

export function Scoreboard({ game }: { game: PublicGame }) {
  const names = game.teams.map((t) => t.name);
  const running = game.matches.filter((m) => !m.finished);
  const finished = game.matches.filter((m) => m.finished);

  return (
    <div className={styles.board}>
      {running.map((m, i) => (
        <section key={i} className={styles.live} aria-label="Partida em andamento">
          <p>
            <b>Ao vivo</b> partida de {game.matchMinutes} min
          </p>
          <div className={styles.sides} aria-live="polite">
            {([[m.teamA, m.scoreA], [m.teamB, m.scoreB]] as const).map(([team, score]) => (
              <div key={team}>
                <h2>{names[team]}</h2>
                <strong>{score}</strong>
                <small>{authors(m, team)}</small>
              </div>
            ))}
          </div>
        </section>
      ))}
      {finished.length > 0 && (
        <section>
          <h2>Jogos do dia</h2>
          <ol className={styles.history}>
            {finished.map((m, i) => {
              const goals = [m.teamA, m.teamB].flatMap((team) => {
                const who = authors(m, team);
                return who ? [`${names[team]}: ${who}`] : [];
              });
              return (
                <li key={i}>
                  <span className={styles.number}>{i + 1}</span>
                  <div>
                    <MatchScore {...m} names={names} />
                    {goals.map((g) => (
                      <small key={g}>{g}</small>
                    ))}
                  </div>
                </li>
              );
            })}
          </ol>
          <Summary matches={finished.length} standings={standings(names.length, finished)} names={names} scorers={game.scorers} />
        </section>
      )}
    </div>
  );
}
