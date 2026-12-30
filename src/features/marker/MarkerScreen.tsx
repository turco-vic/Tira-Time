import { useEffect, useState } from "react";
import { useParams } from "react-router";
import { markers } from "../../data";
import type { MarkedGame } from "../../data/repositories";
import { fixedTurns } from "../../domain/fixedTurns";
import { formatGameDate } from "../../domain/formatDate";
import type { MarkedMatch } from "../../domain/marking";
import { inOrder, isRunning, isWaiting, MAX_SCORE } from "../../domain/matches";
import { Button, Confirm, Labeled } from "../../ui/controls";
import { Screen, Status } from "../../ui/Screen";
import { Clock } from "../matches/Clock";
import { FixedTurn } from "../matches/FixedTurn";
import matchStyles from "../matches/Matches.module.css";
import { MatchScore } from "../matches/MatchScore";
import styles from "./Marker.module.css";
import { useMarker, type NewAction } from "./useMarker";

const NAME = "marker-name";
function savedName() {
  try {
    return localStorage.getItem(NAME);
  } catch {
    return null;
  }
}
function saveName(name: string) {
  try {
    localStorage.setItem(NAME, name);
  } catch {
    // Navegação privada: pergunta de novo da próxima vez.
  }
}

export function MarkerScreen() {
  const { token = "" } = useParams();
  return <Marker key={token} token={token} />;
}

function Marker({ token }: { token: string }) {
  const [name, setName] = useState(savedName);
  const [typed, setTyped] = useState(name ?? "");
  const [editing, setEditing] = useState(!name);
  const [finishing, setFinishing] = useState<MarkedMatch | null>(null);
  const { game, closed, error, unsent, act } = useMarker(token, name);
  const ready = game !== null;

  // Quem convidou vê de quem é cada link.
  useEffect(() => {
    if (name && ready) markers.rename(token, name).catch(() => {});
  }, [token, name, ready]);

  if (closed) return <Status error={new Error(closed)} />;
  if (!game) return <Status />;

  const title = formatGameDate(game.startsAt);
  if (editing) {
    return (
      <Screen title="Marcar os jogos">
        <p className={styles.hint}>
          {game.groupName}, {title}
        </p>
        <form
          className={styles.form}
          onSubmit={(e) => {
            e.preventDefault();
            const next = typed.trim();
            if (!next) return;
            saveName(next);
            setName(next);
            setEditing(false);
          }}
        >
          <Labeled label="Seu nome">
            <input value={typed} onChange={(e) => setTyped(e.target.value)} maxLength={60} required autoComplete="given-name" />
          </Labeled>
          <p className={styles.hint}>Aparece no histórico, ao lado do que você marcar.</p>
          <div className={styles.action}>
            <Button type="submit" variant="primary" disabled={!typed.trim()}>
              Continuar
            </Button>
          </div>
        </form>
      </Screen>
    );
  }

  const teamNames = game.teams.map((t) => t.name);
  const matches = inOrder(game.matches);
  const turns = fixedTurns(game.fixed.players.map((p) => p.id), matches);
  const playing = matches.some(isRunning);
  const nextId = matches.find(isWaiting)?.id;
  const pair = (m: MarkedMatch) => `${teamNames[m.teamA]} x ${teamNames[m.teamB]}`;

  const turn = (i: number, withTeams = false) => {
    const ids = turns[i];
    if (!ids) return null;
    const { teamA, teamB } = matches[i]!;
    const who = (id: string | null) => game.fixed.players.find((p) => p.id === id)?.name ?? null;
    return <FixedTurn title={game.fixed.title} names={[who(ids[0]), who(ids[1])]} teams={withTeams ? [teamNames[teamA]!, teamNames[teamB]!] : undefined} />;
  };

  return (
    <Screen title="Jogos">
      <p className={styles.hint}>
        {game.groupName}, {title}
      </p>
      <p className={styles.hint}>
        Marcando como {name}.{" "}
        <button type="button" className={styles.change} onClick={() => setEditing(true)}>
          Trocar nome
        </button>
      </p>
      <p className={styles.status} role="status">
        {error && unsent > 0 ? `Sem conexão. Falta enviar ${unsent}, e o app tenta sozinho: não feche esta tela.` : error}
      </p>

      {!playing && !nextId && <p>Nenhum jogo na fila. Peça a quem organiza para adicionar o próximo.</p>}
      <ol className={matchStyles.list} aria-label="Lista de jogos">
        {matches.map((m, i) =>
          m.finished ? (
            <li key={m.id} className={styles.finished}>
              <MatchScore {...m} names={teamNames} number={i + 1} />
            </li>
          ) : isWaiting(m) ? (
            <li key={m.id} className={matchStyles.waiting}>
              <span>
                <small>Jogo {i + 1}:</small> <span>{teamNames[m.teamA]}</span> <small>x</small> <span>{teamNames[m.teamB]}</span>
                {turn(i)}
              </span>
              {!playing && (
                <Button variant={m.id === nextId ? "primary" : "outline"} onClick={() => act({ type: "start", matchId: m.id })}>
                  Começar
                </Button>
              )}
            </li>
          ) : (
            <li key={m.id} className={matchStyles.running}>
              <h2>
                Jogo {i + 1}: {pair(m)}
              </h2>
              <p className={matchStyles.time}>
                <Clock startedAt={m.startedAt!} minutes={game.matchMinutes} />
              </p>
              {turn(i, true)}
              <div className={styles.sides}>
                <Side game={game} match={m} team={m.teamA} score={m.scoreA} act={act} />
                <Side game={game} match={m} team={m.teamB} score={m.scoreB} act={act} />
              </div>
              <div className={styles.action}>
                <Button onClick={() => setFinishing(m)}>Encerrar jogo</Button>
              </div>
            </li>
          ),
        )}
      </ol>

      {finishing && (
        <Confirm
          title="Encerrar este jogo?"
          detail="Depois disso, só quem organiza muda o placar."
          action="Encerrar"
          onCancel={() => setFinishing(null)}
          onConfirm={() => {
            act({ type: "finish", matchId: finishing.id });
            setFinishing(null);
          }}
        />
      )}
    </Screen>
  );
}

const OWN_GOAL = "contra";
type SideProps = { game: MarkedGame; match: MarkedMatch; team: number; score: number; act: (action: NewAction) => void };

function Side({ game, match, team, score, act }: SideProps) {
  const { name, players } = game.teams[team]!;
  const people = [
    { title: name, players },
    ...game.teams.filter((_, i) => i !== team && i !== match.teamA && i !== match.teamB).map((t) => ({ title: t.name, players: t.players })),
    { title: "Reservas", players: game.reserves },
    game.fixed,
  ];
  const names = new Map([...game.teams.flatMap((t) => t.players), ...game.reserves, ...game.fixed.players].map((p) => [p.id, p.name]));
  return (
    <div className={styles.side}>
      <h3>{name}</h3>
      <output>{score}</output>
      <select
        aria-label={`Gol do ${name}`}
        value=""
        disabled={score >= MAX_SCORE}
        onChange={({ target: { value } }) =>
          act({ type: "goal", matchId: match.id, team, playerId: value === OWN_GOAL ? null : value, ownGoal: value === OWN_GOAL })
        }
      >
        <option value="" disabled>
          + Gol de quem?
        </option>
        {people.map(
          (group) =>
            group.players.length > 0 && (
              <optgroup key={group.title} label={group.title}>
                {group.players.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </optgroup>
            ),
        )}
        <option value={OWN_GOAL}>Gol contra</option>
      </select>
      {match.goals
        .filter((g) => g.team === team)
        .map((g) => {
          const who = g.ownGoal ? "Gol contra" : (names.get(g.playerId ?? "") ?? "Sem autor");
          return (
            <button key={g.id} type="button" aria-label={`Desfazer gol: ${who}, ${name}`} onClick={() => act({ type: "undo", matchId: match.id, goalId: g.id })}>
              <span>{who}</span> <small>Desfazer</small>
            </button>
          );
        })}
    </div>
  );
}
