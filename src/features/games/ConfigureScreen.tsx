import { useState } from "react";
import { useNavigate } from "react-router";
import { useGroup } from "../../app/GroupLayout";
import { games } from "../../data";
import { formationsFor, sizeLimits } from "../../domain/formations";
import { countFixed, describePresent, describeSetup, gameOptions, MAX_TEAMS, MIN_TEAMS, modeLabels, type Setup } from "../../domain/gameOptions";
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

  const saved = { ...game, formationId: game.formation.id };
  const { fieldTypeId, teamCount, playersPerTeam, rotatingMode, formationId, drawMode } = { ...saved, ...autosave.draft };
  const setup: Setup = { teamCount, playersPerTeam, rotatingMode };
  const present = game.players.length;
  const fixed = countFixed(sport.config, game.players);
  const field = fieldTypes.find((f) => f.id === fieldTypeId)!;
  const limits = sizeLimits(sport.config, field, rotatingMode);
  const choices = gameOptions(sport.config, field, present, fixed);
  const isCurrent = (o: Setup) => o.teamCount === teamCount && o.playersPerTeam === playersPerTeam && o.rotatingMode === rotatingMode;
  const formations = formationsFor(sport.config, fieldTypeId, playersPerTeam, rotatingMode);
  const formation = formations.find((f) => f.id === formationId) ?? formations[0]!;
  const apart = rotatingMode === "field" ? fixed : 0;
  const needed = teamCount * MIN_PER_TEAM + apart;
  const blocked =
    rotatingMode === "field" && !fixed
      ? "Ninguém para ficar fixo no campo"
      : present < needed
        ? `Precisa de ${needed} presentes`
        : null;

  /** O formato vai sempre inteiro, para a formação nunca ficar de um tamanho e o time de outro. */
  function change(next: Partial<Setup & { fieldTypeId: string; formationId: string }>) {
    const format = { fieldTypeId, ...setup, formationId: formation.id, ...next };
    const { min, max } = sizeLimits(sport.config, fieldTypes.find((f) => f.id === format.fieldTypeId)!, format.rotatingMode);
    format.playersPerTeam = Math.min(max, Math.max(min, format.playersPerTeam));
    const fits = formationsFor(sport.config, format.fieldTypeId, format.playersPerTeam, format.rotatingMode);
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
      <p className={styles.summary}>{describePresent(sport.config, present, fixed)}</p>

      <Section title="Campo">
        <Segmented
          label="Tipo de campo"
          value={fieldTypeId}
          options={fieldTypes.map((f) => ({ id: f.id, label: f.name }))}
          onChange={(id) => id !== fieldTypeId && change({ fieldTypeId: id })}
        />
      </Section>

      {choices.length > 0 && (
        <Section title="Opções">
          <ul className={styles.options}>
            {choices.map((o) => (
              <li key={`${o.teamCount}-${o.playersPerTeam}-${o.rotatingMode}`}>
                <button type="button" aria-pressed={isCurrent(o)} onClick={() => !isCurrent(o) && change(o)}>
                  {describeSetup(sport.config, o, present, fixed)}
                </button>
              </li>
            ))}
          </ul>
        </Section>
      )}

      <Section title="Times">
        <Stepper label="Times" value={teamCount} min={MIN_TEAMS} max={MAX_TEAMS} onChange={(value) => change({ teamCount: value })} />
        <Stepper
          label="Jogadores por time"
          value={playersPerTeam}
          min={limits.min}
          max={limits.max}
          onChange={(value) => change({ playersPerTeam: value })}
        />
        <p className={styles.current} role="status">
          {describeSetup(sport.config, setup, present, fixed)}
        </p>
      </Section>

      {sport.config.rotatingPositionId && (
        <Section title={sport.config.positions.find((p) => p.id === sport.config.rotatingPositionId)!.name}>
          <Chips
            label="Quem fica na posição"
            options={modeLabels(sport.config)}
            selected={[rotatingMode]}
            onToggle={(mode) => mode !== rotatingMode && change({ rotatingMode: mode })}
          />
        </Section>
      )}

      <Section title="Formação">
        <Chips
          label="Formação"
          options={formations.map((f) => ({ id: f.id, label: f.name }))}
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
          <Button variant="primary" disabled={busy || !!blocked} onClick={() => go(true)}>
            {blocked ?? (busy ? "Sorteando" : "Sortear")}
          </Button>
        )}
      </ActionBar>
    </Screen>
  );
}
