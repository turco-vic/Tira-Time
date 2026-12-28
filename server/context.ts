import type { SportConfig } from "../src/domain/types.js";
import type { Auth } from "./auth.js";
import type { Atomic, Db } from "./db/client.js";

export type Deps = { auth: Auth; db: Db; atomic: Atomic };

export type CurrentUser = { id: string; name: string; email: string; image?: string | null };

/** Grupo da URL, já com a permissão verificada. */
export type CurrentGroup = {
  id: string;
  name: string;
  role: "owner" | "admin";
  sportId: string;
  sportConfig: SportConfig;
};

export type AuthedEnv = { Variables: { user: CurrentUser } };
export type GroupEnv = { Variables: { user: CurrentUser; group: CurrentGroup } };
