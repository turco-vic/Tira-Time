import type { Match } from "../../domain/matches";
import styles from "./Matches.module.css";

type Props = Pick<Match, "teamA" | "teamB" | "scoreA" | "scoreB" | "finished"> & { names: string[]; number: number };

/** "Jogo 2: Time 1 2 x 1 Time 3", quebrando a linha se faltar espaço. */
export function MatchScore({ teamA, teamB, scoreA, scoreB, finished, names, number }: Props) {
  return (
    <span className={styles.score}>
      <small>Jogo {number}:</small>
      <span className={finished && scoreA < scoreB ? styles.lost : undefined}>{names[teamA]}</span>
      <b>
        {scoreA} <small>x</small> {scoreB}
      </b>
      <span className={finished && scoreB < scoreA ? styles.lost : undefined}>{names[teamB]}</span>
      {!finished && <em>em andamento</em>}
    </span>
  );
}
