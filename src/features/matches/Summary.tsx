import type { Standing } from "../../domain/matches";
import styles from "./Matches.module.css";

type Props = { matches: number; standings: Standing[]; names: string[]; scorers: { name: string; goals: number }[] };

/** Classificação e artilheiros do dia. */
export function Summary({ matches, standings, names, scorers }: Props) {
  return (
    <section className={styles.summary} aria-label="Resumo">
      <h3>Classificação</h3>
      <p>{matches === 1 ? "1 partida encerrada" : `${matches} partidas encerradas`}</p>
      <table>
        <thead>
          <tr>
            <th scope="col">Time</th>
            <th scope="col"><abbr title="Jogos">J</abbr></th>
            <th scope="col"><abbr title="Vitórias">V</abbr></th>
            <th scope="col"><abbr title="Empates">E</abbr></th>
            <th scope="col"><abbr title="Saldo de gols">SG</abbr></th>
          </tr>
        </thead>
        <tbody>
          {standings.map(({ team, played, wins, draws, balance }) => (
            <tr key={team}>
              <th scope="row">{names[team]}</th>
              <td>{played}</td>
              <td><b>{wins}</b></td>
              <td>{draws}</td>
              <td>{balance > 0 ? `+${balance}` : balance}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {scorers.length > 0 && (
        <>
          <h3>Artilheiros</h3>
          <ul>
            {scorers.map(({ name, goals }, i) => (
              <li key={i}>
                <span>{name}</span>
                <b>{goals === 1 ? "1 gol" : `${goals} gols`}</b>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
