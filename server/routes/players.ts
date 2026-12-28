import { randomUUID } from "node:crypto";
import { and, asc, eq, isNull, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import type { Ratings, SportConfig } from "../../src/domain/types.js";
import type { CurrentGroup, Deps, GroupEnv } from "../context.js";
import type { Db } from "../db/client.js";
import { players, playerSportProfiles } from "../db/schema.js";
import { fail, nameField, readBody, uuidParam } from "../http.js";

export const playerColumns = {
  id: players.id,
  name: players.name,
  nickname: players.nickname,
  ratings: playerSportProfiles.ratings,
  unknown: sql<boolean>`${playerSportProfiles.ratings} = '{}'::jsonb`,
  primaryPositionId: playerSportProfiles.primaryPositionId,
  secondaryPositionIds: playerSportProfiles.secondaryPositionIds,
};

/** O formato do perfil depende dos atributos e posições do esporte do grupo. */
function playerBody(config: SportConfig) {
  const position = z.enum(config.positions.map((p) => p.id));
  const rating = z.int().min(config.ratingScale.min).max(config.ratingScale.max);
  return z.strictObject({
    name: nameField,
    nickname: z.string().trim().max(30).nullable().transform((v) => v || null).optional(),
    // Todas as notas, ou nenhuma: {} é quem ainda não se conhece.
    ratings: z
      .strictObject(Object.fromEntries(config.attributes.map((a) => [a.id, rating])))
      .partial()
      .transform((r) => r as Ratings)
      .refine((r) => [0, config.attributes.length].includes(Object.keys(r).length)),
    primaryPositionId: position,
    secondaryPositionIds: z.array(position),
  });
}

/** A principal não se repete entre as secundárias. */
const cleanSecondary = (primary: string, secondary: string[]) => [...new Set(secondary)].filter((id) => id !== primary);

const isUnknown = (ratings: Ratings) => Object.keys(ratings).length === 0;

export const selectPlayers = (db: Db, group: CurrentGroup) =>
  db
    .select(playerColumns)
    .from(players)
    .innerJoin(
      playerSportProfiles,
      and(eq(playerSportProfiles.playerId, players.id), eq(playerSportProfiles.sportId, group.sportId)),
    );

export function playerRoutes({ db, atomic }: Deps) {
  const active = (groupId: string) => and(eq(players.groupId, groupId), isNull(players.archivedAt));

  return new Hono<GroupEnv>()
    .get("/", async (c) => {
      const { group } = c.var;
      return c.json(await selectPlayers(db, group).where(active(group.id)).orderBy(asc(players.name)));
    })
    .post("/", async (c) => {
      const { group } = c.var;
      const { name, nickname = null, ...body } = await readBody(c, playerBody(group.sportConfig));
      const id = randomUUID();
      const profile = { ...body, secondaryPositionIds: cleanSecondary(body.primaryPositionId, body.secondaryPositionIds) };
      await atomic([
        db.insert(players).values({ id, groupId: group.id, name, nickname }),
        db.insert(playerSportProfiles).values({ playerId: id, sportId: group.sportId, ...profile }),
      ]);
      return c.json({ id, name, nickname, ...profile, unknown: isUnknown(profile.ratings) }, 201);
    })
    .patch("/:playerId", async (c) => {
      const { group } = c.var;
      const id = uuidParam(c, "playerId");
      const body = await readBody(c, playerBody(group.sportConfig).partial());
      const [current] = await selectPlayers(db, group).where(and(active(group.id), eq(players.id, id)));
      if (!current) throw fail(404, "Jogador não encontrado");
      const { id: _, unknown: __, name, nickname, ...merged } = { ...current, ...body };
      const profile = { ...merged, secondaryPositionIds: cleanSecondary(merged.primaryPositionId, merged.secondaryPositionIds) };
      await atomic([
        db.update(players).set({ name, nickname }).where(and(eq(players.id, id), eq(players.groupId, group.id))),
        db
          .update(playerSportProfiles)
          .set(profile)
          .where(and(eq(playerSportProfiles.playerId, id), eq(playerSportProfiles.sportId, group.sportId))),
      ]);
      return c.json({ id, name, nickname, ...profile, unknown: isUnknown(profile.ratings) });
    })
    .delete("/:playerId", async (c) => {
      const archived = await db
        .update(players)
        .set({ archivedAt: new Date() })
        .where(and(active(c.var.group.id), eq(players.id, uuidParam(c, "playerId"))))
        .returning({ id: players.id });
      if (!archived.length) throw fail(404, "Jogador não encontrado");
      return c.body(null, 204);
    });
}
