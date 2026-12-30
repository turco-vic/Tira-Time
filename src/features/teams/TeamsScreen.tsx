import { useState } from "react";
import { Navigate, useNavigate } from "react-router";
import { useGroup } from "../../app/GroupLayout";
import { formatGameDate } from "../../domain/formatDate";
import { isRunning } from "../../domain/matches";
import { groupTitle } from "../../domain/overall";
import { reserveTeam } from "../../domain/swap";
import type { DrawResult } from "../../domain/types";
import { ActionBar, Button, Confirm } from "../../ui/controls";
import { ChevronDownIcon } from "../../ui/icons";
import { BackLink } from "../../ui/Screen";
import { useGame } from "../games/GameLayout";
import { History } from "../history/History";
import { MarkerLinks } from "../marker/MarkerLinks";
import { Matches } from "../matches/Matches";
import { useMatches } from "../matches/useMatches";
import { Shirts } from "./Shirts";
import styles from "./TeamsScreen.module.css";
import { outsideTeams, useTeams } from "./useTeams";
import { FieldView, FixedRow, ListView, StackedView } from "./views";
import { saveView, savedView, ViewSwitch, type View } from "./ViewSwitch";

export function TeamsScreen() {
  const { game } = useGame();
  return game.drawResult ? <Teams result={game.drawResult} /> : <Navigate to="../presenca" replace />;
}

function Teams({ result }: { result: DrawResult }) {
  const { group, sport } = useGroup();
  const { game, setGame } = useGame();
  const navigate = useNavigate();
  const { formation } = game;
  const field = sport.config.fieldTypes.find((f) => f.id === game.fieldTypeId)!;
  const state = useTeams({ groupId: group.id, config: sport.config, game, result, setGame });
  const { players, teams, selected } = state;
  const matches = useMatches(group.id, game, setGame);
  const [redrawing, setRedrawing] = useState(false);
  const [view, setView] = useState<View>(savedView);
  const [pair, setPair] = useState<[number, number]>([0, 1]);

  const reserves = outsideTeams(sport.config, players, result.reserves).map((r) => ({ ...r, team: reserveTeam(result, r.id) }));
  const fixed = outsideTeams(sport.config, players, result.fixed ?? [], sport.config.rotatingPositionId);
  const improvised = teams.flatMap((t) => t.slots).filter((s) => s.outOfPosition && s.player);
  const crowded = teams
    .map((t) => ({ name: t.name, unknown: t.slots.flatMap((s) => (s.player?.unknown ? [s.player.name] : [])) }))
    .filter((t) => t.unknown.length > 1);
  const notes = [
    ...(improvised.length ? [`Fora de posição: ${improvised.map((s) => `${s.player!.name} (${s.label})`).join(", ")}`] : []),
    ...crowded.map((t) => `${t.name} tem mais de um sem notas: ${t.unknown.join(", ")}`),
  ];
  const live = game.matches.find(isRunning);
  const choosesPair = view === "field" && teams.length > 2;

  const shared = {
    teams,
    reserves,
    field,
    note: notes.join(". ") || null,
    selectedId: selected?.id ?? null,
    onSelect: state.select,
    onReserveTeam: state.setReserveTeam,
  };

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
        <div className={styles.detailsRow}>
          <p className={styles.details}>
            {field.name} {game.playersPerTeam} · {formation.name}
            {game.location && ` · ${game.location}`}
          </p>
          <button type="button" onClick={() => document.getElementById("jogos")?.scrollIntoView({ behavior: "smooth" })}>
            {live ? `Ao vivo: ${live.scoreA} x ${live.scoreB}` : "Ver jogos"}
            <ChevronDownIcon />
          </button>
        </div>
      </header>

      {fixed.length > 0 && <FixedRow {...shared} title={groupTitle(sport.config)} fixed={fixed} />}
      {view === "field" && <FieldView {...shared} pair={pair} />}
      {view === "list" && <ListView {...shared} />}
      {view === "stacked" && <StackedView {...shared} />}

      <Matches
        teams={teams}
        others={[
          { title: groupTitle(sport.config), people: fixed },
          { title: "Reservas", people: reserves },
        ]}
        names={new Map([...players.values()].map((p) => [p.id, p.name]))}
        fixed={{ title: groupTitle(sport.config), ids: result.fixed ?? [] }}
        game={game}
        actions={matches}
      />

      <MarkerLinks onChange={matches.refresh} />
      {matches.events.length > 0 && <History events={matches.events} />}

      <Shirts teams={teams} onChange={state.setShirts} />

      {redrawing && (
        <Confirm
          title="Sortear de novo?"
          detail="Os jogos e os gols desta pelada são apagados."
          action="Sortear"
          onCancel={() => setRedrawing(false)}
          onConfirm={() => {
            setRedrawing(false);
            void state.redraw(true);
          }}
        />
      )}

      <ActionBar error={state.error ?? matches.error}>
        {selected ? (
          <>
            <p className={styles.hint} role="status">
              Trocar {selected.name} com quem?
            </p>
            <Button onClick={state.cancel}>Cancelar</Button>
          </>
        ) : (
          <>
            <Button disabled={state.drawing} onClick={state.undo ?? (() => (game.matches.length ? setRedrawing(true) : void state.redraw()))}>
              {state.undo ? "Desfazer sorteio" : "Sortear de novo"}
            </Button>
            <Button variant="primary" onClick={() => navigate("../imagem", { replace: true })}>
              Compartilhar imagem
            </Button>
          </>
        )}
      </ActionBar>
    </main>
  );
}
