import { useEffect, useState } from "react";
import { shuffled } from "../../domain/draw/draw";
import type { TeamView } from "../../domain/overall";
import { bibOf, NO_SHIRT, SHIRTS } from "../../domain/shirts";
import { Button, Dialog } from "../../ui/controls";
import styles from "./Shirts.module.css";
import { ShirtDot } from "./views";

type Props = { teams: TeamView[]; onChange: (shirts: (string | null)[]) => void };

const capital = (id: string) => id[0]!.toUpperCase() + id.slice(1);

/** A cor que cada time vai usar, escolhida uma a uma ou no sorteio. */
export function Shirts({ teams, onChange }: Props) {
  const [raffling, setRaffling] = useState(false);
  const shirts = teams.map((t) => t.shirt);
  return (
    <section className={styles.section}>
      <h2>Camisetas</h2>
      <ul>
        {teams.map((team, i) => (
          <li key={team.name} className={styles.row}>
            <span>{team.name}</span>
            {team.shirt && <ShirtDot shirt={team.shirt} />}
            <select
              aria-label={`Camiseta do ${team.name}`}
              value={team.shirt ?? ""}
              onChange={(e) => onChange(shirts.map((s, k) => (k === i ? e.target.value || null : s)))}
            >
              <option value="">A definir</option>
              {SHIRTS.map(({ id }) => (
                <option key={id} value={id}>
                  {capital(id)}
                </option>
              ))}
            </select>
          </li>
        ))}
      </ul>
      <div className={styles.action}>
        <Button onClick={() => setRaffling(true)}>Sortear cores</Button>
      </div>
      {raffling && <Raffle teams={teams} onChange={onChange} onClose={() => setRaffling(false)} />}
    </section>
  );
}

const TICK = 90;
/** Até o primeiro time parar, e de um time para o próximo. Com muitos times, mais rápido. */
const FIRST_STOP = 700;
const stopEvery = (teams: number) => Math.min(500, 1800 / teams);

/** `order`: as cores sorteadas, uma por time; o que sobra só passa na animação. */
type Spin = { order: string[]; tick: number; stopped: number };

function Raffle({ teams, onChange, onClose }: Props & { onClose: () => void }) {
  const count = teams.length;
  const [picked, setPicked] = useState(() => [...new Set(teams.flatMap((t) => t.shirt ?? []))]);
  const [spin, setSpin] = useState<Spin | null>(null);
  const spinning = !!spin && spin.stopped < count;
  const missing = count - picked.length;

  function start() {
    const order = shuffled(picked, Math.random);
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setSpin({ order, tick: 0, stopped: still ? count : 0 });
    if (still) onChange(order.slice(0, count));
  }

  useEffect(() => {
    if (!spinning) return;
    const { order } = spin;
    const started = performance.now();
    const timer = setInterval(() => {
      const elapsed = performance.now() - started;
      const stopped = Math.max(0, Math.min(count, Math.floor((elapsed - FIRST_STOP) / stopEvery(count)) + 1));
      setSpin({ order, tick: Math.floor(elapsed / TICK), stopped });
      if (stopped === count) {
        clearInterval(timer);
        onChange(order.slice(0, count));
      }
    }, TICK);
    return () => clearInterval(timer);
    // Só recomeça num sorteio novo: cada passo da animação também muda `spin`.
  }, [spin?.order]);

  /** Parado, a cor do time. Girando, uma das que ainda não saíram, diferente em cada time. */
  const colorOf = ({ order, tick, stopped }: Spin, team: number) => {
    if (team < stopped) return order[team]!;
    const left = order.slice(stopped);
    return left[(tick + team) % left.length]!;
  };

  return (
    <Dialog label="Sortear cores" onCancel={() => !spinning && onClose()}>
      <h2>Sortear cores</h2>
      {spin ? (
        <ul className={styles.result} aria-live="polite" aria-busy={spinning}>
          {teams.map((team, i) => {
            const { id, color, ink } = bibOf(colorOf(spin, i), false);
            const done = i < spin.stopped;
            return (
              <li key={team.name} className={done ? styles.done : undefined} style={id === NO_SHIRT ? undefined : { background: color, color: ink }}>
                <span>{team.name}</span>
                <b aria-hidden={!done}>{capital(id)}</b>
              </li>
            );
          })}
        </ul>
      ) : (
        <>
          <p>{missing > 0 ? `Escolha ${picked.length ? "mais " : ""}${missing} ${missing === 1 ? "opção" : "opções"}.` : "Tudo pronto. Se escolher opções a mais, alguma fica de fora."}</p>
          <div className={styles.colors} role="group" aria-label="Cores do sorteio">
            {SHIRTS.map(({ id }) => (
              <button
                key={id}
                type="button"
                aria-pressed={picked.includes(id)}
                onClick={() => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]))}
              >
                <ShirtDot shirt={id} />
                {capital(id)}
              </button>
            ))}
          </div>
        </>
      )}
      <div className={styles.buttons}>
        {spin ? (
          <>
            <Button disabled={spinning} onClick={start}>
              De novo
            </Button>
            <Button variant="primary" disabled={spinning} onClick={onClose}>
              Pronto
            </Button>
          </>
        ) : (
          <>
            <Button onClick={onClose}>Cancelar</Button>
            <Button variant="primary" disabled={missing > 0} onClick={start}>
              Sortear
            </Button>
          </>
        )}
      </div>
    </Dialog>
  );
}
