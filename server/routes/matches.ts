import { and, asc, eq } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { MAX_SCORE, type Match } from "../../src/domain/matches.js";
import type { Deps, GroupEnv } from "../context.js";
import type { Db } from "../db/client.js";
import { gameMatches, gamePlayers, games, goals } from "../db/schema.js";
import { fail, readBody, uuidParam } from "../http.js";

/** As partidas do jogo, na ordem em que foram criadas. */
export async function loadMatches(db: Db, gameId: string): Promise<Match[]> {
  const [matches, scored] = await Promise.all([
    db.select().from(gameMatches).where(eq(gameMatches.gameId, gameId)).orderBy(asc(gameMatches.createdAt), asc(gameMatches.id)),
    db
      .select({ matchId: goals.matchId, team: goals.team, playerId: goals.playerId, ownGoal: goals.ownGoal })
      .from(goals)
      .innerJoin(gameMatches, eq(gameMatches.id, goals.matchId))
      .where(eq(gameMatches.gameId, gameId))
      .orderBy(asc(goals.createdAt), asc(goals.id)),
  ]);
  return matches.map(({ id, teamA, teamB, scoreA, scoreB, startedAt, finishedAt }) => ({
    id, teamA, teamB, scoreA, scoreB,
    startedAt: startedAt?.toISOString() ?? null,
    finished: finishedAt !== null,
    goals: scored.filter((g) => g.matchId === id).map(({ team, playerId, ownGoal }) => ({ team, playerId, ownGoal })),
  }));
}

const score = z.int().min(0).max(MAX_SCORE);
const team = z.int().min(0);
const matchBody = z
  .strictObject({
    teamA: team,
    teamB: team,
    scoreA: score,
    scoreB: score,
    /** Nulo: fica na fila. */
    startedAt: z.iso.datetime({ offset: true }).transform((v) => new Date(v)).nullable().optional(),
    finished: z.boolean(),
    goals: z.array(z.strictObject({ team, playerId: z.guid().nullable(), ownGoal: z.boolean() })).max(2 * MAX_SCORE),
  })
  .refine((m) => m.teamA !== m.teamB)
  .refine((m) => m.goals.every((g) => g.team === m.teamA || g.team === m.teamB))
  .refine((m) => m.goals.filter((g) => g.team === m.teamA).length <= m.scoreA && m.goals.filter((g) => g.team === m.teamB).length <= m.scoreB);

export function matchRoutes({ db, atomic }: Deps) {
  return new Hono<GroupEnv>()
    // Cria ou substitui. O id vem do app: repetir um envio que falhou no meio não duplica a partida.
    .put("/:matchId", async (c) => {
      const id = uuidParam(c, "matchId");
      const gameId = uuidParam(c, "gameId");
      const { goals: scored, finished, startedAt, ...values } = await readBody(c, matchBody);
      const [[game], [current], present] = await Promise.all([
        db.select({ result: games.drawResult }).from(games).where(and(eq(games.id, gameId), eq(games.groupId, c.var.group.id))),
        db.select({ gameId: gameMatches.gameId, startedAt: gameMatches.startedAt, finishedAt: gameMatches.finishedAt }).from(gameMatches).where(eq(gameMatches.id, id)),
        db.select({ id: gamePlayers.playerId }).from(gamePlayers).where(eq(gamePlayers.gameId, gameId)),
      ]);
      if (!game || (current && current.gameId !== gameId)) throw fail(404, "Partida não encontrada");
      if (!game.result) throw fail(409, "Este jogo precisa ser sorteado de novo");
      const { teams } = game.result;
      if (!teams[values.teamA] || !teams[values.teamB]) throw fail(400, "Time inexistente neste jogo");
      const known = new Set(present.map((p) => p.id));
      if (scored.some((g) => g.playerId && !known.has(g.playerId))) throw fail(400, "Jogador inexistente neste jogo");

      const now = Date.now();
      const row = {
        ...values,
        // Um app aberto antes da atualização não conhece a fila: para ele, partida criada é partida começada.
        startedAt: startedAt ?? (startedAt === null && !finished ? null : (current?.startedAt ?? new Date(now))),
        finishedAt: finished ? (current?.finishedAt ?? new Date(now)) : null,
      };
      await atomic([
        db
          .insert(gameMatches)
          .values({ id, gameId, ...row })
          .onConflictDoUpdate({ target: gameMatches.id, set: row, setWhere: eq(gameMatches.gameId, gameId) }),
        db.delete(goals).where(eq(goals.matchId, id)),
        // Um milissegundo entre eles guarda a ordem dos gols.
        ...(scored.length ? [db.insert(goals).values(scored.map((g, i) => ({ ...g, matchId: id, createdAt: new Date(now + i) })))] : []),
      ]);
      return c.body(null, 204);
    })
    .delete("/:matchId", async (c) => {
      const gameId = uuidParam(c, "gameId");
      const [game] = await db.select({ id: games.id }).from(games).where(and(eq(games.id, gameId), eq(games.groupId, c.var.group.id)));
      if (!game) throw fail(404, "Partida não encontrada");
      // Já não existir também serve: é o que quem apagou queria.
      await db.delete(gameMatches).where(and(eq(gameMatches.id, uuidParam(c, "matchId")), eq(gameMatches.gameId, gameId)));
      return c.body(null, 204);
    });
}
