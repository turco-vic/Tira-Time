import type { DrawTeam, Formation, RatedPlayer, Ratings, Slot, SportConfig } from "./types.js";

/** Overall de quem tem a nota mínima, ou a máxima, em tudo. */
const LOWEST = 20;
const HIGHEST = 99;

/** Overall sem arredondar: média ponderada das notas, levada da escala do esporte para 20 a 99. */
export function exactOverall(config: SportConfig, positionId: string, ratings: Ratings): number {
  const position = config.positions.find((p) => p.id === positionId);
  if (!position) throw new Error(`Posição inexistente: ${positionId}`);
  const { min, max, initial } = config.ratingScale;
  let total = 0; // sem nota: atributo criado depois do cadastro do jogador
  for (const [attributeId, weight] of Object.entries(position.weights)) {
    total += (ratings[attributeId] ?? initial) * weight;
  }
  return LOWEST + ((total / 100 - min) / (max - min)) * (HIGHEST - LOWEST);
}

/** Overall como aparece na tela. */
export function overall(config: SportConfig, positionId: string, ratings: Ratings): number {
  return Math.round(exactOverall(config, positionId, ratings));
}

/** Blocos de atributos usados por alguma das posições. */
export function blocksFor(config: SportConfig, positionIds: string[]) {
  const used = new Set(
    config.positions
      .filter((p) => positionIds.includes(p.id))
      .flatMap((p) => Object.keys(p.weights))
      .map((id) => config.attributes.find((a) => a.id === id)?.blockId),
  );
  return config.attributeBlocks.filter((b) => used.has(b.id));
}

type Rated = Pick<RatedPlayer, "ratings" | "unknown" | "primaryPositionId" | "secondaryPositionIds">;

/** Média de cada atributo entre quem tem notas e joga numa posição que usa o bloco dele. */
export function averageRatings(config: SportConfig, players: Rated[]): Ratings {
  const known = players
    .filter((p) => !p.unknown)
    .map((p) => ({ ratings: p.ratings, blocks: blocksFor(config, [p.primaryPositionId, ...p.secondaryPositionIds]).map((b) => b.id) }));
  return Object.fromEntries(
    config.attributes.map((a) => {
      const values = known.filter((p) => p.blocks.includes(a.blockId)).map((p) => p.ratings[a.id] ?? config.ratingScale.initial);
      return [a.id, values.length ? values.reduce((sum, v) => sum + v, 0) / values.length : config.ratingScale.initial];
    }),
  );
}

/** O que aparece no lugar do overall. */
export const shownOverall = (player: Pick<RatedPlayer, "unknown">, value: number | null) => (player.unknown ? "?" : value);

export type Fit = "primary" | "secondary" | "sameArea" | "out";

export function fitFor(
  config: SportConfig,
  player: Pick<RatedPlayer, "primaryPositionId" | "secondaryPositionIds">,
  positionId: string,
): Fit {
  if (player.primaryPositionId === positionId) return "primary";
  if (player.secondaryPositionIds.includes(positionId)) return "secondary";
  const areaOf = (id: string) => config.positions.find((p) => p.id === id)?.areaId;
  const area = areaOf(positionId);
  const played = [player.primaryPositionId, ...player.secondaryPositionIds];
  return played.some((id) => areaOf(id) === area) ? "sameArea" : "out";
}

/** Joga na posição, como principal ou secundária. */
export const plays = (
  player: Pick<RatedPlayer, "primaryPositionId" | "secondaryPositionIds">,
  positionId: string,
) => player.primaryPositionId === positionId || player.secondaryPositionIds.includes(positionId);

export const slotLabel = (config: SportConfig, slot: Slot) =>
  slot.label ?? config.positions.find((p) => p.id === slot.positionId)?.abbr ?? "";

/** Título para quem joga na posição de rodízio, no plural. */
export const groupTitle = (config: SportConfig) => `${config.positions.find((p) => p.id === config.rotatingPositionId)?.name ?? ""}s`;

export const rotatingSlot = (config: SportConfig, formation: Formation) =>
  formation.slots.find((s) => s.positionId === config.rotatingPositionId);

export type SlotView = {
  slot: Slot;
  label: string;
  player: RatedPlayer | null;
  overall: number | null;
  /** Está improvisado. Nunca vale para quem está no rodízio. */
  outOfPosition: boolean;
  /** Ocupa a vaga de rodízio e não conta na força do time. */
  rotating: boolean;
};

export type TeamView = { name: string; shirt: string | null; overall: number; slots: SlotView[] };

/** Tudo que a tela precisa para desenhar um time. */
export function viewTeam(
  config: SportConfig,
  formation: Formation,
  team: DrawTeam,
  players: ReadonlyMap<string, RatedPlayer>,
): TeamView {
  const rotatingId = team.rotating ? rotatingSlot(config, formation)?.id : undefined;
  let sum = 0;
  let count = 0;
  const slots = formation.slots.map((slot): SlotView => {
    const player = players.get(team.lineup[slot.id] ?? "") ?? null;
    const rotating = slot.id === rotatingId;
    const exact = player ? exactOverall(config, slot.positionId, player.ratings) : null;
    if (exact !== null && !rotating) {
      sum += exact;
      count++;
    }
    return {
      slot,
      label: slotLabel(config, slot),
      player,
      overall: exact === null ? null : Math.round(exact),
      outOfPosition: !!player && !rotating && !plays(player, slot.positionId),
      rotating,
    };
  });
  return { name: team.name, shirt: team.shirt ?? null, overall: count ? Math.round(sum / count) : 0, slots };
}
