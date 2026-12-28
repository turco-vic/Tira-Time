import { randomUUID } from "node:crypto";
import { asc, eq } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import type { AuthedEnv, Deps, GroupEnv } from "../context.js";
import { games, groupMembers, groups, sports } from "../db/schema.js";
import { fail, nameField, readBody } from "../http.js";

const createBody = z.object({ name: nameField, sportId: z.string() });
const updateBody = z.object({ name: nameField });

/** Rotas que ainda não têm um grupo para verificar: só exigem login. */
export function userRoutes({ db, atomic }: Deps) {
  return new Hono<AuthedEnv>()
    .get("/me", (c) => {
      const { id, name, email, image } = c.var.user;
      return c.json({ id, name, email, image });
    })
    .get("/sports", async (c) =>
      c.json(await db.select({ id: sports.id, name: sports.name, config: sports.config }).from(sports).orderBy(asc(sports.name))),
    )
    .get("/groups", async (c) =>
      c.json(
        await db
          .select({ id: groups.id, name: groups.name, sportId: groups.sportId, role: groupMembers.role })
          .from(groupMembers)
          .innerJoin(groups, eq(groups.id, groupMembers.groupId))
          .where(eq(groupMembers.userId, c.var.user.id))
          .orderBy(asc(groups.name)),
      ),
    )
    .post("/groups", async (c) => {
      const body = await readBody(c, createBody);
      const [sport] = await db.select({ id: sports.id }).from(sports).where(eq(sports.id, body.sportId));
      if (!sport) throw fail(400, "Esporte inexistente");
      const id = randomUUID();
      const userId = c.var.user.id;
      await atomic([
        db.insert(groups).values({ id, ...body, ownerId: userId }),
        db.insert(groupMembers).values({ groupId: id, userId, role: "owner" }),
      ]);
      return c.json({ id, ...body, role: "owner" as const }, 201);
    });
}

export function groupRoutes({ db, atomic }: Deps) {
  return new Hono<GroupEnv>()
    .get("/", (c) => {
      const { id, name, sportId, role } = c.var.group;
      return c.json({ id, name, sportId, role });
    })
    .patch("/", async (c) => {
      const { name } = await readBody(c, updateBody);
      const { id, sportId, role } = c.var.group;
      await db.update(groups).set({ name }).where(eq(groups.id, id));
      return c.json({ id, name, sportId, role });
    })
    .delete("/", async (c) => {
      const { id, role } = c.var.group;
      if (role !== "owner") throw fail(403, "Só o dono pode apagar o grupo");
      // Os jogos vão antes: presença e gols protegem os jogadores contra exclusão.
      await atomic([db.delete(games).where(eq(games.groupId, id)), db.delete(groups).where(eq(groups.id, id))]);
      return c.body(null, 204);
    });
}
