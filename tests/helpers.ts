import type { RatedPlayer, SportConfig } from "../src/domain/types.js";
import { football } from "../server/db/seed/football.js";

export const config = football.config;
export const formation = (id: string) => config.formations.find((f) => f.id === id)!;

/** Gerador com semente: testes sempre iguais. */
export function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function player(id: string, primary: string, secondary: string[] = [], rating = 3, sport: SportConfig = config): RatedPlayer {
  return {
    id,
    name: id,
    nickname: null,
    unknown: false,
    primaryPositionId: primary,
    secondaryPositionIds: secondary,
    ratings: Object.fromEntries(sport.attributes.map((a) => [a.id, rating])),
  };
}

/** Turma realista: posições e notas variadas, com `keepers` goleiros. */
export function crowd(count: number, keepers: number, rng: () => number): RatedPlayer[] {
  const line = config.positions.filter((p) => p.id !== "gol").map((p) => p.id);
  const pick = () => line[Math.floor(rng() * line.length)]!;
  return Array.from({ length: count }, (_, i) => {
    const primary = i < keepers ? "gol" : pick();
    const second = pick();
    const level = 2 + rng() * 2;
    return {
      ...player(`p${i}`, primary, second === primary ? [] : [second]),
      ratings: Object.fromEntries(
        config.attributes.map((a) => [a.id, Math.min(5, Math.max(1, Math.round(level + (rng() - 0.5) * 2.5)))]),
      ),
    };
  });
}

export const byId = (players: RatedPlayer[]) => new Map(players.map((p) => [p.id, p]));
