import { eq } from "drizzle-orm";
import { Hono } from "hono";
import { groupTitle, rotatingSlot, slotLabel } from "../../src/domain/overall.js";
import type { Deps } from "../context.js";
import { gamePlayers, games, groups, players, sports } from "../db/schema.js";
import { fail } from "../http.js";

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
        result: games.drawResult,
        groupName: groups.name,
        config: sports.config,
      })
      .from(games)
      .innerJoin(groups, eq(groups.id, games.groupId))
      .innerJoin(sports, eq(sports.id, groups.sportId))
      .where(eq(games.publicSlug, c.req.param("slug")));
    const field = game?.config.fieldTypes.find((f) => f.id === game.fieldTypeId);
    if (!game?.result || !field) throw fail(404, "Jogo não encontrado");

    const rows = await db
      .select({ id: players.id, name: players.name })
      .from(gamePlayers)
      .innerJoin(players, eq(players.id, gamePlayers.playerId))
      .where(eq(gamePlayers.gameId, game.id));
    const { formation } = game;
    const names = new Map(rows.map((r) => [r.id, r.name]));
    const rotatingId = rotatingSlot(game.config, formation)?.id;

    return c.json({
      groupName: game.groupName,
      startsAt: game.startsAt,
      location: game.location,
      field: { width: field.width, height: field.height, shapes: field.shapes },
      teams: game.result.teams.map((team) => ({
        name: team.name,
        slots: formation.slots.map((slot) => ({
          label: slotLabel(game.config, slot),
          x: slot.x,
          y: slot.y,
          player: names.get(team.lineup[slot.id] ?? "") ?? null,
          rotating: team.rotating && slot.id === rotatingId,
        })),
      })),
      fixed: game.result.fixed?.length
        ? { title: groupTitle(game.config), players: game.result.fixed.map((id) => names.get(id) ?? "") }
        : null,
      reserves: game.result.reserves.map((id) => names.get(id) ?? ""),
    });
  });
}
