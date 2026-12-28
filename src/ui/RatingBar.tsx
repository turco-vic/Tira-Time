import type { CSSProperties } from "react";
import type { RatingScale } from "../domain/types";
import styles from "./RatingBar.module.css";

const COLORS = 5;

type Props = { name: string; scale: RatingScale; value: number; onChange: (value: number) => void };

/** Nota em segmentos: escolher o 4 preenche do primeiro ao quarto. */
export function RatingBar({ name, scale, value, onChange }: Props) {
  const { min, max, labels } = scale;
  // Escalas de outros tamanhos usam as mesmas cinco cores, na proporção.
  const color = 1 + Math.round(((value - min) / (max - min)) * (COLORS - 1));
  return (
    <fieldset className={styles.rating} style={{ "--fill": `var(--rating-${color})` } as CSSProperties}>
      <legend>{name}</legend>
      <span className={styles.name} aria-hidden="true">
        {name}
      </span>
      <div className={styles.segments}>
        {labels.map((label, i) => {
          const rating = min + i;
          return (
            <label key={rating} className={rating <= value ? styles.filled : undefined}>
              <input type="radio" name={name} aria-label={`${rating}, ${label}`} checked={rating === value} onChange={() => onChange(rating)} />
            </label>
          );
        })}
      </div>
      <span className={styles.label} aria-hidden="true">
        {labels[value - min]}
      </span>
    </fieldset>
  );
}
