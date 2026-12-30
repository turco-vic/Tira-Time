import { and, asc, eq, isNull } from "drizzle-orm";
import { Hono } from "hono";
import { createMiddleware } from "hono/factory";
import { nanoid } from "nanoid";
import { z } from "zod";
import { applyAction, describeChange, markerExpiry, type MarkAction } from "../../src/domain/marking.js";
import { groupTitle } from "../../src/domain/overall.js";
import type { DrawResult, SportConfig } from "../../src/domain/types.js";
import type { Deps, GroupEnv } from "../context.js";
import { gameEvents, gameMarkers, games, groups, sports } from "../db/schema.js";
import { fail, nameField, readBody, uuidParam } from "../http.js";
import { ATTEMPTS, loadMarked, loadNames, logEvent, writeMatch } from "../matchStore.js";

const TOKEN_SIZE = 32;
const MAX_LINKS = 50;

/** Para o admin: criar, ver e desativar os links de uma pelada. */
export function markerAdminRoutes({ db, atomic }: Deps) {
  async function findGame(groupId: string, gameId: string) {
    const [game] = await db.select({ startsAt: games.startsAt }).from(games).where(and(eq(games.id, gameId), eq(games.groupId, groupId)));
    if (!game) throw fail(404, "Pelada não encontrada");
    return game;
  }
  const active = (gameId: string) =>
    db
      .select({ id: gameMarkers.id, token: gameMarkers.token, name: gameMarkers.name })
      .from(gameMarkers)
      .where(and(eq(gameMarkers.gameId, gameId), isNull(gameMarkers.revokedAt)))
      .orderBy(asc(gameMarkers.createdAt), asc(gameMarkers.id));

  return new Hono<GroupEnv>()
    .get("/", async (c) => {
      const gameId = uuidParam(c, "gameId");
      const { startsAt } = await findGame(c.var.group.id, gameId);
      return c.json({ expiresAt: markerExpiry(startsAt), links: await active(gameId) });
    })
    .post("/", async (c) => {
      const gameId = uuidParam(c, "gameId");
      const { startsAt } = await findGame(c.var.group.id, gameId);
      if (markerExpiry(startsAt).getTime() <= Date.now()) throw fail(409, "Esta pelada já passou.");
      if ((await active(gameId)).length >= MAX_LINKS) throw fail(409, "Desative algum link antes de criar outro.");
      await atomic([
        db.insert(gameMarkers).values({ gameId, token: nanoid(TOKEN_SIZE) }),
        logEvent(db, gameId, c.var.user.name, "criou um link de marcador"),
      ]);
      return c.json({ expiresAt: markerExpiry(startsAt), links: await active(gameId) }, 201);
    })
    .delete("/:markerId", async (c) => {
      const gameId = uuidParam(c, "gameId");
      await findGame(c.var.group.id, gameId);
      const [gone] = await db
        .update(gameMarkers)
        .set({ revokedAt: new Date() })
        .where(and(eq(gameMarkers.id, uuidParam(c, "markerId")), eq(gameMarkers.gameId, gameId), isNull(gameMarkers.revokedAt)))
        .returning({ name: gameMarkers.name });
      if (gone) await logEvent(db, gameId, c.var.user.name, `desativou o link de marcador${gone.name ? ` de ${gone.name}` : ""}`);
      return c.body(null, 204);
    });
}

type MarkedGame = {
  markerId: string;
  id: string;
  startsAt: Date;
  location: string | null;
  matchMinutes: number;
  result: DrawResult;
  groupName: string;
  config: SportConfig;
};
type MarkerEnv = { Variables: { game: MarkedGame } };

const target = { id: z.guid(), matchId: z.guid() };
const actionBody = z.strictObject({
  by: nameField,
  action: z.discriminatedUnion("type", [
    z.strictObject({ ...target, type: z.literal("start") }),
    z.strictObject({ ...target, type: z.literal("finish") }),
    // Todo gol de marcador tem autor, ou é contra.
    z
      .strictObject({ ...target, type: z.literal("goal"), team: z.int().min(0), playerId: z.guid().nullable(), ownGoal: z.boolean() })
      .refine((g) => (g.playerId === null) === g.ownGoal),
    z.strictObject({ ...target, type: z.literal("undo"), goalId: z.guid() }),
  ]),
});

const REFUSED: Record<MarkAction["type"], string> = {
  start: "Este jogo já começou ou saiu da fila.",
  finish: "Este jogo já foi encerrado.",
  goal: "Este jogo não está em andamento.",
  undo: "Este gol já foi desfeito, ou o jogo acabou.",
};

/** Sem conta. A pelada vem sempre do token, nunca do pedido. Notas e overalls nunca saem daqui. */
export function markerRoutes({ db }: Deps) {
  const requireMarker = createMiddleware<MarkerEnv>(async (c, next) => {
    c.header("cache-control", "no-store");
    // No cabeçalho, e não no endereço, para o token não ficar nos registros de acesso da API.
    const token = /^Bearer ([\w-]+)$/.exec(c.req.header("authorization") ?? "")?.[1];
    const [found] = token?.length === TOKEN_SIZE
      ? await db
          .select({
            markerId: gameMarkers.id,
            revokedAt: gameMarkers.revokedAt,
            id: games.id,
            startsAt: games.startsAt,
            location: games.location,
            matchMinutes: games.matchMinutes,
            result: games.drawResult,
            groupName: groups.name,
            config: sports.config,
          })
          .from(gameMarkers)
          .innerJoin(games, eq(games.id, gameMarkers.gameId))
          .innerJoin(groups, eq(groups.id, games.groupId))
          .innerJoin(sports, eq(sports.id, groups.sportId))
          .where(eq(gameMarkers.token, token))
      : [];
    if (!found || found.revokedAt) throw fail(403, "Este link não vale mais. Peça outro a quem organiza a pelada.");
    if (markerExpiry(found.startsAt).getTime() <= Date.now()) throw fail(403, "Este link venceu: a pelada já passou.");
    const { result, revokedAt: _, ...game } = found;
    if (!result) throw fail(409, "Os times ainda não foram sorteados.");
    c.set("game", { ...game, result });
    await next();
  });

  return new Hono<MarkerEnv>()
    .use("*", requireMarker)
    .get("/game", async (c) => {
      const { id, startsAt, location, matchMinutes, groupName, result, config } = c.var.game;
      const [matches, names] = await Promise.all([loadMarked(db, id), loadNames(db, id)]);
      const people = (ids: (string | null | undefined)[]) => ids.flatMap((p) => (p && names.has(p) ? [{ id: p, name: names.get(p)! }] : []));
      return c.json({
        groupName, startsAt, location, matchMinutes, matches,
        teams: result.teams.map((t) => ({ name: t.name, players: people(Object.values(t.lineup)) })),
        fixed: { title: groupTitle(config), players: people(result.fixed ?? []) },
        reserves: people(result.reserves),
      });
    })
    .put("/name", async (c) => {
      const { name } = await readBody(c, z.strictObject({ name: nameField }));
      await db.update(gameMarkers).set({ name }).where(eq(gameMarkers.id, c.var.game.markerId));
      return c.body(null, 204);
    })
    .post("/actions", async (c) => {
      const { by, action } = await readBody(c, actionBody);
      const { id: gameId, markerId, result } = c.var.game;
      const names = await loadNames(db, gameId);
      if (action.type === "goal" && action.playerId && !names.has(action.playerId)) throw fail(400, "Jogador inexistente nesta pelada");
      const done = async () =>
        (await db.select({ id: gameEvents.id }).from(gameEvents).where(and(eq(gameEvents.id, action.id), eq(gameEvents.gameId, gameId)))).length > 0;

      for (let i = 0; i < ATTEMPTS; i++) {
        const [matches, repeated] = await Promise.all([loadMarked(db, gameId), done()]);
        if (repeated) return c.json({ matches });
        const match = matches.find((m) => m.id === action.matchId);
        if (!match) throw fail(409, "Este jogo não está mais na lista.");
        if (action.type === "start" && matches.some((m) => m.startedAt && !m.finished)) throw fail(409, "Já tem um jogo em andamento.");
        const after = applyAction(match, action, new Date().toISOString());
        if (!after) throw fail(409, REFUSED[action.type]);
        const lines = describeChange(match, after, (t) => result.teams[t]?.name ?? "", (p) => names.get(p) ?? "");
        const saved = await writeMatch(db, gameId, match, after, { name: by, markerId, eventId: action.id }, lines).catch(async (error) => {
          // O mesmo envio chegou duas vezes ao mesmo tempo: o outro já gravou.
          if (await done()) return false;
          throw error;
        });
        if (saved) return c.json({ matches: await loadMarked(db, gameId) });
      }
      throw fail(409, "Muita gente marcando ao mesmo tempo. Tente de novo.");
    });
}
