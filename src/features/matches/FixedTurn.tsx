import styles from "./Matches.module.css";

type Props = { title: string; names: [string | null, string | null]; teams?: [string, string] };

/** "Goleiros: Marcão x Ricardo", na ordem dos times do jogo. */
export function FixedTurn({ title, names, teams }: Props) {
  const side = (i: 0 | 1) => `${names[i] ?? "a definir"}${teams ? ` (${teams[i]})` : ""}`;
  return (
    <small className={styles.turn}>
      {title}: {side(0)} x {side(1)}
    </small>
  );
}
