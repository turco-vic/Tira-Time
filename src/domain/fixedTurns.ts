import type { Match } from "./matches.js";

/** Quem fica com o time A e com o time B. Nulo: não há fixo para aquele lado. */
export type Turn = [string | null, string | null];

const compare = (a: number[], b: number[]) => {
  for (const [i, value] of a.entries()) if (value !== b[i]) return value - b[i]!;
  return 0;
};

/**
 * Revezamento dos fixos no campo: com quem cada um joga em cada partida.
 * `matches` na ordem em que acontecem. O que vem depois nunca muda o que veio antes.
 */
export function fixedTurns(fixed: string[], matches: Pick<Match, "teamA" | "teamB">[]): Turn[] {
  if (!fixed.length) return [];
  const options: Turn[] =
    fixed.length === 1 ? [[fixed[0]!, null], [null, fixed[0]!]] : fixed.flatMap((a) => fixed.filter((b) => b !== a).map((b): Turn => [a, b]));
  /** Todas as vezes em que um time jogou com um fixo, em ordem. */
  const history: { team: number; rival: number; id: string }[] = [];

  return matches.map(({ teamA, teamB }) => {
    const sides = (turn: Turn) =>
      ([[teamA, teamB, turn[0]], [teamB, teamA, turn[1]]] as const).flatMap(([team, rival, id]) => (id ? [{ team, rival, id }] : []));
    const cost = (turn: Turn) => {
      const picks = sides(turn);
      const sum = (score: (pick: (typeof picks)[number]) => number) => picks.reduce((total, pick) => total + score(pick), 0);
      return [
        // Com mais de dois, primeiro entra quem jogou menos.
        sum((p) => history.filter((h) => h.id === p.id).length),
        // Cada time joga o mesmo número de vezes com cada um.
        sum((p) => history.filter((h) => h.id === p.id && h.team === p.team).length ** 2),
        // Empatou: inverte o último encontro destes dois times e, depois, evita repetir o do jogo anterior.
        sum((p) => Number(history.findLast((h) => h.team === p.team && h.rival === p.rival)?.id === p.id)),
        sum((p) => Number(history.findLast((h) => h.team === p.team)?.id === p.id)),
      ];
    };
    const best = options.map((turn) => ({ turn, cost: cost(turn) })).reduce((a, b) => (compare(b.cost, a.cost) < 0 ? b : a)).turn;
    history.push(...sides(best));
    return best;
  });
}
