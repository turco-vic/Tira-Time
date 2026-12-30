import { and, eq } from "drizzle-orm";
import { Hono } from "hono";
import { createMiddleware } from "hono/factory";
import { HTTPException } from "hono/http-exception";
import type { AuthedEnv, Deps, GroupEnv } from "./context.js";
import { groupMembers, groups, sports } from "./db/schema.js";
import { fail, uuidParam } from "./http.js";
import { gameRoutes } from "./routes/games.js";
import { groupRoutes, userRoutes } from "./routes/groups.js";
import { markerAdminRoutes, markerRoutes } from "./routes/markers.js";
import { matchRoutes } from "./routes/matches.js";
import { playerRoutes } from "./routes/players.js";
import { publicRoutes } from "./routes/public.js";

export function createApp(deps: Deps) {
  const { auth, db } = deps;

  const requireUser = createMiddleware<AuthedEnv>(async (c, next) => {
    const session = await auth.api.getSession({ headers: c.req.raw.headers });
    if (!session) throw fail(401, "Não autenticado");
    c.set("user", session.user);
    await next();
  });

  /** Única porta de entrada para dados de um grupo. Quem não é admin recebe 404. */
  const requireGroupAdmin = createMiddleware<GroupEnv>(async (c, next) => {
    const [group] = await db
      .select({
        id: groups.id,
        name: groups.name,
        role: groupMembers.role,
        sportId: groups.sportId,
        sportConfig: sports.config,
      })
      .from(groupMembers)
      .innerJoin(groups, eq(groups.id, groupMembers.groupId))
      .innerJoin(sports, eq(sports.id, groups.sportId))
      .where(and(eq(groupMembers.groupId, uuidParam(c, "groupId")), eq(groupMembers.userId, c.var.user.id)));
    if (!group) throw fail(404, "Grupo não encontrado");
    c.set("group", group);
    await next();
  });

  const app = new Hono().basePath("/api");

  app.onError((error, c) => {
    if (error instanceof HTTPException) return c.json({ error: error.message }, error.status);
    console.error(error);
    return c.json({ error: "Erro interno" }, 500);
  });
  app.notFound((c) => c.json({ error: "Não encontrado" }, 404));

  // Sem login
  app.on(["GET", "POST"], "/auth/*", (c) => auth.handler(c.req.raw));
  app.get("/public/auth-options", (c) =>
    c.json({ passwordReset: auth.options.emailAndPassword.sendResetPassword !== undefined }),
  );
  app.route("/public", publicRoutes(deps));
  // Sem conta: cada pedido é validado pelo token do link
  app.route("/marker", markerRoutes(deps));

  // Daqui para baixo, tudo exige login
  app.use("*", requireUser);
  app.route("/", userRoutes(deps));

  // Daqui para baixo, tudo exige ser admin do grupo
  app.use("/groups/:groupId/*", requireGroupAdmin);
  app.route("/groups/:groupId/players", playerRoutes(deps));
  app.route("/groups/:groupId/games/:gameId/matches", matchRoutes(deps));
  app.route("/groups/:groupId/games/:gameId/markers", markerAdminRoutes(deps));
  app.route("/groups/:groupId/games", gameRoutes(deps));
  app.route("/groups/:groupId", groupRoutes(deps));

  return app;
}
