import { plays, rotatingSlot } from "./overall.js";
import type { DrawResult, Formation, RatedPlayer, RotatingMode, SportConfig } from "./types.js";

type Context = { config: SportConfig; formation: Formation; rotatingMode: RotatingMode; players: ReadonlyMap<string, RatedPlayer> };

/** Um time está em rodízio quando quem ocupa a vaga não joga na posição, ou quando o jogo é todo em rodízio. */
export function refreshRotating(result: DrawResult, { config, formation, rotatingMode, players }: Context): DrawResult {
  const slot = rotatingSlot(config, formation);
  return {
    ...result,
    teams: result.teams.map((team) => {
      const player = slot && players.get(team.lineup[slot.id] ?? "");
      return { ...team, rotating: !!slot && (rotatingMode === "rotation" || !(player && plays(player, slot.positionId))) };
    }),
  };
}

/** Índice do único time em que o reserva pode entrar, ou null. */
export const reserveTeam = (result: DrawResult, id: string) => result.reserveTeams?.[result.reserves.indexOf(id)] ?? null;

/** O vínculo que impede a troca: reserva de um time só troca com quem é desse time. */
export function swapLimit(result: DrawResult, a: string, b: string): { reserve: string; team: number } | null {
  for (const [reserve, other] of [[a, b], [b, a]] as const) {
    const team = reserveTeam(result, reserve);
    if (team === null || reserveTeam(result, other) === team) continue;
    if (!Object.values(result.teams[team]!.lineup).includes(other)) return { reserve, team };
  }
  return null;
}

/**
 * Troca dois jogadores de lugar, de qualquer time, das reservas ou dos fixos. Não altera o original.
 * O vínculo é da vaga: quem sai para um reserva do time passa a ser o reserva dele.
 */
export function swapPlayers(result: DrawResult, a: string, b: string, context: Context): DrawResult {
  const everyone = playerIds(result);
  if (a === b || !everyone.includes(a) || !everyone.includes(b) || swapLimit(result, a, b)) return result;
  const other = <T extends string | null>(id: T) => (id === a ? b : id === b ? a : id);
  return refreshRotating(
    {
      ...result,
      teams: result.teams.map((team) => ({
        ...team,
        lineup: Object.fromEntries(Object.entries(team.lineup).map(([slot, id]) => [slot, other(id)])),
      })),
      reserves: result.reserves.map((id) => other(id) as string),
      ...(result.fixed && { fixed: result.fixed.map((id) => other(id) as string) }),
    },
    context,
  );
}

export function playerIds(result: DrawResult): string[] {
  return [
    ...result.teams.flatMap((t) => Object.values(t.lineup).filter((id) => id !== null)),
    ...result.reserves,
    ...(result.fixed ?? []),
  ];
}

/** Um resultado editado só é aceito se tiver as mesmas vagas e cada presente uma única vez. */
export function isValidResult(result: DrawResult, formation: Formation, teamCount: number, present: string[]): boolean {
  const slotIds = formation.slots.map((s) => s.id).sort().join();
  const ids = playerIds(result);
  return (
    result.teams.length === teamCount &&
    result.teams.every((t) => Object.keys(t.lineup).sort().join() === slotIds) &&
    ids.length === present.length &&
    (!result.reserveTeams ||
      (result.reserveTeams.length === result.reserves.length && result.reserveTeams.every((t) => t === null || (t >= 0 && t < teamCount)))) &&
    [...ids].sort().join() === [...present].sort().join()
  );
}
