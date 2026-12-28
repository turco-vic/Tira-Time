import { createHash } from "node:crypto";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { and, eq, sql } from "drizzle-orm";
import * as authSchema from "./db/auth-schema.js";
import type { Db } from "./db/client.js";
import { nameField } from "./http.js";

export type AuthConfig = {
  authSecret: string;
  authUrl: string;
  googleClientId: string;
  googleClientSecret: string;
  /** Sem ele, "Esqueci minha senha" fica desligado. */
  sendPasswordReset?: (to: string, url: string) => Promise<void>;
};

/** Todas as contagens de tentativas usam a mesma janela, em segundos. */
const WINDOW = 15 * 60;
const PER_IP = {
  "/sign-in/email": { window: WINDOW, max: 20 },
  "/sign-up/email": { window: WINDOW, max: 10 },
  "/request-password-reset": { window: WINDOW, max: 10 },
  "/reset-password": { window: WINDOW, max: 10 },
};
const PER_EMAIL: Record<string, number> = { "/sign-in/email": 5, "/request-password-reset": 3 };

export function createAuth(db: Db, config: AuthConfig) {
  const { account, rateLimit, session, user } = authSchema;
  const { sendPasswordReset } = config;

  const emailKey = (path: string, email: string) =>
    `email|${path}|${createHash("sha256").update(email.trim().toLowerCase()).digest("hex")}`;

  /** Conta e decide num comando só, para tentativas simultâneas não passarem juntas. */
  async function countAttempt(key: string): Promise<number> {
    const now = Date.now();
    const expired = sql`${rateLimit.lastRequest} <= ${now - WINDOW * 1000}`;
    const [row] = await db
      .insert(rateLimit)
      .values({ id: key, key, count: 1, lastRequest: now })
      .onConflictDoUpdate({
        target: rateLimit.key,
        set: {
          count: sql`case when ${expired} then 1 else ${rateLimit.count} + 1 end`,
          lastRequest: sql`case when ${expired} then ${now} else ${rateLimit.lastRequest} end`,
        },
      })
      .returning({ count: rateLimit.count });
    return row!.count;
  }

  /**
   * O Google confirma quem é o dono do email. Se a conta existente nunca teve o email confirmado, a senha pode
   * ter sido criada por outra pessoa: ela e as sessões abertas caem antes de as contas serem unidas.
   */
  async function dropUnverifiedAccess(userId: string) {
    const [owner] = await db.select({ emailVerified: user.emailVerified }).from(user).where(eq(user.id, userId));
    if (!owner || owner.emailVerified) return;
    await db.delete(account).where(and(eq(account.userId, userId), eq(account.providerId, "credential")));
    await db.delete(session).where(eq(session.userId, userId));
  }

  return betterAuth({
    baseURL: config.authUrl,
    basePath: "/api/auth",
    secret: config.authSecret,
    database: drizzleAdapter(db, { provider: "pg", schema: authSchema }),
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 8,
      revokeSessionsOnPasswordReset: true,
      ...(sendPasswordReset && {
        sendResetPassword: ({ user: { email }, token }: { user: { email: string }; token: string }) =>
          sendPasswordReset(email, `${config.authUrl}/nova-senha?token=${encodeURIComponent(token)}`),
      }),
      // Quem abriu o link recebeu o email, então é o dono dele.
      onPasswordReset: async ({ user: { id } }) => {
        await db.update(user).set({ emailVerified: true }).where(eq(user.id, id));
      },
    },
    socialProviders: {
      google: { clientId: config.googleClientId, clientSecret: config.googleClientSecret },
    },
    // Só é seguro junto com dropUnverifiedAccess.
    account: { accountLinking: { enabled: true, requireLocalEmailVerified: false } },
    databaseHooks: {
      account: {
        create: {
          before: async (created) => {
            if (created.providerId !== "credential") await dropUnverifiedAccess(created.userId);
          },
        },
      },
    },
    // No banco, porque a memória não é compartilhada entre as instâncias da função.
    rateLimit: { enabled: true, storage: "database", customRules: PER_IP },
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        if (ctx.path === "/sign-up/email" && !nameField.safeParse(ctx.body?.name).success) {
          throw new APIError("BAD_REQUEST", { code: "INVALID_NAME", message: "Nome inválido" });
        }
        const max = PER_EMAIL[ctx.path];
        const email: unknown = ctx.body?.email;
        if (max === undefined || typeof email !== "string") return;
        if ((await countAttempt(emailKey(ctx.path, email))) > max) {
          throw new APIError("TOO_MANY_REQUESTS", { message: "Muitas tentativas" });
        }
      }),
      after: createAuthMiddleware(async (ctx) => {
        if (ctx.path !== "/sign-in/email" || !ctx.context.newSession) return;
        await db.delete(rateLimit).where(eq(rateLimit.key, emailKey(ctx.path, ctx.body.email)));
      }),
    },
  });
}

export type Auth = ReturnType<typeof createAuth>;
