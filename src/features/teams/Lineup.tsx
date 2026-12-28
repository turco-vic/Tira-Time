import type { ReactNode } from "react";
import { shownOverall, type SlotView } from "../../domain/overall";
import styles from "./Lineup.module.css";

export type Bib = "light" | "dark";
export type Selection = { selectedId: string | null; onSelect: (playerId: string) => void };

/** O que o desenho precisa. Na página pública não há overalls. */
export type LineupSlot = Pick<SlotView, "label" | "overall" | "outOfPosition" | "rotating"> & {
  slot: { id: string; x: number; y: number };
  player: { id: string; name: string; unknown: boolean } | null;
};
export type LineupTeam = { name: string; overall: number | null; slots: LineupSlot[] };

/** Muita gente em campo: círculos menores e só o primeiro nome. */
export const isCrowded = (team: LineupTeam) => team.slots.length > 8;

export function playerLabel({ player, label, overall, outOfPosition, rotating }: LineupSlot): string {
  return `${player?.name}, ${label}${player?.unknown ? ", sem notas" : overall === null ? "" : `, ${overall}`}${outOfPosition ? ", fora de posição" : ""}${rotating ? ", rodízio" : ""}`;
}

type Props = {
  /** Sem ela, o desenho é só leitura. */
  selection?: Selection;
  team: LineupTeam;
  bib: Bib;
  /** `top` e `bottom`: metade de um campo inteiro. `full`: o time ocupa o campo todo. */
  side: "top" | "bottom" | "full";
  shortNames: ReadonlyMap<string, string>;
};

/** Um time sobre o gramado, do ataque (perto do meio) ao próprio gol. */
export function Lineup({ team, bib, side, shortNames, selection }: Props) {
  const crowded = isCrowded(team);
  const depths = team.slots.map((s) => s.slot.y);
  const front = Math.min(...depths);
  const span = Math.max(...depths) - front || 1;

  return (
    <ul className={`${styles.lineup} ${styles[side]} ${styles[bib]} ${crowded ? styles.crowded : ""}`} aria-label={team.name}>
      {team.slots.map((view) => {
        const { slot, label, player, overall, outOfPosition, rotating } = view;
        const style = {
          left: `${side === "top" ? 100 - slot.x : slot.x}%`,
          "--depth": (slot.y - front) / span,
        } as React.CSSProperties;
        return (
          <li key={slot.id} className={styles.slot} style={style}>
            {player ? (
              <Player selection={selection} id={player.id} label={playerLabel(view)}>
                <span className={outOfPosition ? `${styles.number} ${styles.improvised}` : styles.number}>
                  {shownOverall(player, overall) ?? <small>{label}</small>}
                </span>
                <span className={styles.nameLine}>
                  <span className={styles.name}>{crowded ? shortNames.get(player.id) : player.name}</span>
                  {rotating && <span className={styles.rotating}>{label} · rodízio</span>}
                </span>
                {!rotating && !crowded && overall !== null && <span className={styles.position}>{label}</span>}
              </Player>
            ) : (
              <span className={styles.player}>
                <span className={`${styles.number} ${styles.empty}`} />
                <span className={styles.vacant}>{label} vazio</span>
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function Player({ selection, id, label, children }: { selection?: Selection; id: string; label: string; children: ReactNode }) {
  if (!selection) return <span className={styles.player}>{children}</span>;
  return (
    <button
      type="button"
      className={styles.player}
      aria-pressed={id === selection.selectedId}
      aria-label={label}
      onClick={() => selection.onSelect(id)}
    >
      {children}
    </button>
  );
}
