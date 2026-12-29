import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { shownOverall, type SlotView } from "../../domain/overall";
import { bibOf } from "../../domain/shirts";
import type { FieldType } from "../../domain/types";
import { arrange, LINE, pickHeight, type Measure, type Sizes, type Spot } from "./arrange";
import styles from "./Lineup.module.css";
import { Pitch } from "./Pitch";

export type Selection = { selectedId: string | null; onSelect: (playerId: string) => void };

/** O que o desenho precisa. Na página pública não há overalls. */
export type LineupSlot = Pick<SlotView, "label" | "overall" | "outOfPosition" | "rotating"> & {
  slot: { id: string; x: number; y: number };
  player: { id: string; name: string; unknown: boolean } | null;
};
export type LineupTeam = { name: string; shirt: string | null; overall: number | null; slots: LineupSlot[] };

export function playerLabel({ player, label, overall, outOfPosition, rotating }: LineupSlot): string {
  return `${player?.name}, ${label}${player?.unknown ? ", sem notas" : overall === null ? "" : `, ${overall}`}${outOfPosition ? ", fora de posição" : ""}${rotating ? ", rodízio" : ""}`;
}

const FONT = '"Barlow Condensed", "Arial Narrow", sans-serif';
let context: CanvasRenderingContext2D | null = null;
const measure: Measure = (text, size) => {
  context ??= document.createElement("canvas").getContext("2d")!;
  context.font = `600 100px ${FONT}`;
  return (context.measureText(text).width * size) / 100;
};

/** O tamanho que o campo teria sem crescer. Muda com a tela, e é medido de novo quando a letra dos nomes carrega. */
function useBox() {
  const ref = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<{ w: number; h: number } | null>(null);
  useLayoutEffect(() => {
    const read = () => setBox({ w: ref.current!.clientWidth, h: ref.current!.clientHeight });
    read();
    const observer = new ResizeObserver(read);
    observer.observe(ref.current!);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    let active = true;
    void document.fonts.load(`600 16px ${FONT}`, "Aã").then(() => active && setBox((b) => b && { ...b }));
    return () => {
      active = false;
    };
  }, []);
  return { ref, box };
}

function bibStyle(team: LineupTeam, dark: boolean) {
  const { color, ink, ring = color } = bibOf(team.shirt, dark);
  return { "--bib": color, "--on-bib": ink, "--ring": ring } as CSSProperties;
}

type Side = { team: LineupTeam; dark: boolean };
type Props = {
  field: Pick<FieldType, "width" | "height" | "shapes">;
  /** Dois: campo inteiro, um em cada metade. Um: meio campo. */
  sides: [Side] | [Side, Side];
  /** Dá a altura do campo quando os nomes cabem nela. */
  className?: string;
  style?: CSSProperties;
  /** Sem ela, o desenho é só leitura. */
  selection?: Selection;
  children?: ReactNode;
};

/** Os jogadores sobre o gramado. O campo cresce se os nomes não couberem sem se encostar. */
export function LineupPitch({ field, sides, className, style, selection, children }: Props) {
  const { ref, box } = useBox();
  const half = sides.length === 1;
  const layout = box && box.w > 0 ? layoutOf(sides, box.w, half ? box.h : box.h / 2) : null;
  const total = layout ? layout.h * sides.length : 0;
  return (
    <div className={styles.frame} style={style}>
      <div ref={ref} className={`${styles.base} ${className}`} />
      {layout && (
        <Pitch field={field} half={half} style={{ height: total }}>
          {children}
          {sides.map(({ team, dark }, i) => (
            <ul key={team.name} style={bibStyle(team, dark)} aria-label={team.name}>
              {layout.teams[i]!.map((spot) => (
                <Player key={spot.item.view.slot.id} spot={spot} top={i * layout.h} sizes={layout.sizes} selection={selection} />
              ))}
            </ul>
          ))}
        </Pitch>
      )}
    </div>
  );
}

type Item = { x: number; y: number; name: string; note: string; view: LineupSlot };

function layoutOf(sides: Side[], w: number, available: number) {
  // Em telas muito baixas a altura medida pode chegar a zero.
  const base = Math.max(available, 130);
  const crowded = sides.some(({ team }) => team.slots.length > 8);
  const roomy = !crowded && base >= 230;
  const sizes: Sizes = { circle: crowded || !roomy ? 28 : 35, name: roomy ? 15 : 14, note: 11, gap: 6 };
  const items = sides.map(({ team }) =>
    team.slots.map((view): Item => {
      const { slot, label, player, overall, rotating } = view;
      const note = !player ? "" : rotating ? `${label} · rodízio` : roomy && overall !== null ? label : "";
      return { x: slot.x, y: slot.y, name: player?.name ?? `${label} vazio`, note, view };
    }),
  );
  const at = (h: number) => items.map((team, i) => arrange(team, { w, h, flip: sides.length === 2 && i === 0 }, sizes, measure));
  // Até 10% menor, a letra ainda está boa: não vale rolar a tela por isso.
  const { h } = pickHeight(base, Math.max(base * 1.6, 420), (h) => Math.min(sizes.name * 0.9, ...at(h).map((t) => t.smallest)));
  return { h, sizes, teams: at(h).map((t) => t.spots) };
}

type PlayerProps = { spot: Spot<Item>; top: number; sizes: Sizes; selection?: Selection };

function Player({ spot: { item, x, y, label, labelX }, top, sizes, selection }: PlayerProps) {
  const { player, overall, outOfPosition } = item.view;
  const circle = `${styles.number} ${!player ? styles.empty : outOfPosition ? styles.improvised : ""}`;
  const content = (
    <>
      <span className={circle} style={{ width: sizes.circle, height: sizes.circle, fontSize: sizes.circle * 0.6 }}>
        {player && (shownOverall(player, overall) ?? <small>{item.view.label}</small>)}
      </span>
      <span className={styles.label} style={{ left: `calc(50% + ${labelX - x}px)`, top: `calc(50% + ${sizes.circle / 2 + sizes.gap / 4}px)` }}>
        <span className={styles.name} style={{ fontSize: label.size, lineHeight: `${label.size * LINE}px` }}>
          {label.lines.join("\n")}
        </span>
        {item.note && <span className={styles.note}>{item.note}</span>}
      </span>
    </>
  );
  return (
    <li className={styles.slot} style={{ left: x, top: top + y }}>
      {player && selection ? (
        <button
          type="button"
          className={styles.player}
          aria-pressed={player.id === selection.selectedId}
          aria-label={playerLabel(item.view)}
          onClick={() => selection.onSelect(player.id)}
        >
          {content}
        </button>
      ) : (
        <span className={styles.player}>{content}</span>
      )}
    </li>
  );
}
