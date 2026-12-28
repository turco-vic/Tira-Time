import { useState } from "react";
import { games } from "../../data";
import type { GameDetails } from "../../data/repositories";
import { viewTeam } from "../../domain/overall";
import { swapPlayers } from "../../domain/swap";
import type { DrawResult, SportConfig } from "../../domain/types";

type Input = { groupId: string; config: SportConfig; game: GameDetails; result: DrawResult; setGame: (game: GameDetails) => void };

export function useTeams({ groupId, config, game, result, setGame }: Input) {
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [previous, setPrevious] = useState<DrawResult | null>(null);
  const [drawing, setDrawing] = useState(false);
  const { formation, rotatingMode } = game;
  const players = new Map(game.players.map((p) => [p.id, p]));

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
      if (selectedId && selectedId !== id) {
        const next = swapPlayers(result, selectedId, id, { config, formation, rotatingMode, players });
        if (next !== result) apply(next);
      }
      setSelectedId(selectedId ? null : id);
    },
    async redraw() {
      setDrawing(true);
      setError(null);
      try {
        const next = await games.draw(groupId, game.id);
        setPrevious(result);
        setGame(next);
      } catch (e) {
        setError((e as Error).message);
      } finally {
        setDrawing(false);
      }
    },
    undo: previous
      ? () => {
          apply(previous);
          setPrevious(null);
        }
      : null,
  };
}
