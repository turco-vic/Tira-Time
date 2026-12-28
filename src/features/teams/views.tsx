import { shownOverall, type TeamView } from "../../domain/overall";
import type { FieldType } from "../../domain/types";
import { Lineup, playerLabel, type LineupTeam, type Selection } from "./Lineup";
import { Pitch } from "./Pitch";
import { EmptyRow, PlayerRow } from "./PlayerRow";
import styles from "./views.module.css";

/** Reserva ou fixo no campo. Sem notas, `overall` é "?". */
export type Reserve = { id: string; name: string; position: string; overall: number | string };

type Shared = Selection & {
  teams: TeamView[];
  reserves: Reserve[];
  field: FieldType;
  shortNames: ReadonlyMap<string, string>;
  /** Quem está fora de posição e times com mais de um sem notas. */
  note: string | null;
};

const Note = ({ children }: { children: string | null }) => (children ? <p className={styles.note}>{children}</p> : null);

const spoken = (r: Reserve) => `${r.name}, ${r.position}, ${r.overall === "?" ? "sem notas" : r.overall}`;
const reserveLabel = (r: Reserve) => `${spoken(r)}, reserva`;

/** Os fixos no campo, numa linha acima dos times. */
export function FixedRow({ title, fixed, shortNames, selectedId, onSelect }: Selection & Pick<Shared, "shortNames"> & { title: string; fixed: Reserve[] }) {
  return (
    <section className={styles.fixed} aria-label={title}>
      <h2>{title}</h2>
      <ul>
        {fixed.map((p) => (
          <li key={p.id}>
            <button type="button" aria-pressed={p.id === selectedId} aria-label={`${spoken(p)}, fixo no campo`} onClick={() => onSelect(p.id)}>
              {shortNames.get(p.id)} <b>{p.overall}</b>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function TeamTitle({ team }: { team: LineupTeam }) {
  return (
    <h2 className={styles.teamTitle}>
      {team.name} <span>{team.overall}</span>
    </h2>
  );
}

function ReserveList({ reserves, selectedId, onSelect }: Selection & { reserves: Reserve[] }) {
  if (!reserves.length) return null;
  return (
    <section className={styles.section}>
      <h2>Reservas</h2>
      <ul>
        {reserves.map((r) => (
          <li key={r.id}>
            <PlayerRow {...r} selected={r.id === selectedId} label={reserveLabel(r)} onSelect={() => onSelect(r.id)} />
          </li>
        ))}
      </ul>
    </section>
  );
}

type FaceOffProps = {
  field: Pick<FieldType, "width" | "height" | "shapes">;
  top: LineupTeam;
  bottom: LineupTeam;
  shortNames: ReadonlyMap<string, string>;
  selection?: Selection;
};

/** O campo inteiro, um time em cada metade. */
export function FaceOff({ field, top, bottom, ...rest }: FaceOffProps) {
  return (
    <Pitch field={field} className={styles.fullPitch} style={{ "--ratio": field.width / field.height } as React.CSSProperties}>
      <p className={`${styles.score} ${styles.scoreTop}`}>
        {top.name} <b>{top.overall}</b>
      </p>
      <p className={`${styles.score} ${styles.scoreBottom}`}>
        {bottom.name} <b>{bottom.overall}</b>
      </p>
      <Lineup team={top} side="top" bib="light" {...rest} />
      <Lineup team={bottom} side="bottom" bib="dark" {...rest} />
    </Pitch>
  );
}

type StackedProps = Pick<FaceOffProps, "field" | "shortNames" | "selection"> & { teams: LineupTeam[] };

/** Meio campo por time, um embaixo do outro. */
export function StackedPitches({ teams, field, ...rest }: StackedProps) {
  return teams.map((team, i) => (
    <section key={team.name} className={styles.stacked}>
      <TeamTitle team={team} />
      <Pitch field={field} half className={styles.halfPitch}>
        <Lineup team={team} side="full" bib={i % 2 ? "dark" : "light"} {...rest} />
      </Pitch>
    </section>
  ));
}

/** Dois times frente a frente. Os demais e as reservas ficam numa faixa abaixo. */
export function FieldView({ teams, pair, reserves, field, shortNames, note, ...selection }: Shared & { pair: [number, number] }) {
  const top = teams[pair[0]]!;
  const bottom = teams[pair[1]]!;
  const others = teams.filter((_, i) => !pair.includes(i));
  const cell = (id: string, overall: number | string | null, label: string, improvised = false) => (
    <li key={id}>
      <button
        type="button"
        className={styles.cell}
        aria-pressed={id === selection.selectedId}
        aria-label={label}
        onClick={() => selection.onSelect(id)}
      >
        <span className={improvised ? `${styles.cellNumber} ${styles.improvised}` : styles.cellNumber}>{overall}</span>
        <span className={styles.cellName}>{shortNames.get(id)}</span>
      </button>
    </li>
  );

  return (
    <>
      <FaceOff field={field} top={top} bottom={bottom} shortNames={shortNames} selection={selection} />
      <Note>{note}</Note>
      {others.map((team) => (
        <section key={team.name} className={styles.section}>
          <TeamTitle team={team} />
          <ul className={styles.cells}>
            {team.slots.map((s) => s.player && cell(s.player.id, shownOverall(s.player, s.overall), playerLabel(s), s.outOfPosition))}
          </ul>
        </section>
      ))}
      {reserves.length > 0 && (
        <section className={styles.section}>
          <h2>Reservas</h2>
          <ul className={styles.cells}>{reserves.map((r) => cell(r.id, r.overall, reserveLabel(r)))}</ul>
        </section>
      )}
    </>
  );
}

export function ListView({ teams, reserves, note, selectedId, onSelect }: Shared) {
  return (
    <>
      <div className={styles.columns}>
        {teams.map((team) => (
          <section key={team.name}>
            <TeamTitle team={team} />
            <ul>
              {team.slots.map((s) => (
                <li key={s.slot.id}>
                  {s.player ? (
                    <PlayerRow
                      position={s.rotating ? `${s.label} · rodízio` : s.label}
                      name={s.player.name}
                      overall={shownOverall(s.player, s.overall)}
                      improvised={s.outOfPosition}
                      selected={s.player.id === selectedId}
                      label={playerLabel(s)}
                      onSelect={() => onSelect(s.player!.id)}
                    />
                  ) : (
                    <EmptyRow position={s.label} />
                  )}
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      <Note>{note}</Note>
      <ReserveList reserves={reserves} selectedId={selectedId} onSelect={onSelect} />
    </>
  );
}

export function StackedView({ teams, reserves, field, shortNames, note, ...selection }: Shared) {
  return (
    <>
      <StackedPitches teams={teams} field={field} shortNames={shortNames} selection={selection} />
      <Note>{note}</Note>
      <ReserveList reserves={reserves} {...selection} />
    </>
  );
}
