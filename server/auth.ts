import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import * as authSchema from "./db/auth-schema.js";

export type AuthConfig = {
  authSecret: string;
  authUrl: string;
  googleClientId: string;
  googleClientSecret: string;
};

export function createAuth(db: Parameters<typeof drizzleAdapter>[0], config: AuthConfig) {
  return betterAuth({
    baseURL: config.authUrl,
    basePath: "/api/auth",
    secret: config.authSecret,
    database: drizzleAdapter(db, { provider: "pg", schema: authSchema }),
    socialProviders: {
      google: { clientId: config.googleClientId, clientSecret: config.googleClientSecret },
    },
  });
}

export type Auth = ReturnType<typeof createAuth>;
