import { randomUUID } from "node:crypto";
import { and, asc, count, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { Hono } from "hono";
import { nanoid } from "nanoid";
import { z } from "zod";
import { draw } from "../../src/domain/draw/draw.js";
import { chooseFormation, sizeLimits } from "../../src/domain/formations.js";
import { countFixed } from "../../src/domain/gameOptions.js";
import { findMapUrl } from "../../src/domain/maps.js";
import { MATCH_RULES } from "../../src/domain/matches.js";
import { averageRatings } from "../../src/domain/overall.js";
import { SHIRTS } from "../../src/domain/shirts.js";
import { isValidResult, refreshRotating, reserveTeam } from "../../src/domain/swap.js";
import { ROTATING_MODES, type DrawResult, type Formation, type RatedPlayer, type RotatingMode, type SportConfig } from "../../src/domain/types.js";
import type { CurrentGroup, Deps, GroupEnv } from "../context.js";
import { gameMatches, gamePlayers, games, players, playerSportProfiles } from "../db/schema.js";
import { fail, readBody, uuidParam } from "../http.js";
import { loadMatches, logEvent } from "../matchStore.js";
import { playerColumns, selectPlayers } from "./players.js";

const MIN_PER_TEAM = 2;

const gameBody = (config: SportConfig) =>
  z.strictObject({
    startsAt: z.iso.datetime({ offset: true }).transform((v) => new Date(v)),
    location: z.string().trim().max(120).nullable().transform((v) => v || null),
    mapUrl: z.string().max(2000).nullable().refine((v) => !v || findMapUrl(v)).transform((v) => (v ? findMapUrl(v) : null)).optional(),
    fieldTypeId: z.enum(config.fieldTypes.map((f) => f.id)),
    playersPerTeam: z.int().min(1).max(50),
    /** Sem ela, vale a primeira formação do número escolhido. */
    formationId: z.string().optional(),
    teamCount: z.int().min(2).max(8),
    drawMode: z.enum(["balanced", "random"]),
    rotatingMode: z.enum(ROTATING_MODES).optional(),
    matchMinutes: z.int().min(1).max(90).optional(),
    matchRule: z.enum(MATCH_RULES).optional(),
    playerIds: z.array(z.guid()).max(200).transform((ids) => [...new Set(ids)]),
  });

const resultBody = z.strictObject({
  teams: z.array(z.object({ lineup: z.record(z.string(), z.guid().nullable()), shirt: z.enum(SHIRTS.map((s) => s.id)).nullable().optional() })),
  reserves: z.array(z.guid()),
  reserveTeams: z.array(z.int().nullable()).optional(),
  fixed: z.array(z.guid()).optional(),
});

const summary = {
  id: games.id,
  startsAt: games.startsAt,
  location: games.location,
  mapUrl: games.mapUrl,
  fieldTypeId: games.fieldTypeId,
  playersPerTeam: games.playersPerTeam,
  formation: games.formation,
  teamCount: games.teamCount,
  drawMode: games.drawMode,
  rotatingMode: games.rotatingMode,
  matchMinutes: games.matchMinutes,
  matchRule: games.matchRule,
  publicSlug: games.publicSlug,
};

const shirtOf = (shirt: string | null | undefined) => (shirt ? { shirt } : {});

const sameIds = (a: string[], b: string[]) => a.length === b.length && [...a].sort().join() === [...b].sort().join();

export function gameRoutes({ db, atomic }: Deps) {
  const inGroup = (group: CurrentGroup, gameId: string) => and(eq(games.id, gameId), eq(games.groupId, group.id));

  async function loadGame(group: CurrentGroup, gameId: string) {
    const [[game], present, everyone, matches] = await Promise.all([
      db.select({ ...summary, drawResult: games.drawResult }).from(games).where(inGroup(group, gameId)),
      // Inclui arquivados: quem já estava no jogo continua nele.
      db
        .select(playerColumns)
        .from(gamePlayers)
        .innerJoin(players, eq(players.id, gamePlayers.playerId))
        .innerJoin(
          playerSportProfiles,
          and(eq(playerSportProfiles.playerId, players.id), eq(playerSportProfiles.sportId, group.sportId)),
        )
        .where(eq(gamePlayers.gameId, gameId))
        .orderBy(asc(players.name)) as Promise<RatedPlayer[]>,
      selectPlayers(db, group).where(and(eq(players.groupId, group.id), isNull(players.archivedAt))),
      loadMatches(db, gameId),
    ]);
    if (!game) throw fail(404, "Pelada não encontrada");
    // Quem não tem notas joga com a média do grupo.
    const average = averageRatings(group.sportConfig, everyone);
    return {
      ...game,
      players: present.map((p) => (p.unknown ? { ...p, ratings: average } : p)),
      matches,
    };
  }

  /** Impede marcar presença de jogador de outro grupo ou arquivado. */
  async function checkPlayers(group: CurrentGroup, ids: string[]) {
    if (!ids.length) return;
    const found = await db
      .select({ id: players.id })
      .from(players)
      .where(and(inArray(players.id, ids), eq(players.groupId, group.id), isNull(players.archivedAt)));
    if (found.length !== ids.length) throw fail(400, "Jogador inexistente neste grupo");
  }

  /** O placar é dos times sorteados: sem eles, não quer dizer nada. */
  const clearMatches = (gameId: string) => db.delete(gameMatches).where(eq(gameMatches.gameId, gameId));

  const attendance = (gameId: string, ids: string[]) =>
    ids.length ? [db.insert(gamePlayers).values(ids.map((playerId) => ({ gameId, playerId })))] : [];

  function formationFor(
    config: SportConfig,
    fieldTypeId: string,
    playersPerTeam: number,
    formationId?: string,
    mode: RotatingMode = "team",
  ): Formation {
    const field = config.fieldTypes.find((f) => f.id === fieldTypeId);
    const limits = field && sizeLimits(config, field, mode);
    if (!limits || playersPerTeam < limits.min || playersPerTeam > limits.max) {
      throw fail(400, "Número de jogadores inválido para este campo");
    }
    const formation = chooseFormation(config, fieldTypeId, playersPerTeam, formationId, mode);
    if (!formation) throw fail(400, "Formação não serve para este número de jogadores");
    return formation;
  }

  return new Hono<GroupEnv>()
    .get("/", async (c) =>
      c.json(
        await db
          .select({
            ...summary,
            playerCount: count(gamePlayers.playerId),
            drawn: sql<boolean>`${games.drawResult} is not null`,
          })
          .from(games)
          .leftJoin(gamePlayers, eq(gamePlayers.gameId, games.id))
          .where(eq(games.groupId, c.var.group.id))
          .groupBy(games.id)
          .orderBy(desc(games.startsAt)),
      ),
    )
    .post("/", async (c) => {
      const { group } = c.var;
      const { playerIds, formationId, ...values } = await readBody(c, gameBody(group.sportConfig));
      const formation = formationFor(group.sportConfig, values.fieldTypeId, values.playersPerTeam, formationId, values.rotatingMode);
      await checkPlayers(group, playerIds);
      const id = randomUUID();
      await atomic([
        db.insert(games).values({ id, groupId: group.id, publicSlug: nanoid(16), formation, ...values }),
        ...attendance(id, playerIds),
        logEvent(db, id, c.var.user.name, "criou a pelada"),
      ]);
      return c.json(await loadGame(group, id), 201);
    })
    .get("/:gameId", async (c) => c.json(await loadGame(c.var.group, uuidParam(c, "gameId"))))
    .patch("/:gameId", async (c) => {
      const { group } = c.var;
      const { playerIds, discardDraw, formationId, ...values } = await readBody(
        c,
        gameBody(group.sportConfig).extend({ discardDraw: z.boolean() }).partial(),
      );
      const current = await loadGame(group, uuidParam(c, "gameId"));
      const currentIds = current.players.map((p) => p.id);
      const playersChanged = playerIds !== undefined && !sameIds(playerIds, currentIds);
      if (playersChanged) await checkPlayers(group, playerIds.filter((id) => !currentIds.includes(id)));

      const fieldTypeId = values.fieldTypeId ?? current.fieldTypeId;
      const playersPerTeam = values.playersPerTeam ?? current.playersPerTeam;
      const rotatingMode = values.rotatingMode ?? current.rotatingMode;
      const sameMode = rotatingMode === current.rotatingMode;
      const sameSize = sameMode && fieldTypeId === current.fieldTypeId && playersPerTeam === current.playersPerTeam;
      const keepsFormation = sameSize && (formationId ?? current.formation.id) === current.formation.id;
      const formation = keepsFormation
        ? current.formation
        : formationFor(group.sportConfig, fieldTypeId, playersPerTeam, formationId, rotatingMode);

      // Mudou quem joga ou o formato: o sorteio antigo não vale mais.
      const outdated =
        playersChanged ||
        !keepsFormation ||
        (values.teamCount ?? current.teamCount) !== current.teamCount;
      if (outdated && current.drawResult && !discardDraw) throw fail(409, "Isso apaga o sorteio atual");
      const has = (...keys: (keyof typeof values)[]) =>
        keys.some((k) => values[k] !== undefined && String(values[k]) !== String(current[k]));
      const changes = [
        ...(has("startsAt", "location", "mapUrl") ? ["os dados"] : []),
        ...(playersChanged ? ["a presença"] : []),
        ...(!keepsFormation || has("teamCount", "drawMode") ? ["a configuração"] : []),
        ...(has("matchMinutes", "matchRule") ? ["a duração ou a regra dos jogos"] : []),
      ];
      const lost = outdated && current.drawResult ? (current.matches.length ? " e apagou os times e os jogos" : " e apagou os times") : "";
      await atomic([
        db
          .update(games)
          .set({ ...values, formation, updatedAt: new Date(), ...(outdated ? { drawResult: null } : {}) })
          .where(inGroup(group, current.id)),
        ...(outdated ? [clearMatches(current.id)] : []),
        ...(playersChanged
          ? [db.delete(gamePlayers).where(eq(gamePlayers.gameId, current.id)), ...attendance(current.id, playerIds)]
          : []),
        ...(changes.length ? [logEvent(db, current.id, c.var.user.name, `mudou ${changes.join(", ")}${lost}`, current.matches.length > 0 && outdated)] : []),
      ]);
      return c.json(await loadGame(group, current.id));
    })
    .delete("/:gameId", async (c) => {
      const removed = await db
        .delete(games)
        .where(inGroup(c.var.group, uuidParam(c, "gameId")))
        .returning({ id: games.id });
      if (!removed.length) throw fail(404, "Pelada não encontrada");
      return c.body(null, 204);
    })
    .post("/:gameId/draw", async (c) => {
      const { group } = c.var;
      const game = await loadGame(group, uuidParam(c, "gameId"));
      if (game.matches.length && c.req.query("discardMatches") !== "true") throw fail(409, "Isso apaga os jogos desta pelada");
      const needed = game.teamCount * MIN_PER_TEAM;
      const onField = game.rotatingMode === "field" ? countFixed(group.sportConfig, game.players) : 0;
      if (game.rotatingMode === "field" && !onField) throw fail(422, "Ninguém presente para ficar fixo no campo");
      if (game.players.length - onField < needed) throw fail(422, `Marque pelo menos ${needed + onField} jogadores`);
      const drawn = draw({
        config: group.sportConfig,
        formation: game.formation,
        teamCount: game.teamCount,
        mode: game.drawMode,
        rotatingMode: game.rotatingMode,
        players: game.players,
      });
      // As camisetas são dos times, não de quem caiu neles.
      const drawResult = { ...drawn, teams: drawn.teams.map((t, i) => ({ ...t, ...shirtOf(game.drawResult?.teams[i]?.shirt) })) };
      const again = game.drawResult ? "sorteou os times de novo" : "sorteou os times";
      await atomic([
        db.update(games).set({ drawResult }).where(inGroup(group, game.id)),
        clearMatches(game.id),
        logEvent(db, game.id, c.var.user.name, game.matches.length ? `${again} e apagou os jogos` : again, game.matches.length > 0),
      ]);
      return c.json({ ...game, drawResult, matches: [] });
    })
    .put("/:gameId/result", async (c) => {
      const { group } = c.var;
      const body = await readBody(c, resultBody);
      const game = await loadGame(group, uuidParam(c, "gameId"));
      const saved = game.drawResult;
      if (!saved) throw fail(409, "Esta pelada precisa ser sorteada de novo");
      const { formation } = game;
      // Um app aberto antes da atualização não manda camiseta nem vínculo: vale o que está salvo.
      const reserveTeams = body.reserveTeams ?? saved.reserveTeams;
      const edited = {
        teams: body.teams.map((t, i) => ({
          name: saved.teams[i]?.name ?? "",
          lineup: t.lineup,
          rotating: false,
          ...shirtOf(t.shirt === undefined ? saved.teams[i]?.shirt : t.shirt),
        })),
        reserves: body.reserves,
        ...(reserveTeams?.some((t) => t !== null) && { reserveTeams }),
        ...(game.rotatingMode === "field" && { fixed: body.fixed ?? [] }),
      };
      if (!isValidResult(edited, formation, game.teamCount, game.players.map((p) => p.id))) {
        throw fail(409, "Os times não batem com os presentes");
      }
      const drawResult = refreshRotating(edited, {
        config: group.sportConfig,
        formation,
        rotatingMode: game.rotatingMode,
        players: new Map(game.players.map((p) => [p.id, p])),
      });
      const lineups = (r: DrawResult) =>
        JSON.stringify([formation.slots.map((s) => r.teams.map((t) => t.lineup[s.id] ?? null)), [...r.reserves].sort(), r.fixed ?? [], r.reserves.map((id) => reserveTeam(r, id))]);
      const shirts = (r: { teams: { shirt?: string | null }[] }) => r.teams.map((t) => t.shirt ?? "").join();
      const changes = [
        ...(lineups(saved) !== lineups(edited) ? ["os times"] : []),
        ...(shirts(saved) !== shirts(edited) ? ["as camisetas"] : []),
      ];
      await atomic([
        db.update(games).set({ drawResult }).where(inGroup(group, game.id)),
        ...(changes.length ? [logEvent(db, game.id, c.var.user.name, `mudou ${changes.join(" e ")}`)] : []),
      ]);
      return c.json({ ...game, drawResult });
    });
}
