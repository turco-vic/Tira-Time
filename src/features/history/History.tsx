import { useState } from "react";
import type { GameEvent } from "../../data/repositories";
import { toInputs } from "../../domain/formatDate";
import { Button, Section } from "../../ui/controls";
import styles from "./History.module.css";

const SHORT = 8;

/** "20:14 · Carlão · gol de Victor (Time 2)", o mais recente primeiro. */
export function History({ events }: { events: GameEvent[] }) {
  const [all, setAll] = useState(false);
  const shown = all ? events : events.slice(0, SHORT);
  return (
    <Section title="Histórico">
      <ol className={styles.list}>
        {shown.map((e, i) => (
          <li key={events.length - i}>
            <time dateTime={e.at}>{toInputs(e.at).time}</time> · <b>{e.by}</b> · {e.what}
          </li>
        ))}
      </ol>
      {events.length > SHORT && (
        <Button variant="text" aria-expanded={all} onClick={() => setAll(!all)}>
          {all ? "Ver menos" : `Ver tudo (${events.length})`}
        </Button>
      )}
    </Section>
  );
}
