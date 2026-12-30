import { eq } from "drizzle-orm";
import { Hono } from "hono";
import { fixedTurns } from "../../src/domain/fixedTurns.js";
import { inOrder, summarize } from "../../src/domain/matches.js";
import { groupTitle, rotatingSlot, slotLabel } from "../../src/domain/overall.js";
import { shownName } from "../../src/domain/playerNames.js";
import { reserveTeam } from "../../src/domain/swap.js";
import type { Deps } from "../context.js";
import { gamePlayers, games, groups, players, sports } from "../db/schema.js";
import { fail } from "../http.js";
import { loadEvents, loadMatches } from "../matchStore.js";

/** Sem login. A resposta é montada campo a campo: notas, overalls e pesos nunca saem daqui. */
export function publicRoutes({ db }: Deps) {
  return new Hono().get("/games/:slug", async (c) => {
    const [game] = await db
      .select({
        id: games.id,
        startsAt: games.startsAt,
        location: games.location,
        fieldTypeId: games.fieldTypeId,
        formation: games.formation,
        matchMinutes: games.matchMinutes,
        result: games.drawResult,
        groupName: groups.name,
        config: sports.config,
      })
      .from(games)
      .innerJoin(groups, eq(groups.id, games.groupId))
      .innerJoin(sports, eq(sports.id, groups.sportId))
      .where(eq(games.publicSlug, c.req.param("slug")));
    const field = game?.config.fieldTypes.find((f) => f.id === game.fieldTypeId);
    if (!game?.result || !field) throw fail(404, "Pelada não encontrada");

    const [rows, stored, events] = await Promise.all([
      db
        .select({ id: players.id, name: players.name, nickname: players.nickname })
        .from(gamePlayers)
        .innerJoin(players, eq(players.id, gamePlayers.playerId))
        .where(eq(gamePlayers.gameId, game.id)),
      loadMatches(db, game.id),
      loadEvents(db, game.id, true),
    ]);
    const { formation, result } = game;
    const matches = inOrder(stored);
    const turns = fixedTurns(result.fixed ?? [], matches);
    const names = new Map(rows.map((r) => [r.id, shownName(r)]));
    const shown = (id: string) => names.get(id) ?? "";
    const rotatingId = rotatingSlot(game.config, formation)?.id;

    // Quem acompanha pede de novo a cada poucos segundos: a cópia na borda poupa o banco.
    c.header("cache-control", "public, max-age=0, s-maxage=4");
    return c.json({
      groupName: game.groupName,
      startsAt: game.startsAt,
      location: game.location,
      field: { width: field.width, height: field.height, shapes: field.shapes },
      teams: game.result.teams.map((team) => ({
        name: team.name,
        shirt: team.shirt ?? null,
        slots: formation.slots.map((slot) => ({
          label: slotLabel(game.config, slot),
          x: slot.x,
          y: slot.y,
          player: names.get(team.lineup[slot.id] ?? "") ?? null,
          rotating: team.rotating && slot.id === rotatingId,
        })),
      })),
      fixed: game.result.fixed?.length
        ? { title: groupTitle(game.config), players: game.result.fixed.map(shown) }
        : null,
      reserves: game.result.reserves.map(shown),
      reserveTeams: game.result.reserves.map((id) => reserveTeam(result, id)),
      matchMinutes: game.matchMinutes,
      matches: matches.map(({ teamA, teamB, scoreA, scoreB, startedAt, finished, goals }, i) => ({
        teamA, teamB, scoreA, scoreB, startedAt, finished,
        // Só do que ainda vale: trocar um fixo no meio do dia não reescreve o que já foi jogado.
        fixed: (!finished && turns[i]?.map((id) => id && shown(id))) || null,
        goals: goals.map(({ team, playerId, ownGoal }) => ({ team, player: playerId && shown(playerId), ownGoal })),
      })),
      scorers: summarize(result.teams.length, matches).scorers.map(({ playerId, goals }) => ({ name: shown(playerId), goals })),
      events,
    });
  });
}
