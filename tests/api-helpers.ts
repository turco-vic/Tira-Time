import { createHmac, randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { createApp } from "../server/app.js";
import { createAuth, type AuthConfig } from "../server/auth.js";
import type { Atomic, Db } from "../server/db/client.js";
import * as schema from "../server/db/schema.js";
import { football } from "../server/db/seed/football.js";

const authSecret = "segredo-somente-de-teste-0123456789abcdef";
export const ORIGIN = "http://localhost:5173";

/** API completa sobre um Postgres em memória, com as migrações reais. */
export async function startApi(authUrl = ORIGIN, options: Partial<AuthConfig> = {}) {
  const client = new PGlite();
  const local = drizzle(client, { schema });
  await migrate(local, { migrationsFolder: "server/db/migrations" });
  const db = local as unknown as Db;
  await db.insert(schema.sports).values(football);

  const atomic: Atomic = async (queries) => {
    await db.execute(sql`begin`);
    try {
      for (const query of queries) await query;
      await db.execute(sql`commit`);
    } catch (error) {
      await db.execute(sql`rollback`);
      throw error;
    }
  };
  const auth = createAuth(db, { authUrl, authSecret, googleClientId: "test-id", googleClientSecret: "test-secret", ...options });
  const app = createApp({ auth, db, atomic });

  /** Cria usuário e sessão, e devolve uma função que chama a API como ele. */
  async function login(name: string) {
    const token = randomUUID();
    await db.insert(schema.user).values({ id: name, name, email: `${name}@example.com` });
    await db.insert(schema.session).values({ id: token, token, userId: name, expiresAt: new Date(Date.now() + 3_600_000) });
    const signature = createHmac("sha256", authSecret).update(token).digest("base64");
    const cookie = `better-auth.session_token=${encodeURIComponent(`${token}.${signature}`)}`;
    return Object.assign(caller(cookie), { cookie });
  }

  const caller = (cookie?: string) => async (method: string, path: string, body?: unknown) => {
    const res = await app.request(`${ORIGIN}/api${path}`, {
      method,
      headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    return { status: res.status, text, body: text ? JSON.parse(text) : null };
  };

  return { app, auth, db, login, anonymous: caller(), close: () => client.close() };
}
