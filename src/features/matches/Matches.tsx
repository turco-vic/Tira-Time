import { useState } from "react";
import type { GameDetails } from "../../data/repositories";
import { MAX_SCORE, nextMatch, summarize, withScore, type Match } from "../../domain/matches";
import type { TeamView } from "../../domain/overall";
import { Button, Confirm, Section, Segmented, Stepper } from "../../ui/controls";
import { ChevronDownIcon } from "../../ui/icons";
import styles from "./Matches.module.css";
import { MatchScore } from "./MatchScore";
import type { MatchActions } from "./useMatches";

type People = { title: string; people: { id: string; name: string }[] };
type Props = {
  teams: TeamView[];
  /** Quem não é de nenhum time, mas pode ter entrado e feito gol. */
  others: People[];
  names: ReadonlyMap<string, string>;
  game: GameDetails;
  actions: MatchActions;
};

export function Matches({ teams, others, names, game, actions }: Props) {
  const { matches, matchMinutes, matchRule } = game;
  const [openId, setOpenId] = useState<string | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const teamNames = teams.map((t) => t.name);
  const running = matches.filter((m) => !m.finished);
  const summary = summarize(teams.length, matches);

  const editor = (match: Match) => (
    <ScoreEditor match={match} teams={teams} others={others} names={names} onChange={actions.save} onRemove={() => setRemoving(match.id)} />
  );

  return (
    <Section title="Partidas">
      <Stepper label="Minutos por partida" value={matchMinutes} min={1} max={90} onChange={(value) => actions.settings({ matchMinutes: value })} />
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
        <ol className={styles.list}>
          {matches.map((m, i) =>
            m.finished ? (
              <li key={m.id}>
                <button type="button" className={styles.finished} aria-expanded={openId === m.id} onClick={() => setOpenId(openId === m.id ? null : m.id)}>
                  <MatchScore {...m} names={teamNames} />
                  <ChevronDownIcon />
                </button>
                {openId === m.id && editor(m)}
              </li>
            ) : (
              <li key={m.id} className={styles.running}>
                <h3>
                  Partida {i + 1} <span>{matchMinutes} min</span>
                </h3>
                {editor(m)}
                <div className={styles.action}>
                  <Button onClick={() => actions.save({ ...m, finished: true })}>Encerrar partida</Button>
                </div>
              </li>
            ),
          )}
        </ol>
      )}

      {running.length === 0 && (
        // A chave refaz a sugestão a cada partida, regra ou placar corrigido.
        <NewMatch key={JSON.stringify([matchRule, matches.map((m) => [m.id, m.scoreA, m.scoreB])])} names={teamNames} game={game} onCreate={actions.save} />
      )}

      {summary.matches > 0 && (
        <section className={styles.summary} aria-label="Resumo">
          <h3>Resumo</h3>
          <p>{summary.matches === 1 ? "1 partida" : `${summary.matches} partidas`}</p>
          <ul>
            {summary.teams.map(({ team, wins, played }) => (
              <li key={team}>
                <span>{teamNames[team]}</span>
                <small>{played === 1 ? "1 jogo" : `${played} jogos`}</small>
                <b>{wins === 1 ? "1 vitória" : `${wins} vitórias`}</b>
              </li>
            ))}
          </ul>
          {summary.scorers.length > 0 && (
            <>
              <h3>Artilheiros</h3>
              <ul>
                {summary.scorers.map(({ playerId, goals }) => (
                  <li key={playerId}>
                    <span>{names.get(playerId)}</span>
                    <b>{goals === 1 ? "1 gol" : `${goals} gols`}</b>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      )}

      {removing && (
        <Confirm
          title="Excluir esta partida?"
          detail="O placar e os gols dela são apagados."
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

function NewMatch({ names, game, onCreate }: { names: string[]; game: GameDetails; onCreate: (match: Match) => void }) {
  const next = nextMatch(names.length, game.matchRule, game.matches);
  const [[teamA, teamB], setTeams] = useState(next.teams);
  const chooses = names.length > 2;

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
          <h3>Próxima partida</h3>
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
      <Button
        variant="primary"
        onClick={() => onCreate({ id: crypto.randomUUID(), teamA, teamB, scoreA: 0, scoreB: 0, finished: false, goals: [] })}
      >
        Começar partida
      </Button>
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
        Excluir partida
      </Button>
    </div>
  );
}
