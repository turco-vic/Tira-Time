import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { useGroup } from "../../app/GroupLayout";
import { games } from "../../data";
import { formationsFor, sizeLimits } from "../../domain/formations";
import {
  crowdOf,
  describePresent,
  describeSetup,
  fitsCrowd,
  gameOptions,
  MAX_TEAMS,
  MIN_TEAMS,
  modeLabels,
  setupWarnings,
  type Setup,
} from "../../domain/gameOptions";
import type { DrawMode } from "../../domain/types";
import { ActionBar, Button, Chips, Confirm, Section, Segmented, Stepper } from "../../ui/controls";
import { ChevronDownIcon } from "../../ui/icons";
import { Screen } from "../../ui/Screen";
import styles from "./ConfigureScreen.module.css";
import { GameSteps, lostMatches, MIN_PER_TEAM, useGame } from "./GameLayout";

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
  const crowd = crowdOf(sport.config, game.players);
  const { present, fixed } = crowd;
  const field = fieldTypes.find((f) => f.id === fieldTypeId)!;
  const limits = sizeLimits(sport.config, field, rotatingMode);
  const choices = gameOptions(sport.config, field, present, fixed);
  const warnings = setupWarnings(sport.config, setup, crowd);
  const isCurrent = (o: Setup) => o.teamCount === teamCount && o.playersPerTeam === playersPerTeam && o.rotatingMode === rotatingMode;
  const custom = !choices.some(isCurrent);
  const [customizing, setCustomizing] = useState(false);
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

  // Chegou da presença com uma configuração que não serve para quem vem: começa pela melhor opção.
  const arrived = !!(useLocation().state as { fromAttendance?: boolean } | null)?.fromAttendance;
  useEffect(() => {
    if (!arrived) return;
    navigate(".", { replace: true, state: null });
    if (!game.drawResult && choices[0] && !fitsCrowd(sport.config, field, setup, crowd)) change(choices[0]);
  }, [arrived]);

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

      <Section title="Opções">
        <ul className={styles.options}>
          {choices.map((o) => (
            <li key={`${o.teamCount}-${o.playersPerTeam}-${o.rotatingMode}`}>
              <button type="button" aria-pressed={isCurrent(o)} onClick={() => !isCurrent(o) && change(o)}>
                {describeSetup(sport.config, o, crowd)}
              </button>
            </li>
          ))}
          {custom && (
            <li>
              <button type="button" aria-pressed="true" onClick={() => setCustomizing(true)}>
                <small>Personalizado</small>
                {describeSetup(sport.config, setup, crowd)}
              </button>
            </li>
          )}
        </ul>
        <div role="status">
          {warnings.map((w) => (
            <p key={w} className={styles.warning}>
              {w}
            </p>
          ))}
        </div>
      </Section>

      <details className={styles.customize} open={customizing} onToggle={(e) => setCustomizing(e.currentTarget.open)}>
        <summary>
          Personalizar
          <ChevronDownIcon />
        </summary>
        <Stepper label="Times" value={teamCount} min={MIN_TEAMS} max={MAX_TEAMS} onChange={(value) => change({ teamCount: value })} />
        <Stepper
          label="Jogadores por time"
          value={playersPerTeam}
          min={limits.min}
          max={limits.max}
          onChange={(value) => change({ playersPerTeam: value })}
        />
        {sport.config.rotatingPositionId && (
          <div className={styles.mode}>
            <Chips
              label={`Modo de ${sport.config.positions.find((p) => p.id === sport.config.rotatingPositionId)!.name.toLowerCase()}`}
              options={modeLabels(sport.config)}
              selected={[rotatingMode]}
              onToggle={(mode) => mode !== rotatingMode && change({ rotatingMode: mode })}
            />
          </div>
        )}
      </details>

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
        <Confirm title="Isso apaga o sorteio atual" detail={lostMatches(game)} action="Apagar sorteio" onCancel={autosave.cancel} onConfirm={autosave.confirm} />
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
