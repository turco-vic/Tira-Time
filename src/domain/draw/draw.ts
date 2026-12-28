import { exactOverall, fitFor, plays, rotatingSlot, type Fit } from "../overall.js";
import type { DrawMode, DrawResult, Formation, RatedPlayer, SportConfig } from "../types.js";

// Todos os valores em pontos de overall.
const FIT_PENALTY: Record<Fit, number> = { primary: 0, secondary: 2, sameArea: 8, out: 16 };
/** Cada jogador a mais baixa nisto a média que o time deve ter. */
export const EXTRA_PLAYER_POINTS = 3;
/** Quanto a diferença entre os times pesa contra improvisar jogadores. */
const BALANCE_WEIGHT = 4;
/** Evita que um dos melhores comece na vaga de rodízio, onde não conta na força. */
const ROTATING_WEIGHT = 0.5;

const ROUNDS = 40;
const STEPS = 2500;
const START_TEMPERATURE = 8;
/** Sorteios até este custo acima do melhor são considerados tão bons quanto ele. */
const TIE_MARGIN = 3;

const EMPTY = -1;

export type Rng = () => number;

export type DrawInput = {
  config: SportConfig;
  formation: Formation;
  teamCount: number;
  mode: DrawMode;
  players: RatedPlayer[];
  rng?: Rng;
};

function shuffled<T>(items: readonly T[], rng: Rng): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/**
 * Uma distribuição. `cells` tem as vagas de todos os times em sequência e,
 * no fim, as reservas. Cada célula guarda o índice de um jogador ou EMPTY.
 */
type Layout = { cells: number[]; fixed: boolean[]; sizes: number[] };

export function draw({ config, formation, teamCount, mode, players, rng = Math.random }: DrawInput): DrawResult {
  if (players.length < teamCount) throw new Error("Menos jogadores do que times");

  const slots = formation.slots;
  const slotCount = slots.length;
  const benchStart = teamCount * slotCount;
  const rotating = rotatingSlot(config, formation);
  const rotatingIndex = rotating ? slots.indexOf(rotating) : -1;

  const scores = players.map((p) => slots.map((s) => exactOverall(config, s.positionId, p.ratings)));
  const penalties = players.map((p) => slots.map((s) => FIT_PENALTY[fitFor(config, p, s.positionId)]));
  const best = players.map((p) => exactOverall(config, p.primaryPositionId, p.ratings));

  /** Um fixo por time: primeiro quem tem a posição como principal, depois como secundária. */
  function pickFixed(): number[] {
    if (!rotating) return [];
    const all = players.map((_, i) => i);
    const id = rotating.positionId;
    const primary = all.filter((i) => players[i]!.primaryPositionId === id);
    const secondary = all.filter((i) => players[i]!.primaryPositionId !== id && plays(players[i]!, id));
    return [...shuffled(primary, rng), ...shuffled(secondary, rng)].slice(0, teamCount);
  }

  function deal(): Layout {
    const onField = Math.min(players.length, benchStart);
    const order = shuffled(Array.from({ length: teamCount }, (_, t) => t), rng);
    const sizes = new Array<number>(teamCount).fill(Math.floor(onField / teamCount));
    for (let k = 0; k < onField % teamCount; k++) sizes[order[k]!]!++;

    const fixedPlayers = pickFixed();
    const teamOrder = shuffled(order, rng);
    const fixed = new Array<boolean>(teamCount).fill(false);
    const taken = new Set(fixedPlayers);
    const rest = shuffled(players.map((_, i) => i).filter((i) => !taken.has(i)), rng);

    const cells = new Array<number>(benchStart).fill(EMPTY);
    fixedPlayers.forEach((player, k) => {
      const team = teamOrder[k]!;
      fixed[team] = true;
      cells[team * slotCount + rotatingIndex] = player;
    });
    for (let team = 0; team < teamCount; team++) {
      let left = sizes[team]! - (fixed[team] ? 1 : 0);
      // A vaga de rodízio vem primeiro: nunca fica vazia se o time tem alguém.
      const fillOrder = slots.map((_, s) => s).sort((a, b) => Number(b === rotatingIndex) - Number(a === rotatingIndex));
      for (const s of fillOrder) {
        const cell = team * slotCount + s;
        if (left > 0 && cells[cell] === EMPTY) {
          cells[cell] = rest.pop()!;
          left--;
        }
      }
    }
    cells.push(...rest);
    return { cells, fixed, sizes };
  }

  /** Troca células ao acaso, aceitando pioras cada vez menores (têmpera simulada). */
  function optimize({ cells: start, fixed, sizes }: Layout, crossTeam: boolean) {
    const cells = [...start];
    const minSize = Math.min(...sizes);
    const strength = new Array<number>(teamCount).fill(0);
    const misfit = new Array<number>(teamCount).fill(0);

    function measure(team: number) {
      let sum = 0;
      let count = 0;
      let penalty = 0;
      let weakest = Infinity;
      const offset = team * slotCount;
      const usesRotation = rotatingIndex >= 0 && !fixed[team];
      for (let s = 0; s < slotCount; s++) {
        const player = cells[offset + s]!;
        if (player === EMPTY || (usesRotation && s === rotatingIndex)) continue;
        sum += scores[player]![s]!;
        penalty += penalties[player]![s]!;
        weakest = Math.min(weakest, best[player]!);
        count++;
      }
      if (usesRotation && count) {
        const player = cells[offset + rotatingIndex]!;
        if (player !== EMPTY) penalty += ROTATING_WEIGHT * Math.max(0, best[player]! - weakest);
      }
      strength[team] = (count ? sum / count : 0) + EXTRA_PLAYER_POINTS * (sizes[team]! - minSize);
      misfit[team] = penalty;
    }

    function cost(): number {
      let penalty = 0;
      for (const m of misfit) penalty += m;
      if (!crossTeam) return penalty;
      let max = -Infinity;
      let min = Infinity;
      let sum = 0;
      for (const s of strength) {
        max = Math.max(max, s);
        min = Math.min(min, s);
        sum += s;
      }
      const mean = sum / teamCount;
      let spread = 0; // com 3+ times, também aproxima os do meio
      for (const s of strength) spread += Math.abs(s - mean);
      return penalty + BALANCE_WEIGHT * (max - min) + spread / teamCount;
    }

    const teamOf = (cell: number) => (cell >= benchStart ? teamCount : Math.floor(cell / slotCount));
    const isRotating = (cell: number) => cell < benchStart && cell % slotCount === rotatingIndex;

    function allowed(i: number, j: number): boolean {
      const ti = teamOf(i);
      const tj = teamOf(j);
      const a = cells[i]!;
      const b = cells[j]!;
      if (ti === tj ? ti === teamCount : !crossTeam) return false;
      if (a === EMPTY || b === EMPTY) {
        // Mover para uma vaga vazia não pode mudar o tamanho do time nem esvaziar o rodízio.
        if (a === b || ti !== tj) return false;
        return !isRotating(a === EMPTY ? j : i);
      }
      const lockedI = isRotating(i) && fixed[ti]!;
      const lockedJ = isRotating(j) && fixed[tj]!;
      return lockedI === lockedJ;
    }

    const swap = (i: number, j: number) => {
      const held = cells[i]!;
      cells[i] = cells[j]!;
      cells[j] = held;
      if (teamOf(i) < teamCount) measure(teamOf(i));
      if (teamOf(j) < teamCount && teamOf(j) !== teamOf(i)) measure(teamOf(j));
    };

    for (let t = 0; t < teamCount; t++) measure(t);
    let current = cost();
    let bestCost = current;
    let bestCells = [...cells];
    for (let step = 0; step < STEPS; step++) {
      const i = Math.floor(rng() * cells.length);
      const j = Math.floor(rng() * cells.length);
      if (i === j || !allowed(i, j)) continue;
      swap(i, j);
      const next = cost();
      const temperature = START_TEMPERATURE * (1 - step / STEPS) ** 2;
      if (next <= current || rng() < Math.exp((current - next) / temperature)) {
        current = next;
        if (current < bestCost) {
          bestCost = current;
          bestCells = [...cells];
        }
      } else {
        swap(i, j);
      }
    }
    return { cells: bestCells, cost: bestCost, fixed };
  }

  const balanced = mode === "balanced";
  const single = balanced ? null : deal();
  const results = Array.from({ length: balanced ? ROUNDS : 5 }, () => optimize(single ?? deal(), balanced));
  results.sort((a, b) => a.cost - b.cost);

  // A mesma divisão pode aparecer em várias rodadas. Conta uma vez só, para não viciar a escolha.
  const seen = new Set<string>();
  const candidates = results.filter((r) => {
    if (r.cost > results[0]!.cost + TIE_MARGIN) return false;
    const key = Array.from({ length: teamCount }, (_, t) =>
      r.cells.slice(t * slotCount, (t + 1) * slotCount).filter((p) => p !== EMPTY).sort((a, b) => a - b).join(","),
    ).sort().join("|");
    return seen.has(key) ? false : !!seen.add(key);
  });
  const chosen = candidates[Math.floor(rng() * candidates.length)]!;

  return {
    teams: Array.from({ length: teamCount }, (_, t) => ({
      name: `Time ${t + 1}`,
      lineup: Object.fromEntries(
        slots.map((slot, s) => {
          const player = chosen.cells[t * slotCount + s]!;
          return [slot.id, player === EMPTY ? null : players[player]!.id];
        }),
      ),
      rotating: rotatingIndex >= 0 && !chosen.fixed[t],
    })),
    reserves: chosen.cells.slice(benchStart).map((p) => players[p]!.id),
  };
}
