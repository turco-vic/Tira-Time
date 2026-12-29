import { useState } from "react";
import { games } from "../../data";
import type { GameDetails } from "../../data/repositories";
import { overall, shownOverall, viewTeam } from "../../domain/overall";
import { shownPlayers } from "../../domain/playerNames";
import { reserveTeam, swapLimit, swapPlayers } from "../../domain/swap";
import type { DrawResult, RatedPlayer, SportConfig } from "../../domain/types";
import type { Reserve } from "./views";

/** Quem não está em nenhum time. Sem `positionId`, vale a posição principal. */
export const outsideTeams = (config: SportConfig, players: ReadonlyMap<string, RatedPlayer>, ids: string[], positionId?: string) =>
  ids.flatMap((id): Reserve[] => {
    const player = players.get(id);
    if (!player) return [];
    const at = positionId ?? player.primaryPositionId;
    const position = config.positions.find((p) => p.id === at)?.abbr ?? "";
    return [{ id, name: player.name, position, overall: shownOverall(player, overall(config, at, player.ratings))! }];
  });

type Input = { groupId: string; config: SportConfig; game: GameDetails; result: DrawResult; setGame: (game: GameDetails) => void };

export function useTeams({ groupId, config, game, result, setGame }: Input) {
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [previous, setPrevious] = useState<DrawResult | null>(null);
  const [drawing, setDrawing] = useState(false);
  const { formation, rotatingMode } = game;
  const players = shownPlayers(game.players);

  /** Mostra na hora e salva em seguida. Se falhar, volta ao que era. */
  function apply(next: DrawResult) {
    setError(null);
    setGame({ ...game, drawResult: next });
    games.saveResult(groupId, game.id, next).catch((e: Error) => {
      setGame(game);
      setError(e.message);
    });
  }

  return {
    error,
    players,
    drawing,
    teams: result.teams.map((team) => viewTeam(config, formation, team, players)),
    selected: selectedId ? (players.get(selectedId) ?? null) : null,
    cancel: () => setSelectedId(null),
    select(id: string) {
      setPrevious(null);
      setError(null);
      const limit = selectedId && swapLimit(result, selectedId, id);
      if (limit) {
        const team = result.teams[limit.team]!.name;
        setError(`${players.get(limit.reserve)?.name} é reserva só do ${team}: troque com alguém do ${team}.`);
      } else if (selectedId && selectedId !== id) {
        const next = swapPlayers(result, selectedId, id, { config, formation, rotatingMode, players });
        if (next !== result) apply(next);
      }
      setSelectedId(selectedId ? null : id);
    },
    setShirt(index: number, shirt: string | null) {
      setPrevious(null);
      apply({ ...result, teams: result.teams.map((t, i) => (i === index ? { ...t, shirt } : t)) });
    },
    setReserveTeam(id: string, team: number | null) {
      setPrevious(null);
      apply({ ...result, reserveTeams: result.reserves.map((r) => (r === id ? team : reserveTeam(result, r))) });
    },
    async redraw(discardMatches = false) {
      setDrawing(true);
      setError(null);
      try {
        const next = await games.draw(groupId, game.id, discardMatches);
        // As partidas apagadas não voltam: desfazer deixaria os times antigos sem elas.
        setPrevious(discardMatches ? null : result);
        setGame(next);
      } catch (e) {
        setError((e as Error).message);
      } finally {
        setDrawing(false);
      }
    },
    // Com partida criada, os times já valem.
    undo: previous && !game.matches.length
      ? () => {
          apply(previous);
          setPrevious(null);
        }
      : null,
  };
}
