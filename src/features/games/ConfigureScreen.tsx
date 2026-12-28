import { useState } from "react";
import { useNavigate } from "react-router";
import { useGroup } from "../../app/GroupLayout";
import { games } from "../../data";
import { DrawWouldBeLost } from "../../data/repositories";
import { formationsFor } from "../../domain/formations";
import { countFixed, describeSetup, MAX_TEAMS, MIN_TEAMS, suggestSetup } from "../../domain/suggestGame";
import type { DrawMode } from "../../domain/types";
import { ActionBar, Button, Chips, Confirm, Section, Segmented, Stepper } from "../../ui/controls";
import { Screen } from "../../ui/Screen";
import styles from "./ConfigureScreen.module.css";
import { GameSteps, MIN_PER_TEAM, useGame } from "./GameLayout";

export function ConfigureGame() {
  const { game } = useGame();
  // Mudou quem vem: a sugestão é refeita.
  return <ConfigureForm key={game.players.map((p) => p.id).join()} />;
}

function ConfigureForm() {
  const { group, sport } = useGroup();
  const { game, setGame } = useGame();
  const { fieldTypes } = sport.config;
  const navigate = useNavigate();
  const present = game.players.length;
  const fixed = countFixed(sport.config, game.players);
  const suggestFor = (id: string) => suggestSetup(fieldTypes.find((f) => f.id === id)!, present, fixed);

  const [fieldTypeId, setFieldTypeId] = useState(game.fieldTypeId);
  // Já sorteado: mostra o que foi usado. Senão, sugere pelos presentes.
  const [setup, setSetup] = useState(() => (game.drawResult ? game : suggestFor(game.fieldTypeId)));
  const [chosenFormation, setChosenFormation] = useState(game.formation.id);
  const [drawMode, setDrawMode] = useState<DrawMode>(game.drawMode);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);

  const { teamCount, playersPerTeam } = setup;
  const field = fieldTypes.find((f) => f.id === fieldTypeId)!;
  const options = formationsFor(sport.config, fieldTypeId, playersPerTeam);
  const formation = options.find((f) => f.id === chosenFormation) ?? options[0]!;
  const needed = teamCount * MIN_PER_TEAM;
  const keepsDraw =
    !!game.drawResult &&
    fieldTypeId === game.fieldTypeId &&
    playersPerTeam === game.playersPerTeam &&
    formation.id === game.formation.id &&
    teamCount === game.teamCount &&
    drawMode === game.drawMode;

  async function draw(discardDraw: boolean) {
    setAsking(false);
    setBusy(true);
    setError(null);
    try {
      const input = { fieldTypeId, playersPerTeam, formationId: formation.id, teamCount, drawMode };
      await games.update(group.id, game.id, input, discardDraw);
      setGame(await games.draw(group.id, game.id));
      navigate("../times", { replace: true });
    } catch (e) {
      // Outro admin sorteou enquanto esta tela estava aberta.
      if (e instanceof DrawWouldBeLost) setAsking(true);
      else setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <Screen top={<GameSteps current="configurar" game={game} />}>
      <p className={styles.summary} role="status">
        {describeSetup(sport.config, present, fixed, setup)}
      </p>

      <Section title="Times">
        <Stepper
          label="Times"
          value={teamCount}
          min={MIN_TEAMS}
          max={MAX_TEAMS}
          onChange={(value) => setSetup({ playersPerTeam, teamCount: value })}
        />
        <Stepper
          label="Jogadores por time"
          value={playersPerTeam}
          min={field.minPlayers}
          max={field.maxPlayers}
          onChange={(value) => setSetup({ teamCount, playersPerTeam: value })}
        />
      </Section>

      <Section title="Campo">
        <Segmented
          label="Tipo de campo"
          value={fieldTypeId}
          options={fieldTypes.map((f) => ({ id: f.id, label: f.name }))}
          onChange={(id) => {
            setFieldTypeId(id);
            setSetup(suggestFor(id));
          }}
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
      </Section>

      {asking && (
        <Confirm title="Isso apaga o sorteio atual" action="Apagar sorteio" onCancel={() => setAsking(false)} onConfirm={() => draw(true)} />
      )}

      <ActionBar error={error}>
        {keepsDraw ? (
          <Button variant="primary" onClick={() => navigate("../times", { replace: true })}>
            Ver times
          </Button>
        ) : (
          <Button variant="primary" disabled={busy || present < needed} onClick={() => (game.drawResult ? setAsking(true) : draw(false))}>
            {present < needed ? `Precisa de ${needed} presentes` : busy ? "Sorteando" : "Sortear"}
          </Button>
        )}
      </ActionBar>
    </Screen>
  );
}
