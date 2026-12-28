import { sizeLimits } from "./formations.js";
import { plays } from "./overall.js";
import type { FieldType, RatedPlayer, RotatingMode, SportConfig } from "./types.js";

export const MIN_TEAMS = 2;
export const MAX_TEAMS = 8;
const MAX_OPTIONS = 4;

/** Quanto pior é cada coisa, em reservas. */
const MISSING_WEIGHT = 4;
const SIZE_WEIGHT = 1.5;
/** Opções muito piores que a primeira só entram se faltar opção. */
const WORSE_LIMIT = 6;

export type Setup = { teamCount: number; playersPerTeam: number; rotatingMode: RotatingMode };

/** Quem tem a posição de rodízio (no futebol, o gol) como principal. */
export const countFixed = (config: SportConfig, players: Pick<RatedPlayer, "primaryPositionId">[]) =>
  players.filter((p) => p.primaryPositionId === config.rotatingPositionId).length;

export type Crowd = {
  present: number;
  /** Têm a posição de rodízio como principal. */
  fixed: number;
  /** Jogam nela, como principal ou secundária. */
  able: number;
};

export const crowdOf = (config: SportConfig, players: Pick<RatedPlayer, "primaryPositionId" | "secondaryPositionIds">[]): Crowd => ({
  present: players.length,
  fixed: countFixed(config, players),
  able: config.rotatingPositionId ? players.filter((p) => plays(p, config.rotatingPositionId!)).length : 0,
});

/** Quantos sobram dos times. Negativo: quantos faltam. */
const leftOver = (setup: Setup, present: number, fixed: number) =>
  present - (setup.rotatingMode === "field" ? fixed : 0) - setup.teamCount * setup.playersPerTeam;

/** Modos que fazem sentido com os fixos presentes. */
function modesFor(config: SportConfig, teamCount: number, fixed: number): RotatingMode[] {
  if (!config.rotatingPositionId) return ["team"];
  return [fixed >= teamCount ? "team" : "rotation", ...(fixed >= 2 ? (["field"] as const) : [])];
}

/**
 * De 2 a 4 montagens para os presentes, da melhor para a pior: menos gente de fora e times perto do
 * tamanho comum do campo. A melhor de cada modo vem primeiro na escolha, para as opções serem diferentes.
 */
export function gameOptions(config: SportConfig, field: FieldType, present: number, fixed: number): Setup[] {
  if (present < MIN_TEAMS) return [];
  const all: (Setup & { cost: number })[] = [];
  for (let teamCount = MIN_TEAMS; teamCount <= MAX_TEAMS; teamCount++) {
    for (const rotatingMode of modesFor(config, teamCount, fixed)) {
      const { min, max, usual } = sizeLimits(config, field, rotatingMode);
      for (let playersPerTeam = min; playersPerTeam <= max; playersPerTeam++) {
        const setup = { teamCount, playersPerTeam, rotatingMode };
        const left = leftOver(setup, present, fixed);
        const cost = (left < 0 ? -left * MISSING_WEIGHT : left) + SIZE_WEIGHT * Math.abs(playersPerTeam - usual);
        all.push({ ...setup, cost });
      }
    }
  }
  all.sort((a, b) => a.cost - b.cost);

  const chosen: typeof all = [];
  const take = (limit: number, fits: (o: (typeof all)[number]) => boolean) => {
    for (const option of all) {
      if (chosen.length >= limit) return;
      if (!chosen.includes(option) && fits(option)) chosen.push(option);
    }
  };
  const good = (o: (typeof all)[number]) => leftOver(o, present, fixed) >= 0 && o.cost <= all[0]!.cost + WORSE_LIMIT;
  take(MAX_OPTIONS, (o) => good(o) && !chosen.some((c) => c.rotatingMode === o.rotatingMode));
  take(MAX_OPTIONS, (o) => good(o) && !chosen.some((c) => c.rotatingMode === o.rotatingMode && c.teamCount === o.teamCount));
  take(2, () => true);
  return chosen.sort((a, b) => a.cost - b.cost).map(({ cost: _, ...setup }) => setup);
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const rotatingName = (config: SportConfig) => config.positions.find((p) => p.id === config.rotatingPositionId)?.name ?? "";

export const modeLabels = (config: SportConfig): { id: RotatingMode; label: string }[] => [
  { id: "team", label: `${rotatingName(config)} do time` },
  { id: "field", label: `${rotatingName(config)} fixo no campo` },
  { id: "rotation", label: "Rodízio" },
];

/** Ex.: "20 presentes, 3 goleiros". */
export const describePresent = (config: SportConfig, present: number, fixed: number) =>
  [plural(present, "presente"), ...(config.rotatingPositionId ? [plural(fixed, rotatingName(config).toLowerCase())] : [])].join(", ");

/** Ex.: "3 times de 6 · 2 goleiros fixos no campo · 1 reserva". */
export function describeSetup(config: SportConfig, setup: Setup, { present, fixed, able }: Crowd): string {
  const name = rotatingName(config).toLowerCase();
  const rotating = Math.max(0, setup.teamCount - able);
  const covered = setup.teamCount - rotating;
  const left = leftOver(setup, present, fixed);
  const mode = {
    // O sorteio dá um a cada time enquanto houver. Os outros times revezam.
    team: !rotating ? `${name} do time` : covered ? `${name} em ${plural(covered, "time")}, rodízio em ${rotating}` : "rodízio",
    field: `${plural(fixed, name)} ${fixed === 1 ? "fixo" : "fixos"} no campo`,
    rotation: "rodízio",
  };
  return [
    `${plural(setup.teamCount, "time")} de ${setup.playersPerTeam}`,
    ...(config.rotatingPositionId ? [mode[setup.rotatingMode]] : []),
    ...(left > 0 ? [plural(left, "reserva")] : left < 0 ? [`${left === -1 ? "falta" : "faltam"} ${-left}`] : []),
  ].join(" · ");
}

/** O que não fecha com os presentes. O sorteio funciona mesmo assim, mas não como o modo promete. */
export function setupWarnings(config: SportConfig, setup: Setup, { present, fixed, able }: Crowd): string[] {
  const name = rotatingName(config).toLowerCase();
  const { teamCount, rotatingMode } = setup;
  const warnings: string[] = [];
  const missing = -leftOver(setup, present, fixed);
  if (missing > 0) warnings.push(`${missing === 1 ? "Falta 1 jogador" : `Faltam ${missing} jogadores`} para completar os times.`);
  if (config.rotatingPositionId && rotatingMode === "team" && able < teamCount) {
    const rest = teamCount - able;
    warnings.push(
      able === 0
        ? `Ninguém joga de ${name}: todos os times ficam em rodízio.`
        : `Só ${able} ${able === 1 ? "joga" : "jogam"} de ${name}, para ${teamCount} times: ${rest} ${rest === 1 ? "fica" : "ficam"} em rodízio.`,
    );
  }
  if (config.rotatingPositionId && rotatingMode === "field" && fixed < 2) {
    warnings.push(fixed ? `Só 1 ${name} para ficar fixo no campo.` : `Nenhum ${name} para ficar fixo no campo.`);
  }
  return warnings;
}

/** Fecha com os presentes, sem deixar de fora gente que formaria outro time. */
export const fitsCrowd = (config: SportConfig, field: FieldType, setup: Setup, crowd: Crowd) =>
  !setupWarnings(config, setup, crowd).length && leftOver(setup, crowd.present, crowd.fixed) < sizeLimits(config, field, setup.rotatingMode).min;
