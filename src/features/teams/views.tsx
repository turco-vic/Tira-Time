import { shownOverall, type TeamView } from "../../domain/overall";
import type { FieldType } from "../../domain/types";
import { LineupPitch, playerLabel, type LineupTeam, type Selection } from "./Lineup";
import { EmptyRow, PlayerRow } from "./PlayerRow";
import styles from "./views.module.css";

/** Reserva ou fixo no campo. Sem notas, `overall` é "?". */
export type Reserve = { id: string; name: string; position: string; overall: number | string };

type Shared = Selection & {
  teams: TeamView[];
  reserves: Reserve[];
  field: FieldType;
  /** Quem está fora de posição e times com mais de um sem notas. */
  note: string | null;
};

const Note = ({ children }: { children: string | null }) => (children ? <p className={styles.note}>{children}</p> : null);

const spoken = (r: Reserve) => `${r.name}, ${r.position}, ${r.overall === "?" ? "sem notas" : r.overall}`;
const reserveLabel = (r: Reserve) => `${spoken(r)}, reserva`;

/** Os fixos no campo, numa linha acima dos times. */
export function FixedRow({ title, fixed, selectedId, onSelect }: Selection & { title: string; fixed: Reserve[] }) {
  return (
    <section className={styles.fixed} aria-label={title}>
      <h2>{title}</h2>
      <ul>
        {fixed.map((p) => (
          <li key={p.id}>
            <button type="button" aria-pressed={p.id === selectedId} aria-label={`${spoken(p)}, fixo no campo`} onClick={() => onSelect(p.id)}>
              {p.name} <b>{p.overall}</b>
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
  selection?: Selection;
};

/** O campo inteiro, um time em cada metade. */
export function FaceOff({ field, top, bottom, selection }: FaceOffProps) {
  return (
    <LineupPitch
      field={field}
      sides={[
        { team: top, dark: false },
        { team: bottom, dark: true },
      ]}
      className={styles.fullPitch}
      style={{ "--ratio": field.width / field.height } as React.CSSProperties}
      selection={selection}
    >
      <p className={`${styles.score} ${styles.scoreTop}`}>
        {top.name} <b>{top.overall}</b>
      </p>
      <p className={`${styles.score} ${styles.scoreBottom}`}>
        {bottom.name} <b>{bottom.overall}</b>
      </p>
    </LineupPitch>
  );
}

type StackedProps = Pick<FaceOffProps, "field" | "selection"> & { teams: LineupTeam[] };

/** Meio campo por time, um embaixo do outro. */
export function StackedPitches({ teams, field, selection }: StackedProps) {
  return teams.map((team, i) => (
    <section key={team.name} className={styles.stacked}>
      <TeamTitle team={team} />
      <LineupPitch field={field} sides={[{ team, dark: i % 2 === 1 }]} className={styles.halfPitch} selection={selection} />
    </section>
  ));
}

/** Um time em linhas. */
function TeamRows({ team, selectedId, onSelect }: Selection & { team: TeamView }) {
  return (
    <section>
      <TeamTitle team={team} />
      <ul>
        {team.slots.map((s) => (
          <li key={s.slot.id}>
            {s.player ? (
              <PlayerRow
                stacked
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
  );
}

/** Dois times frente a frente. Os demais e as reservas ficam em linhas abaixo. */
export function FieldView({ teams, pair, reserves, field, note, ...selection }: Shared & { pair: [number, number] }) {
  const others = teams.filter((_, i) => !pair.includes(i));
  return (
    <>
      <FaceOff field={field} top={teams[pair[0]]!} bottom={teams[pair[1]]!} selection={selection} />
      <Note>{note}</Note>
      {others.length > 0 && (
        <div className={`${styles.columns} ${styles.section}`}>
          {others.map((team) => (
            <TeamRows key={team.name} team={team} {...selection} />
          ))}
        </div>
      )}
      <ReserveList reserves={reserves} {...selection} />
    </>
  );
}

export function ListView({ teams, reserves, note, selectedId, onSelect }: Shared) {
  const selection = { selectedId, onSelect };
  return (
    <>
      <div className={styles.columns}>
        {teams.map((team) => (
          <TeamRows key={team.name} team={team} {...selection} />
        ))}
      </div>
      <Note>{note}</Note>
      <ReserveList reserves={reserves} {...selection} />
    </>
  );
}

export function StackedView({ teams, reserves, field, note, ...selection }: Shared) {
  return (
    <>
      <StackedPitches teams={teams} field={field} selection={selection} />
      <Note>{note}</Note>
      <ReserveList reserves={reserves} {...selection} />
    </>
  );
}
