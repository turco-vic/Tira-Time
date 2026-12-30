import type { PublicGame } from "../../data/repositories";
import { isRunning, isWaiting, standings } from "../../domain/matches";
import { Clock } from "../matches/Clock";
import { FixedTurn } from "../matches/FixedTurn";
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
  const running = game.matches.filter(isRunning);
  const waiting = game.matches.filter(isWaiting);
  const finished = game.matches.filter((m) => m.finished);

  return (
    <div className={styles.board}>
      {running.map((m, i) => (
        <section key={i} className={styles.live} aria-label="Jogo em andamento">
          <p>
            <b>Ao vivo</b> Jogo {finished.length + i + 1} · <Clock startedAt={m.startedAt!} minutes={game.matchMinutes} />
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
          {game.fixed && m.fixed && <FixedTurn title={game.fixed.title} names={m.fixed} teams={[names[m.teamA]!, names[m.teamB]!]} />}
        </section>
      ))}
      {waiting.length > 0 && (
        <section>
          <h2>Próximos jogos</h2>
          <ol className={styles.history}>
            {waiting.map((m, i) => (
              <li key={i}>
                <div>
                  <p>
                    <small>Jogo {finished.length + running.length + i + 1}:</small> {names[m.teamA]} x {names[m.teamB]}
                  </p>
                  {game.fixed && m.fixed && <FixedTurn title={game.fixed.title} names={m.fixed} />}
                </div>
              </li>
            ))}
          </ol>
        </section>
      )}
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
                  <div>
                    <MatchScore {...m} names={names} number={i + 1} />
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
