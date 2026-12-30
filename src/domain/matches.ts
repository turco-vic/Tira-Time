/**
 * Quem joga a próxima partida com 3 ou mais times.
 * loserLeaves: quem perde sai. rotation: todos os confrontos se revezam, sem olhar o placar.
 */
export const MATCH_RULES = ["loserLeaves", "rotation"] as const;
export type MatchRule = (typeof MATCH_RULES)[number];

/** `team`: time que recebeu o ponto. `playerId` nulo: sem autor registrado, ou gol contra. */
export type Goal = { team: number; playerId: string | null; ownGoal: boolean };

/** Times são índices em `DrawResult.teams`. */
export type Match = {
  id: string;
  teamA: number;
  teamB: number;
  scoreA: number;
  scoreB: number;
  /** Instante em ISO. Nulo: ainda na fila. */
  startedAt: string | null;
  finished: boolean;
  /** Só os gols com autor. Podem ser menos que o placar. */
  goals: Goal[];
  /** A versão salva no servidor. Sem ela, o jogo ainda não foi salvo. */
  version?: number;
};

export const MAX_SCORE = 99;

type Result = Pick<Match, "teamA" | "teamB" | "scoreA" | "scoreB">;
/** `leaves`: quem saiu pela regra "quem perde sai". */
export type NextMatch = { teams: [number, number]; leaves: number | null; draw: boolean };

const has = (match: Result, team: number) => match.teamA === team || match.teamB === team;
const lastPlayed = (played: Result[], team: number) => played.findLastIndex((m) => has(m, team));
const total = (played: Result[], team: number) => played.filter((m) => has(m, team)).length;

/** Quantas partidas seguidas o time jogou até agora. */
function streak(played: Result[], team: number) {
  let count = 0;
  while (count < played.length && has(played[played.length - 1 - count]!, team)) count++;
  return count;
}

/** Primeiro as que já começaram, pela hora; depois a fila, na ordem em que foi montada. */
export const inOrder = <T extends Pick<Match, "startedAt">>(matches: T[]): T[] => [
  ...matches.filter((m) => m.startedAt).sort((a, b) => Date.parse(a.startedAt!) - Date.parse(b.startedAt!)),
  ...matches.filter((m) => !m.startedAt),
];

export const isRunning = (m: Pick<Match, "startedAt" | "finished">) => !m.finished && m.startedAt !== null;
export const isWaiting = (m: Pick<Match, "startedAt" | "finished">) => !m.finished && m.startedAt === null;

const allPairs = (teamCount: number) =>
  Array.from({ length: teamCount }, (_, a) => Array.from({ length: teamCount - a - 1 }, (_, i): [number, number] => [a, a + 1 + i])).flat();

/** Todos contra todos, uma vez cada, começando por quem está parado há mais tempo. */
export function fullRound(teamCount: number, played: Result[]): [number, number][] {
  const left = allPairs(teamCount);
  const before = [...played];
  const round: [number, number][] = [];
  while (left.length) {
    const rest = ([a, b]: [number, number]) => {
      const last = [lastPlayed(before, a), lastPlayed(before, b)] as const;
      return [Math.max(...last), last[0] + last[1]];
    };
    const next = left.reduce((best, pair) => (compare(rest(pair), rest(best)) < 0 ? pair : best));
    left.splice(left.indexOf(next), 1);
    round.push(next);
    before.push({ teamA: next[0], teamB: next[1], scoreA: 0, scoreB: 0 });
  }
  return round;
}

/** Ordena por uma lista de critérios, do mais para o menos importante. */
const compare = (a: number[], b: number[]) => {
  for (const [i, value] of a.entries()) if (value !== b[i]) return value - b[i]!;
  return 0;
};

/** Sugestão para a próxima partida. `played`: as encerradas, na ordem em que aconteceram. */
export function nextMatch(teamCount: number, rule: MatchRule, played: Result[]): NextMatch {
  const teams = Array.from({ length: teamCount }, (_, i) => i);
  const last = played.at(-1);
  if (teamCount === 2 || !last) return { teams: [0, 1], leaves: null, draw: false };

  if (rule === "rotation") {
    // O confronto que menos aconteceu; entre iguais, o de quem está parado há mais tempo.
    const pairs = allPairs(teamCount);
    const order = ([a, b]: [number, number]) => {
      const rest = [lastPlayed(played, a), lastPlayed(played, b)] as const;
      return [played.filter((m) => has(m, a) && has(m, b)).length, Math.max(...rest), rest[0] + rest[1]];
    };
    return { teams: pairs.sort((x, y) => compare(order(x), order(y)))[0]!, leaves: null, draw: false };
  }

  const { teamA, teamB, scoreA, scoreB } = last;
  const draw = scoreA === scoreB;
  // No empate sai quem jogou mais seguido; se for igual, quem jogou mais no total; depois, o segundo da partida.
  const tired = (team: number) => [-streak(played, team), -total(played, team)];
  const leaves = draw ? (compare(tired(teamA), tired(teamB)) < 0 ? teamA : teamB) : scoreA > scoreB ? teamB : teamA;
  const stays = leaves === teamA ? teamB : teamA;
  const next = teams.filter((t) => !has(last, t)).sort((a, b) => lastPlayed(played, a) - lastPlayed(played, b))[0]!;
  return { teams: [stays, next], leaves, draw };
}

/** Muda o placar de um time. Se diminuir, os últimos autores que não cabem mais saem junto. */
export function withScore(match: Match, team: number, score: number): Match {
  let room = score;
  return {
    ...match,
    [team === match.teamA ? "scoreA" : "scoreB"]: score,
    goals: match.goals.filter((g) => g.team !== team || room-- > 0),
  };
}

export type Standing = { team: number; played: number; wins: number; draws: number; balance: number };

/** Mais vitórias primeiro; depois empates, saldo e, por fim, quem jogou menos. */
export function standings(teamCount: number, finished: Result[]): Standing[] {
  return Array.from({ length: teamCount }, (_, team) => {
    const margins = finished.filter((m) => has(m, team)).map((m) => (m.teamA === team ? 1 : -1) * (m.scoreA - m.scoreB));
    return {
      team,
      played: margins.length,
      wins: margins.filter((d) => d > 0).length,
      draws: margins.filter((d) => d === 0).length,
      balance: margins.reduce((sum, d) => sum + d, 0),
    };
  }).sort((a, b) => b.wins - a.wins || b.draws - a.draws || b.balance - a.balance || a.played - b.played);
}

/** Partidas, classificação e artilheiros, contando só o que já foi encerrado. */
export function summarize(teamCount: number, matches: Pick<Match, keyof Result | "finished" | "goals">[]) {
  const finished = matches.filter((m) => m.finished);
  const scorers = new Map<string, number>();
  for (const { playerId, ownGoal } of finished.flatMap((m) => m.goals)) {
    if (playerId && !ownGoal) scorers.set(playerId, (scorers.get(playerId) ?? 0) + 1);
  }
  return {
    matches: finished.length,
    teams: standings(teamCount, finished),
    scorers: [...scorers].map(([playerId, goals]) => ({ playerId, goals })).sort((a, b) => b.goals - a.goals),
  };
}
