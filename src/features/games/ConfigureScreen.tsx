import { useState } from "react";
import { useNavigate } from "react-router";
import { useGroup } from "../../app/GroupLayout";
import { games } from "../../data";
import { DrawWouldBeLost, type GameDetails, type GameSettings } from "../../data/repositories";
import { useData } from "../../data/useData";
import { formationsFor } from "../../domain/formations";
import { fromInputs, toInputs } from "../../domain/formatDate";
import type { DrawMode, SportConfig } from "../../domain/types";
import { ActionBar, Button, Chips, Confirm, Labeled, Section, Segmented, Stepper } from "../../ui/controls";
import { BackLink, Screen, Status } from "../../ui/Screen";
import { GameSteps, useGame } from "./GameLayout";
import styles from "./ConfigureScreen.module.css";

const DAY = 24 * 60 * 60 * 1000;
const MAX_TEAMS = 8;

/** Repete o último jogo na semana seguinte. Sem nenhum, começa com o padrão do esporte. */
function suggest(config: SportConfig, last?: GameSettings & { formation: { id: string } }): GameSettings & { formationId?: string } {
  const field = config.fieldTypes.find((f) => f.id === last?.fieldTypeId) ?? config.fieldTypes[0]!;
  if (!last || field.id !== last.fieldTypeId) {
    const today = toInputs(new Date()).date;
    return {
      startsAt: fromInputs(today, "20:00"),
      location: null,
      fieldTypeId: field.id,
      playersPerTeam: field.defaultPlayers,
      teamCount: 2,
      drawMode: "balanced",
    };
  }
  let next = new Date(last.startsAt).getTime() + 7 * DAY;
  while (next < Date.now()) next += 7 * DAY;
  return { ...last, startsAt: new Date(next).toISOString(), formationId: last.formation.id };
}

export function NewGame() {
  const { group, sport } = useGroup();
  const { data, error } = useData(`games:${group.id}`, () => games.list(group.id));
  if (!data) return <Status error={error} />;
  return <ConfigureForm initial={suggest(sport.config, data[0])} />;
}

export function ConfigureGame() {
  const { game, setGame } = useGame();
  return <ConfigureForm initial={{ ...game, formationId: game.formation.id }} game={game} setGame={setGame} />;
}

type Props = {
  initial: GameSettings & { formationId?: string };
  game?: GameDetails;
  setGame?: (game: GameDetails) => void;
};

function ConfigureForm({ initial, game, setGame }: Props) {
  const { group, sport } = useGroup();
  const { fieldTypes } = sport.config;
  const navigate = useNavigate();
  const [when, setWhen] = useState(() => toInputs(initial.startsAt));
  const [location, setLocation] = useState(initial.location ?? "");
  const [fieldTypeId, setFieldTypeId] = useState(initial.fieldTypeId);
  const [playersPerTeam, setPlayersPerTeam] = useState(initial.playersPerTeam);
  const [chosenFormation, setChosenFormation] = useState(initial.formationId);
  const [teamCount, setTeamCount] = useState(initial.teamCount);
  const [drawMode, setDrawMode] = useState<DrawMode>(initial.drawMode);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [asking, setAsking] = useState<"discard" | "remove" | null>(null);

  const field = fieldTypes.find((f) => f.id === fieldTypeId)!;
  const options = formationsFor(sport.config, fieldTypeId, playersPerTeam);
  const formation = options.find((f) => f.id === chosenFormation) ?? options[0]!;
  const gamePath = (id: string) => `/g/${group.id}/jogos/${id}/presenca`;

  const losesDraw =
    !!game?.drawResult &&
    (fieldTypeId !== game.fieldTypeId ||
      playersPerTeam !== game.playersPerTeam ||
      formation.id !== game.formation.id ||
      teamCount !== game.teamCount);

  async function save(discardDraw: boolean) {
    setAsking(null);
    setBusy(true);
    setError(null);
    const input = {
      startsAt: fromInputs(when.date, when.time),
      location: location.trim() || null,
      fieldTypeId,
      playersPerTeam,
      formationId: formation.id,
      teamCount,
      drawMode,
    };
    try {
      if (game && setGame) {
        setGame(await games.update(group.id, game.id, input, discardDraw));
        navigate(gamePath(game.id), { replace: true });
      } else {
        const created = await games.create(group.id, { ...input, playerIds: [] });
        navigate(gamePath(created.id), { replace: true });
      }
    } catch (e) {
      // Outro admin sorteou enquanto esta tela estava aberta.
      if (e instanceof DrawWouldBeLost) setAsking("discard");
      else setError((e as Error).message);
      setBusy(false);
    }
  }

  async function remove() {
    if (!game) return;
    setAsking(null);
    setBusy(true);
    try {
      await games.remove(group.id, game.id);
      navigate(`/g/${group.id}/jogos`, { replace: true });
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <Screen
      title={game ? undefined : "Novo jogo"}
      top={game ? <GameSteps current="configurar" game={game} /> : <BackLink to={`/g/${group.id}/jogos`} label="Jogos" />}
    >
      <div className={styles.when}>
        <Labeled label="Data">
          <input type="date" required value={when.date} onChange={(e) => setWhen({ ...when, date: e.target.value })} />
        </Labeled>
        <Labeled label="Hora">
          <input type="time" required value={when.time} onChange={(e) => setWhen({ ...when, time: e.target.value })} />
        </Labeled>
      </div>
      <Labeled label="Local (opcional)">
        <input value={location} maxLength={120} autoComplete="off" onChange={(e) => setLocation(e.target.value)} />
      </Labeled>

      <Section title="Campo">
        <Segmented
          label="Tipo de campo"
          value={fieldTypeId}
          options={fieldTypes.map((f) => ({ id: f.id, label: f.name }))}
          onChange={(id) => {
            setFieldTypeId(id);
            setPlayersPerTeam(fieldTypes.find((f) => f.id === id)!.defaultPlayers);
          }}
        />
        <Stepper
          label="Jogadores por time"
          value={playersPerTeam}
          min={field.minPlayers}
          max={field.maxPlayers}
          onChange={setPlayersPerTeam}
        />
      </Section>

      <Section title="Formação">
        <Chips
          label="Formação"
          options={options.map((f) => ({ id: f.id, label: f.name }))}
          selected={[formation.id]}
          onToggle={setChosenFormation}
        />
      </Section>

      <Section title="Sorteio">
        <Segmented
          label="Modo de sorteio"
          value={drawMode}
          options={[
            { id: "balanced", label: "Equilibrado" },
            { id: "random", label: "Aleatório" },
          ]}
          onChange={setDrawMode}
        />
        <Stepper label="Times" value={teamCount} min={2} max={MAX_TEAMS} onChange={setTeamCount} />
      </Section>

      {game && (
        <p className={styles.remove}>
          <Button variant="text" onClick={() => setAsking("remove")}>
            Apagar jogo
          </Button>
        </p>
      )}

      {asking === "discard" && (
        <Confirm title="Isso apaga o sorteio atual" action="Apagar sorteio" onCancel={() => setAsking(null)} onConfirm={() => save(true)} />
      )}
      {asking === "remove" && (
        <Confirm title="Apagar este jogo?" action="Apagar" onCancel={() => setAsking(null)} onConfirm={remove} />
      )}

      <ActionBar error={error}>
        <Button
          variant="primary"
          disabled={busy || !when.date || !when.time}
          onClick={() => (losesDraw ? setAsking("discard") : save(false))}
        >
          Continuar
        </Button>
      </ActionBar>
    </Screen>
  );
}
