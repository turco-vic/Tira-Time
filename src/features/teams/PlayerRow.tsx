import type { ReactNode } from "react";
import styles from "./PlayerRow.module.css";

type Props = {
  position: ReactNode;
  name: string;
  overall: number | string | null;
  improvised?: boolean;
  /** Em colunas estreitas: a posição vai acima do nome. */
  stacked?: boolean;
  selected: boolean;
  label: string;
  onSelect: () => void;
};

export function PlayerRow({ position, name, overall, improvised, stacked, selected, label, onSelect }: Props) {
  return (
    <button type="button" className={stacked ? `${styles.row} ${styles.stacked}` : styles.row} aria-pressed={selected} aria-label={label} onClick={onSelect}>
      <span className={styles.position}>{position}</span>
      <span className={styles.name}>{name}</span>
      <span className={improvised ? `${styles.overall} ${styles.improvised}` : styles.overall}>{overall}</span>
    </button>
  );
}

export function EmptyRow({ position }: { position: string }) {
  return (
    <span className={`${styles.row} ${styles.stacked}`}>
      <span className={styles.position}>{position}</span>
      <span className={styles.vacant}>vazio</span>
    </span>
  );
}
