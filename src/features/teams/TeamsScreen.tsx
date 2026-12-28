import { useEffect, useState } from "react";
import { Navigate } from "react-router";
import { useGroup } from "../../app/GroupLayout";
import { formatGameDate } from "../../domain/formatDate";
import { groupTitle, overall, shownOverall } from "../../domain/overall";
import { shareText } from "../../domain/shareText";
import { shortNames } from "../../domain/shortNames";
import type { DrawResult } from "../../domain/types";
import { ActionBar, Button } from "../../ui/controls";
import { copyText } from "../../ui/copyText";
import { ChevronDownIcon } from "../../ui/icons";
import { BackLink } from "../../ui/Screen";
import { useGame } from "../games/GameLayout";
import styles from "./TeamsScreen.module.css";
import { useTeams } from "./useTeams";
import { FieldView, FixedRow, ListView, StackedView, type Reserve } from "./views";
import { saveView, savedView, ViewSwitch, type View } from "./ViewSwitch";

export function TeamsScreen() {
  const { game } = useGame();
  return game.drawResult ? <Teams result={game.drawResult} /> : <Navigate to="../presenca" replace />;
}

function Teams({ result }: { result: DrawResult }) {
  const { group, sport } = useGroup();
  const { game, setGame } = useGame();
  const { formation } = game;
  const field = sport.config.fieldTypes.find((f) => f.id === game.fieldTypeId)!;
  const state = useTeams({ groupId: group.id, config: sport.config, game, result, setGame });
  const { players, teams, selected } = state;
  const [view, setView] = useState<View>(savedView);
  const [pair, setPair] = useState<[number, number]>([0, 1]);
  const [copied, setCopied] = useState<boolean | null>(null);

  useEffect(() => {
    if (copied === null) return;
    const timer = setTimeout(() => setCopied(null), 2500);
    return () => clearTimeout(timer);
  }, [copied]);

  /** Quem não está em nenhum time. Sem `positionId`, vale a posição principal. */
  const outside = (ids: string[], positionId?: string) =>
    ids.flatMap((id): Reserve[] => {
      const player = players.get(id);
      if (!player) return [];
      const at = positionId ?? player.primaryPositionId;
      const position = sport.config.positions.find((p) => p.id === at)?.abbr ?? "";
      return [{ id, name: player.name, position, overall: shownOverall(player, overall(sport.config, at, player.ratings))! }];
    });
  const reserves = outside(result.reserves);
  const fixed = outside(result.fixed ?? [], sport.config.rotatingPositionId);
  const improvised = teams.flatMap((t) => t.slots).filter((s) => s.outOfPosition && s.player);
  const crowded = teams
    .map((t) => ({ name: t.name, unknown: t.slots.flatMap((s) => (s.player?.unknown ? [s.player.name] : [])) }))
    .filter((t) => t.unknown.length > 1);
  const notes = [
    ...(improvised.length ? [`Fora de posição: ${improvised.map((s) => `${s.player!.name} (${s.label})`).join(", ")}`] : []),
    ...crowded.map((t) => `${t.name} tem mais de um sem notas: ${t.unknown.join(", ")}`),
  ];
  const choosesPair = view === "field" && teams.length > 2;

  const shared = {
    teams,
    reserves,
    field,
    shortNames: shortNames(game.players),
    note: notes.join(". ") || null,
    selectedId: selected?.id ?? null,
    onSelect: state.select,
  };

  async function copy() {
    const text = shareText({
      config: sport.config,
      formation,
      result,
      names: new Map(game.players.map((p) => [p.id, p.name])),
      title: group.name,
      startsAt: game.startsAt,
      location: game.location,
      url: `${window.location.origin}/j/${game.publicSlug}`,
    });
    setCopied(await copyText(text));
  }

  return (
    <main className={`${styles.screen} ${choosesPair ? styles.withPair : ""} ${fixed.length ? styles.withFixed : ""}`}>
      <header className={styles.header}>
        <div className={styles.top}>
          <BackLink to="../configurar" label="Configurar" />
          <ViewSwitch
            value={view}
            onChange={(next) => {
              setView(next);
              saveView(next);
            }}
          />
        </div>
        <div className={styles.titleRow}>
          <h1>{formatGameDate(game.startsAt)}</h1>
          {choosesPair && (
            <label className={styles.pair}>
              <select
                aria-label="Confronto"
                value={pair.join()}
                onChange={(e) => {
                  const [a, b] = e.target.value.split(",").map(Number);
                  setPair([a!, b!]);
                }}
              >
                {teams.flatMap((a, i) =>
                  teams.slice(i + 1).map((b, k) => (
                    <option key={`${i},${i + 1 + k}`} value={`${i},${i + 1 + k}`}>
                      {a.name} x {b.name}
                    </option>
                  )),
                )}
              </select>
              <ChevronDownIcon />
            </label>
          )}
        </div>
        <p className={styles.details}>
          {field.name} {game.playersPerTeam} · {formation.name}
          {game.location && ` · ${game.location}`}
        </p>
      </header>

      {fixed.length > 0 && <FixedRow {...shared} title={groupTitle(sport.config)} fixed={fixed} />}
      {view === "field" && <FieldView {...shared} pair={pair} />}
      {view === "list" && <ListView {...shared} />}
      {view === "stacked" && <StackedView {...shared} />}

      <ActionBar error={state.error ?? (copied === false ? "Não foi possível copiar." : null)}>
        {selected ? (
          <>
            <p className={styles.hint} role="status">
              {selected.name} selecionado. Toque em outro para trocar.
            </p>
            <Button onClick={state.cancel}>Cancelar</Button>
          </>
        ) : (
          <>
            <Button disabled={state.drawing} onClick={state.undo ?? state.redraw}>
              {state.undo ? "Desfazer sorteio" : "Sortear de novo"}
            </Button>
            <Button onClick={copy}>
              <span aria-live="polite">{copied ? "Copiado" : "Copiar"}</span>
            </Button>
          </>
        )}
      </ActionBar>
    </main>
  );
}
