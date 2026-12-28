import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import { validateSport } from "../../../src/domain/validateSport.js";
import { sports } from "../schema.js";
import { football } from "./football.js";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("Variável de ambiente ausente: DATABASE_URL");
const db = drizzle(neon(url));

// Pode rodar de novo: atualiza a config do esporte e não toca no resto.
for (const sport of [football]) {
  const problems = validateSport(sport.config);
  if (problems.length) throw new Error(`${sport.name}: ${problems.join("; ")}`);
  await db
    .insert(sports)
    .values(sport)
    .onConflictDoUpdate({ target: sports.id, set: { name: sport.name, config: sport.config, updatedAt: new Date() } });
  console.log(`Esporte gravado: ${sport.name}`);
}
