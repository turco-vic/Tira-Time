import { useState } from "react";
import type { GameDetails } from "../../data/repositories";
import { fullRound, inOrder, isRunning, isWaiting, MAX_SCORE, nextMatch, summarize, withScore, type Match, type MatchRule } from "../../domain/matches";
import type { TeamView } from "../../domain/overall";
import { Button, Confirm, Section, Segmented, Stepper } from "../../ui/controls";
import { ChevronDownIcon } from "../../ui/icons";
import styles from "./Matches.module.css";
import { fixedTurns } from "../../domain/fixedTurns";
import { Clock } from "./Clock";
import { FixedTurn } from "./FixedTurn";
import { MatchScore } from "./MatchScore";
import { Summary } from "./Summary";
import type { MatchActions } from "./useMatches";

type People = { title: string; people: { id: string; name: string }[] };
type Props = {
  teams: TeamView[];
  /** Quem não é de nenhum time, mas pode ter entrado e feito gol. */
  others: People[];
  names: ReadonlyMap<string, string>;
  /** Fixos no campo, que se revezam entre os times. */
  fixed: { title: string; ids: string[] };
  game: GameDetails;
  actions: MatchActions;
};

export function Matches({ teams, others, names, fixed, game, actions }: Props) {
  const { matchMinutes, matchRule } = game;
  const matches = inOrder(game.matches);
  const turns = fixedTurns(fixed.ids, matches);
  const [openId, setOpenId] = useState<string | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const teamNames = teams.map((t) => t.name);
  const playing = matches.some(isRunning);
  const nextId = matches.find(isWaiting)?.id;
  const summary = summarize(teams.length, matches);

  const turn = (i: number, withTeams = false) => {
    const { teamA, teamB } = matches[i]!;
    const pair = turns[i];
    if (!pair) return null;
    const name = (id: string | null) => (id && names.get(id)) || null;
    return <FixedTurn title={fixed.title} names={[name(pair[0]), name(pair[1])]} teams={withTeams ? [teamNames[teamA]!, teamNames[teamB]!] : undefined} />;
  };

  const editor = (match: Match) => (
    <ScoreEditor match={match} teams={teams} others={others} names={names} onChange={actions.save} onRemove={() => setRemoving(match.id)} />
  );

  return (
    <Section title="Jogos" id="jogos">
      <Stepper label="Minutos por jogo" value={matchMinutes} min={1} max={90} onChange={(value) => actions.settings({ matchMinutes: value })} />
      {teams.length > 2 && (
        <div className={styles.rule}>
          <Segmented
            label="Quem joga a próxima"
            value={matchRule}
            options={[
              { id: "loserLeaves", label: "Quem perde sai" },
              { id: "rotation", label: "Rodízio fixo" },
            ]}
            onChange={(rule) => rule !== matchRule && actions.settings({ matchRule: rule })}
          />
        </div>
      )}

      {matches.length > 0 && (
        <ol className={styles.list} aria-label="Lista de jogos">
          {matches.map((m, i) =>
            m.finished ? (
              <li key={m.id}>
                <button type="button" className={styles.finished} aria-expanded={openId === m.id} onClick={() => setOpenId(openId === m.id ? null : m.id)}>
                  <MatchScore {...m} names={teamNames} number={i + 1} />
                  <ChevronDownIcon />
                </button>
                {openId === m.id && editor(m)}
              </li>
            ) : isWaiting(m) ? (
              <li key={m.id} className={styles.waiting}>
                <span>
                  <small>Jogo {i + 1}:</small> <span>{teamNames[m.teamA]}</span> <small>x</small> <span>{teamNames[m.teamB]}</span>
                  {turn(i)}
                </span>
                {!playing && (
                  <Button variant={m.id === nextId ? "primary" : "outline"} onClick={() => actions.save({ ...m, startedAt: new Date().toISOString() })}>
                    Começar
                  </Button>
                )}
                <button
                  type="button"
                  className={styles.remove}
                  aria-label={`Tirar da fila: ${teamNames[m.teamA]} x ${teamNames[m.teamB]}`}
                  onClick={() => actions.remove(m.id)}
                >
                  ×
                </button>
              </li>
            ) : (
              <li key={m.id} className={styles.running}>
                <h3>
                  Jogo {i + 1}: {teamNames[m.teamA]} x {teamNames[m.teamB]}
                </h3>
                <p className={styles.time}>
                  <Clock startedAt={m.startedAt!} minutes={matchMinutes} />
                </p>
                {turn(i, true)}
                {editor(m)}
                <div className={styles.action}>
                  <Button onClick={() => actions.save({ ...m, finished: true })}>Encerrar jogo</Button>
                </div>
              </li>
            ),
          )}
        </ol>
      )}

      {(teams.length > 2 || !playing) && (
        // A chave refaz a sugestão a cada partida, regra ou placar corrigido.
        <NewMatch
          key={JSON.stringify([matchRule, matches.map((m) => [m.id, m.finished, ...(m.finished ? [m.scoreA, m.scoreB] : [])])])}
          names={teamNames}
          rule={matchRule}
          matches={matches}
          onCreate={actions.save}
        />
      )}

      {summary.matches > 0 && (
        <Summary
          matches={summary.matches}
          standings={summary.teams}
          names={teamNames}
          scorers={summary.scorers.map(({ playerId, goals }) => ({ name: names.get(playerId) ?? "", goals }))}
        />
      )}

      {removing && (
        <Confirm
          title="Excluir este jogo?"
          detail="O placar e os gols dele são apagados."
          action="Excluir"
          onCancel={() => setRemoving(null)}
          onConfirm={() => {
            actions.remove(removing);
            setRemoving(null);
          }}
        />
      )}
    </Section>
  );
}

type NewMatchProps = { names: string[]; rule: MatchRule; matches: Match[]; onCreate: (match: Match) => void };

function NewMatch({ names, rule, matches, onCreate }: NewMatchProps) {
  const chooses = names.length > 2;
  /** Nada em andamento nem na fila: a próxima pode começar já. */
  const free = matches.every((m) => m.finished);
  // Com jogos por vir ninguém sabe quem perde: a sugestão reveza os confrontos.
  const next = nextMatch(names.length, free ? rule : "rotation", matches);
  const [[teamA, teamB], setTeams] = useState(next.teams);

  const create = ([a, b]: [number, number], startedAt: string | null) =>
    onCreate({ id: crypto.randomUUID(), teamA: a, teamB: b, scoreA: 0, scoreB: 0, startedAt, finished: false, goals: [] });

  /** Escolher o time que já está do outro lado inverte os dois. */
  const choose = (side: 0 | 1, team: number) =>
    setTeams(([a, b]) => (side === 0 ? [team, team === b ? a : b] : [team === a ? b : a, team]));

  const select = (side: 0 | 1, value: number) => (
    <select aria-label={side ? "Segundo time" : "Primeiro time"} value={value} onChange={(e) => choose(side, Number(e.target.value))}>
      {names.map((name, i) => (
        <option key={name} value={i}>
          {name}
        </option>
      ))}
    </select>
  );

  return (
    <div className={styles.next}>
      {chooses && (
        <>
          <h3>{free ? "Próximo jogo" : "Adicionar jogo"}</h3>
          <div className={styles.pair}>
            {select(0, teamA)}
            <span>x</span>
            {select(1, teamB)}
          </div>
          {next.leaves !== null && (
            <p>
              {next.draw ? "Empate: " : ""}sai o {names[next.leaves]}
              {next.draw ? ", que jogou mais seguido" : ""}.
            </p>
          )}
        </>
      )}
      {free && (
        <Button variant="primary" onClick={() => create([teamA, teamB], new Date().toISOString())}>
          Começar jogo
        </Button>
      )}
      {chooses && (
        <div className={styles.add}>
          <Button onClick={() => create([teamA, teamB], null)}>{free ? "Deixar na fila" : "Adicionar jogo"}</Button>
          <Button onClick={() => fullRound(names.length, matches).forEach((pair) => create(pair, null))}>Adicionar rodada</Button>
        </div>
      )}
      {chooses && <p>A rodada põe na fila todos contra todos: {(names.length * (names.length - 1)) / 2} jogos.</p>}
    </div>
  );
}

type EditorProps = Pick<Props, "teams" | "others" | "names"> & { match: Match; onChange: (match: Match) => void; onRemove: () => void };

const OWN_GOAL = "contra";

function ScoreEditor({ match, teams, others, names, onChange, onRemove }: EditorProps) {
  return (
    <div className={styles.editor}>
      {([[match.teamA, match.scoreA], [match.teamB, match.scoreB]] as const).map(([team, score]) => {
        const { name, slots } = teams[team]!;
        const goals = match.goals.flatMap((goal, index) => (goal.team === team ? [{ goal, index }] : []));
        const groups: People[] = [{ title: name, people: slots.flatMap((s) => s.player ?? []) }, ...others];
        return (
          <div key={team}>
            <Stepper label={name} value={score} min={0} max={MAX_SCORE} onChange={(value) => onChange(withScore(match, team, value))} />
            {score > 0 && (
              <div className={styles.goals}>
                {goals.map(({ goal, index }) => {
                  const who = goal.ownGoal ? "Gol contra" : (names.get(goal.playerId ?? "") ?? "Sem autor");
                  return (
                    <button
                      key={index}
                      type="button"
                      aria-label={`Tirar ${who} dos gols`}
                      onClick={() => onChange({ ...match, goals: match.goals.filter((_, i) => i !== index) })}
                    >
                      {who} <span aria-hidden="true">×</span>
                    </button>
                  );
                })}
                {goals.length < score && (
                  <select
                    aria-label={`Quem fez o gol do ${name}`}
                    value=""
                    onChange={({ target: { value } }) =>
                      onChange({
                        ...match,
                        goals: [...match.goals, { team, playerId: value === OWN_GOAL ? null : value, ownGoal: value === OWN_GOAL }],
                      })
                    }
                  >
                    <option value="" disabled>
                      Quem fez?
                    </option>
                    {groups.map(
                      ({ title, people }) =>
                        people.length > 0 && (
                          <optgroup key={title} label={title}>
                            {people.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.name}
                              </option>
                            ))}
                          </optgroup>
                        ),
                    )}
                    <option value={OWN_GOAL}>Gol contra</option>
                  </select>
                )}
              </div>
            )}
          </div>
        );
      })}
      <Button variant="text" onClick={onRemove}>
        Excluir jogo
      </Button>
    </div>
  );
}
