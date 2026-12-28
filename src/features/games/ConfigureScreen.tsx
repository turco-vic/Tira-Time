import { useState } from "react";
import { useNavigate } from "react-router";
import { useGroup } from "../../app/GroupLayout";
import { games } from "../../data";
import { formationsFor } from "../../domain/formations";
import { countFixed, describeSetup, MAX_TEAMS, MIN_TEAMS, suggestSetup, type Setup } from "../../domain/suggestGame";
import type { DrawMode } from "../../domain/types";
import { ActionBar, Button, Chips, Confirm, Section, Segmented, Stepper } from "../../ui/controls";
import { Screen } from "../../ui/Screen";
import styles from "./ConfigureScreen.module.css";
import { GameSteps, MIN_PER_TEAM, useGame } from "./GameLayout";

export function ConfigureGame() {
  const { group, sport } = useGroup();
  const { game, setGame, autosave } = useGame();
  const { fieldTypes } = sport.config;
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // A sugestão pelos presentes já vem salva no jogo, feita pela API quando a presença muda.
  const saved = { ...game, formationId: game.formation.id };
  const { fieldTypeId, teamCount, playersPerTeam, formationId, drawMode } = { ...saved, ...autosave.draft };
  const present = game.players.length;
  const fixed = countFixed(sport.config, game.players);
  const field = fieldTypes.find((f) => f.id === fieldTypeId)!;
  const options = formationsFor(sport.config, fieldTypeId, playersPerTeam);
  const formation = options.find((f) => f.id === formationId) ?? options[0]!;
  const needed = teamCount * MIN_PER_TEAM;

  /** O formato vai sempre inteiro, para a formação nunca ficar de um tamanho e o time de outro. */
  function change(next: Partial<Setup & { fieldTypeId: string; formationId: string }>) {
    const format = { fieldTypeId, teamCount, playersPerTeam, formationId: formation.id, ...next };
    const fits = formationsFor(sport.config, format.fieldTypeId, format.playersPerTeam);
    const chosen = fits.find((f) => f.id === format.formationId) ?? fits[0]!;
    autosave.change({ ...format, formationId: chosen.id });
  }

  /** Só sai da tela com a configuração salva. */
  async function go(draw: boolean) {
    setBusy(true);
    setError(null);
    try {
      if (await autosave.flush()) {
        if (draw) setGame(await games.draw(group.id, game.id));
        navigate("../times", { replace: true });
        return;
      }
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  }

  return (
    <Screen top={<GameSteps current="configurar" game={game} />}>
      <p className={styles.summary} role="status">
        {describeSetup(sport.config, present, fixed, { teamCount, playersPerTeam })}
      </p>

      <Section title="Times">
        <Stepper
          label="Times"
          value={teamCount}
          min={MIN_TEAMS}
          max={MAX_TEAMS}
          onChange={(value) => change({ teamCount: value })}
        />
        <Stepper
          label="Jogadores por time"
          value={playersPerTeam}
          min={field.minPlayers}
          max={field.maxPlayers}
          onChange={(value) => change({ playersPerTeam: value })}
        />
      </Section>

      <Section title="Campo">
        <Segmented
          label="Tipo de campo"
          value={fieldTypeId}
          options={fieldTypes.map((f) => ({ id: f.id, label: f.name }))}
          onChange={(id) =>
            id !== fieldTypeId && change({ fieldTypeId: id, ...suggestSetup(fieldTypes.find((f) => f.id === id)!, present, fixed) })
          }
        />
      </Section>

      <Section title="Formação">
        <Chips
          label="Formação"
          options={options.map((f) => ({ id: f.id, label: f.name }))}
          selected={[formation.id]}
          onToggle={(id) => id !== formation.id && change({ formationId: id })}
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
          onChange={(mode: DrawMode) => autosave.change({ drawMode: mode }, false)}
        />
      </Section>

      {autosave.asking && (
        <Confirm title="Isso apaga o sorteio atual" action="Apagar sorteio" onCancel={autosave.cancel} onConfirm={autosave.confirm} />
      )}

      <ActionBar error={error ?? autosave.error}>
        {autosave.upToDate ? (
          <Button variant="primary" disabled={busy} onClick={() => go(false)}>
            Ver times
          </Button>
        ) : (
          <Button variant="primary" disabled={busy || present < needed} onClick={() => go(true)}>
            {present < needed ? `Precisa de ${needed} presentes` : busy ? "Sorteando" : "Sortear"}
          </Button>
        )}
      </ActionBar>
    </Screen>
  );
}
