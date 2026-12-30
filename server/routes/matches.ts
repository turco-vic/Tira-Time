import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { describeChange, type MarkedGoal, type MarkedMatch } from "../../src/domain/marking.js";
import { MAX_SCORE, type Goal } from "../../src/domain/matches.js";
import type { Deps, GroupEnv } from "../context.js";
import { gameMatches, games } from "../db/schema.js";
import { fail, readBody, uuidParam } from "../http.js";
import { ATTEMPTS, loadEvents, loadMarked, loadMatches, loadNames, removeMatch, writeMatch } from "../matchStore.js";

const score = z.int().min(0).max(MAX_SCORE);
const team = z.int().min(0);
const matchBody = z
  .strictObject({
    teamA: team,
    teamB: team,
    scoreA: score,
    scoreB: score,
    /** Nulo: fica na fila. */
    startedAt: z.iso.datetime({ offset: true }).transform((v) => new Date(v).toISOString()).nullable().optional(),
    finished: z.boolean(),
    goals: z.array(z.strictObject({ team, playerId: z.guid().nullable(), ownGoal: z.boolean() })).max(2 * MAX_SCORE),
    /** A versão em que a mudança se baseou. Ausente: jogo novo, ou app aberto antes da atualização. */
    base: z.int().optional(),
    /** Um app antigo devolve o que leu, sem atualizar depois: não serve para comparar. */
    version: z.int().optional(),
  })
  .refine((m) => m.teamA !== m.teamB)
  .refine((m) => m.goals.every((g) => g.team === m.teamA || g.team === m.teamB))
  .refine((m) => m.goals.filter((g) => g.team === m.teamA).length <= m.scoreA && m.goals.filter((g) => g.team === m.teamB).length <= m.scoreB);

const sameGoal = (a: Goal, b: Goal) => a.team === b.team && a.playerId === b.playerId && a.ownGoal === b.ownGoal;

/** O app do admin não manda os ids dos gols: os que continuam ficam com o seu. */
function keepIds(before: MarkedGoal[], wanted: Goal[]): MarkedGoal[] {
  let next = 0;
  let lastKept = -1;
  const kept = wanted.map((goal, i): MarkedGoal => {
    const at = before.findIndex((g, k) => k >= next && sameGoal(g, goal));
    if (at < 0) return { ...goal, id: randomUUID() };
    next = at + 1;
    lastKept = i;
    return { ...goal, id: before[at]!.id };
  });
  // Um gol novo no meio dos antigos mudaria a ordem: aí todos são regravados.
  const inOrder = kept.slice(0, lastKept + 1).every((g) => before.some((b) => b.id === g.id));
  return inOrder ? kept : wanted.map((goal) => ({ ...goal, id: randomUUID() }));
}

const content = ({ teamA, teamB, scoreA, scoreB, startedAt, finished, goals }: MarkedMatch) =>
  JSON.stringify([teamA, teamB, scoreA, scoreB, startedAt, finished, goals.map((g) => [g.team, g.playerId, g.ownGoal])]);

export function matchRoutes({ db }: Deps) {
  async function findGame(groupId: string, gameId: string) {
    const [game] = await db.select({ result: games.drawResult }).from(games).where(and(eq(games.id, gameId), eq(games.groupId, groupId)));
    if (!game) throw fail(404, "Jogo não encontrado");
    return game;
  }

  return new Hono<GroupEnv>()
    // O que muda enquanto outras pessoas marcam.
    .get("/", async (c) => {
      const gameId = uuidParam(c, "gameId");
      await findGame(c.var.group.id, gameId);
      const [matches, events] = await Promise.all([loadMatches(db, gameId), loadEvents(db, gameId, false)]);
      return c.json({ matches, events });
    })
    // Cria ou substitui. O id vem do app: repetir um envio que falhou no meio não duplica a partida.
    .put("/:matchId", async (c) => {
      const id = uuidParam(c, "matchId");
      const gameId = uuidParam(c, "gameId");
      const { base, version: _, startedAt, goals, ...values } = await readBody(c, matchBody);
      const [game, [owner], names] = await Promise.all([
        findGame(c.var.group.id, gameId),
        db.select({ gameId: gameMatches.gameId }).from(gameMatches).where(eq(gameMatches.id, id)),
        loadNames(db, gameId),
      ]);
      if (owner && owner.gameId !== gameId) throw fail(404, "Jogo não encontrado");
      if (!game.result) throw fail(409, "Esta pelada precisa ser sorteada de novo");
      const { teams } = game.result;
      if (!teams[values.teamA] || !teams[values.teamB]) throw fail(400, "Time inexistente nesta pelada");
      if (goals.some((g) => g.playerId && !names.has(g.playerId))) throw fail(400, "Jogador inexistente nesta pelada");

      for (let i = 0; i < ATTEMPTS; i++) {
        const current = (await loadMarked(db, gameId)).find((m) => m.id === id) ?? null;
        const after: MarkedMatch = {
          id,
          ...values,
          // Um app aberto antes da atualização não conhece a fila: para ele, partida criada é partida começada.
          startedAt: startedAt ?? (startedAt === null && !values.finished ? null : (current?.startedAt ?? new Date().toISOString())),
          goals: keepIds(current?.goals ?? [], goals),
        };
        if (current && content(current) === content(after)) return c.json({ version: current.version });
        if (base !== undefined && !current) throw fail(409, "Este jogo foi excluído por outra pessoa.");
        if (base !== undefined && current?.version !== base) throw fail(409, "Outra pessoa mudou este jogo agora. Confira o placar.");
        const lines = describeChange(current, after, (t) => teams[t]?.name ?? "", (p) => names.get(p) ?? "");
        if (await writeMatch(db, gameId, current, after, { name: c.var.user.name }, lines)) return c.json({ version: current ? current.version + 1 : 0 });
      }
      throw fail(409, "Outra pessoa mudou este jogo agora. Confira o placar.");
    })
    .delete("/:matchId", async (c) => {
      const gameId = uuidParam(c, "gameId");
      const id = uuidParam(c, "matchId");
      const [game, matches] = await Promise.all([findGame(c.var.group.id, gameId), loadMarked(db, gameId)]);
      const match = matches.find((m) => m.id === id);
      if (match) {
        const pair = `${game.result?.teams[match.teamA]?.name} x ${game.result?.teams[match.teamB]?.name}`;
        await removeMatch(db, gameId, id, c.var.user.name, match.startedAt ? `excluiu ${pair}, que estava ${match.scoreA} x ${match.scoreB}` : `tirou da fila ${pair}`);
      }
      return c.body(null, 204);
    });
}
