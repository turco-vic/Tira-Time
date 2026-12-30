import { fromInputs, toInputs } from "./formatDate.js";
import { isRunning, isWaiting, MAX_SCORE, type Goal, type Match } from "./matches.js";

export type MarkedGoal = Goal & { id: string };
export type MarkedMatch = Omit<Match, "goals"> & { goals: MarkedGoal[] };

/** Tudo o que um marcador pode fazer. O `id` vem do aparelho: repetir um envio não conta duas vezes. */
export type MarkAction = { id: string; matchId: string } & (
  | { type: "start" }
  | { type: "finish" }
  | { type: "goal"; team: number; playerId: string | null; ownGoal: boolean }
  | { type: "undo"; goalId: string }
);

/** O jogo depois da ação, ou null se ela não vale mais. O app e o servidor usam a mesma conta. */
export function applyAction(match: MarkedMatch, action: MarkAction, now: string): MarkedMatch | null {
  if (action.type === "start") return isWaiting(match) ? { ...match, startedAt: now } : null;
  if (!isRunning(match)) return null;
  const add = (team: number, change: number) =>
    team === match.teamA ? { scoreA: match.scoreA + change } : { scoreB: match.scoreB + change };

  if (action.type === "finish") return { ...match, finished: true };
  if (action.type === "goal") {
    const { id, team, playerId, ownGoal } = action;
    if ((team !== match.teamA && team !== match.teamB) || (team === match.teamA ? match.scoreA : match.scoreB) >= MAX_SCORE) return null;
    return { ...match, ...add(team, 1), goals: [...match.goals, { id, team, playerId, ownGoal }] };
  }
  const goal = match.goals.find((g) => g.id === action.goalId);
  return goal ? { ...match, ...add(goal.team, -1), goals: match.goals.filter((g) => g !== goal) } : null;
}

/** 23:59 do dia seguinte à pelada, no horário de Brasília. */
export function markerExpiry(startsAt: Date | string): Date {
  const next = new Date(`${toInputs(startsAt).date}T00:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  return new Date(fromInputs(next.toISOString().slice(0, 10), "23:59"));
}

/** O que mudou num jogo, em frases para o histórico. `before` nulo: jogo novo. */
export function describeChange(before: MarkedMatch | null, after: MarkedMatch, teamName: (team: number) => string, playerName: (id: string) => string): string[] {
  const pair = `${teamName(after.teamA)} x ${teamName(after.teamB)}`;
  const lines: string[] = [];
  if (!before && after.startedAt === null) lines.push(`pôs na fila ${pair}`);
  if (!before?.startedAt && after.startedAt !== null) lines.push(`começou ${pair}`);
  if (before && (before.teamA !== after.teamA || before.teamB !== after.teamB)) lines.push(`trocou os times do jogo para ${pair}`);
  if (before?.finished && !after.finished) lines.push(`reabriu ${pair}`);

  for (const team of [after.teamA, after.teamB]) {
    const at = (m: MarkedMatch | null) => (!m ? 0 : m.teamA === team ? m.scoreA : m.teamB === team ? m.scoreB : 0);
    const who = (g: Goal) => (g.ownGoal ? "gol contra" : g.playerId ? `gol de ${playerName(g.playerId)}` : "gol sem autor");
    const only = (a: MarkedMatch | null, b: MarkedMatch | null) =>
      (a?.goals ?? []).filter((g) => g.team === team && !b?.goals.some((x) => x.id === g.id));
    const added = only(after, before);
    const removed = only(before, after);
    const change = at(after) - at(before);
    const side = `(${teamName(team)})`;
    // O admin pode subir o placar antes e dizer o autor depois: o autor não é outro gol.
    added.forEach((g, i) => lines.push(i < change ? `${who(g)} ${side}` : `marcou o autor: ${who(g)} ${side}`));
    for (let i = added.length; i < change; i++) lines.push(`gol sem autor ${side}`);
    removed.forEach((g, i) => lines.push(i < -change ? `desfez ${who(g)} ${side}` : `tirou o autor: ${who(g)} ${side}`));
    for (let i = removed.length; i < -change; i++) lines.push(`desfez gol sem autor ${side}`);
  }
  if (!before?.finished && after.finished) lines.push(`encerrou ${pair} em ${after.scoreA} x ${after.scoreB}`);
  return lines;
}
