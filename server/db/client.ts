import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import * as schema from "./schema.js";

export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;
/** Executa todas as escritas numa transação: ou entram todas, ou nenhuma. */
export type Atomic = (queries: PromiseLike<unknown>[]) => Promise<void>;

export function connect(url: string): { db: Db; atomic: Atomic } {
  const db = drizzle(neon(url), { schema });
  return {
    db: db as unknown as Db,
    atomic: async (queries) => {
      await db.batch(queries as unknown as Parameters<typeof db.batch>[0]);
    },
  };
}
