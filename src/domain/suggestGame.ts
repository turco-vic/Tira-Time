import type { FieldType, RatedPlayer, SportConfig } from "./types.js";

export const MIN_TEAMS = 2;
export const MAX_TEAMS = 8;

export type Setup = { teamCount: number; playersPerTeam: number };

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** Quem tem a posição de rodízio (no futebol, o gol) como principal. */
export const countFixed = (config: SportConfig, players: Pick<RatedPlayer, "primaryPositionId">[]) =>
  players.filter((p) => p.primaryPositionId === config.rotatingPositionId).length;

/** Com dois ou mais fixos, um time para cada. Senão, times perto do tamanho padrão do campo. */
export function suggestSetup(field: FieldType, present: number, fixed: number): Setup {
  const { minPlayers, maxPlayers, defaultPlayers } = field;
  const wanted = fixed >= MIN_TEAMS ? fixed : Math.round(present / defaultPlayers);
  let teamCount = clamp(Math.min(wanted, Math.floor(present / minPlayers)), MIN_TEAMS, MAX_TEAMS);
  // Se as reservas formariam outro time, forma.
  while (teamCount < MAX_TEAMS && present - teamCount * maxPlayers >= minPlayers) teamCount++;
  return { teamCount, playersPerTeam: clamp(Math.floor(present / teamCount), minPlayers, maxPlayers) };
}

type Attendance = Pick<RatedPlayer, "primaryPositionId">[];

/**
 * Mudou quem vem: devolve a nova sugestão, ou `undefined` para manter a configuração.
 * Mantém quando alguém já a ajustou, ou seja, quando ela não é a sugerida para os presentes de antes.
 */
export function suggestAgain(config: SportConfig, field: FieldType, current: Setup, before: Attendance, now: Attendance): Setup | undefined {
  if (!now.length) return undefined;
  const suggest = (players: Attendance) => suggestSetup(field, players.length, countFixed(config, players));
  const old = suggest(before);
  const untouched = !before.length || (old.teamCount === current.teamCount && old.playersPerTeam === current.playersPerTeam);
  return untouched ? suggest(now) : undefined;
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Ex.: "20 presentes, 3 goleiros: 3 times de 6, 2 reservas". */
export function describeSetup(config: SportConfig, present: number, fixed: number, { teamCount, playersPerTeam }: Setup): string {
  const rotating = config.positions.find((p) => p.id === config.rotatingPositionId)?.name.toLowerCase();
  const left = present - teamCount * playersPerTeam;
  const rest = left > 0 ? `, ${plural(left, "reserva")}` : left < 0 ? `, ${left === -1 ? "falta" : "faltam"} ${-left}` : "";
  return `${plural(present, "presente")}${rotating ? `, ${plural(fixed, rotating)}` : ""}: ${teamCount} times de ${playersPerTeam}${rest}`;
}
