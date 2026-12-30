import { randomUUID } from "node:crypto";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import type { MarkedMatch } from "../src/domain/marking.js";
import type { Match } from "../src/domain/matches.js";
import { shownName } from "../src/domain/playerNames.js";
import type { Db } from "./db/client.js";
import { gameEvents, gameMatches, gamePlayers, goals, players } from "./db/schema.js";

export type StoredMatch = MarkedMatch & { version: number };

/** Os jogos da pelada, na ordem em que foram criados. */
export async function loadMarked(db: Db, gameId: string): Promise<StoredMatch[]> {
  const [matches, scored] = await Promise.all([
    db.select().from(gameMatches).where(eq(gameMatches.gameId, gameId)).orderBy(asc(gameMatches.createdAt), asc(gameMatches.id)),
    db
      .select({ id: goals.id, matchId: goals.matchId, team: goals.team, playerId: goals.playerId, ownGoal: goals.ownGoal })
      .from(goals)
      .innerJoin(gameMatches, eq(gameMatches.id, goals.matchId))
      .where(eq(gameMatches.gameId, gameId))
      .orderBy(asc(goals.createdAt), asc(goals.id)),
  ]);
  return matches.map(({ id, teamA, teamB, scoreA, scoreB, startedAt, finishedAt, version }) => ({
    id, teamA, teamB, scoreA, scoreB,
    startedAt: startedAt?.toISOString() ?? null,
    finished: finishedAt !== null,
    goals: scored.filter((g) => g.matchId === id).map(({ matchId: _, ...goal }) => goal),
    version,
  }));
}

export const loadMatches = async (db: Db, gameId: string): Promise<Match[]> =>
  (await loadMarked(db, gameId)).map((m) => ({ ...m, goals: m.goals.map(({ id: _, ...goal }) => goal) }));

/** Como cada presente aparece nos times. */
export async function loadNames(db: Db, gameId: string): Promise<Map<string, string>> {
  const rows = await db
    .select({ id: players.id, name: players.name, nickname: players.nickname })
    .from(gamePlayers)
    .innerJoin(players, eq(players.id, gamePlayers.playerId))
    .where(eq(gamePlayers.gameId, gameId));
  return new Map(rows.map((r) => [r.id, shownName(r)]));
}

/** O mais recente primeiro. */
export const loadEvents = (db: Db, gameId: string, onlyPublic: boolean) =>
  db
    .select({ at: gameEvents.createdAt, by: gameEvents.actor, what: gameEvents.what })
    .from(gameEvents)
    .where(and(eq(gameEvents.gameId, gameId), onlyPublic ? eq(gameEvents.isPublic, true) : undefined))
    .orderBy(desc(gameEvents.createdAt), desc(gameEvents.id))
    .limit(300);

/** Para o que não é placar. `isPublic`: também aparece no link público. */
export const logEvent = (db: Db, gameId: string, actor: string, what: string, isPublic = false) =>
  db.insert(gameEvents).values({ gameId, actor, what, isPublic });

type Author = { name: string; markerId?: string; /** Id do primeiro registro. */ eventId?: string };

/**
 * Grava o jogo, os gols e o histórico num comando só: ou entra tudo, ou nada.
 * Devolve falso se alguém mudou o jogo depois de `before`: quem chama lê de novo e decide.
 */
export async function writeMatch(db: Db, gameId: string, before: StoredMatch | null, after: MarkedMatch, by: Author, lines: string[]): Promise<boolean> {
  const now = Date.now();
  // Um milissegundo entre eles guarda a ordem.
  const at = (i: number) => new Date(now + i).toISOString();
  const removed = (before?.goals ?? []).filter((g) => !after.goals.some((x) => x.id === g.id)).map((g) => g.id);
  const added = after.goals
    .filter((g) => !before?.goals.some((x) => x.id === g.id))
    .map((g, i) => ({ id: g.id, player_id: g.playerId, team: g.team, own_goal: g.ownGoal, at: at(i) }));
  const events = lines.map((what, i) => ({ id: (i === 0 && by.eventId) || randomUUID(), what, at: at(i) }));
  const nowText = at(0);

  const saved = before
    ? sql`update game_matches set
        team_a = ${after.teamA}, team_b = ${after.teamB}, score_a = ${after.scoreA}, score_b = ${after.scoreB},
        started_at = ${after.startedAt}::timestamptz,
        finished_at = case when ${after.finished}::boolean then coalesce(finished_at, ${nowText}::timestamptz) end,
        version = version + 1
      where id = ${after.id}::uuid and game_id = ${gameId}::uuid and version = ${before.version}
      returning id`
    : sql`insert into game_matches (id, game_id, team_a, team_b, score_a, score_b, started_at, finished_at)
      values (${after.id}::uuid, ${gameId}::uuid, ${after.teamA}, ${after.teamB}, ${after.scoreA}, ${after.scoreB},
        ${after.startedAt}::timestamptz, case when ${after.finished}::boolean then ${nowText}::timestamptz end)
      on conflict (id) do nothing
      returning id`;

  const result = (await db.execute(sql`
    with saved as (${saved}),
    removed as (
      delete from goals where match_id in (select id from saved)
        and id in (select value::uuid from jsonb_array_elements_text(${JSON.stringify(removed)}::jsonb))
    ),
    added as (
      insert into goals (id, match_id, player_id, team, own_goal, created_at)
      select g.id, saved.id, g.player_id, g.team, g.own_goal, g.at from saved,
        jsonb_to_recordset(${JSON.stringify(added)}::jsonb) as g(id uuid, player_id uuid, team int, own_goal boolean, at timestamptz)
    ),
    logged as (
      insert into game_events (id, game_id, marker_id, actor, what, is_public, created_at)
      select e.id, ${gameId}::uuid, ${by.markerId ?? null}::uuid, ${by.name}::text, e.what, true, e.at from saved,
        jsonb_to_recordset(${JSON.stringify(events)}::jsonb) as e(id uuid, what text, at timestamptz)
    )
    select id from saved`)) as unknown as { rows: unknown[] };
  return result.rows.length > 0;
}

/** Já não existir também serve: é o que quem apagou queria. */
export const removeMatch = (db: Db, gameId: string, matchId: string, actor: string, what: string) =>
  db.execute(sql`
    with gone as (delete from game_matches where id = ${matchId}::uuid and game_id = ${gameId}::uuid returning id)
    insert into game_events (id, game_id, actor, what, is_public)
    select ${randomUUID()}::uuid, ${gameId}::uuid, ${actor}::text, ${what}::text, true from gone`);

/** Quantas vezes tentar de novo quando duas pessoas gravam no mesmo instante. */
export const ATTEMPTS = 6;
