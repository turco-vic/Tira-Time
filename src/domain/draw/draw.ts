import { exactOverall, fitFor, plays, rotatingSlot, type Fit } from "../overall.js";
import type { DrawMode, DrawResult, Formation, RatedPlayer, RotatingMode, SportConfig } from "../types.js";

// Todos os valores em pontos de overall.
const FIT_PENALTY: Record<Fit, number> = { primary: 0, secondary: 2, sameArea: 8, out: 16 };
/** Cada jogador a mais baixa nisto a média que o time deve ter. */
export const EXTRA_PLAYER_POINTS = 3;
/** Quanto a diferença entre os times pesa contra improvisar jogadores. */
const BALANCE_WEIGHT = 4;
/** Evita que um dos melhores comece na vaga de rodízio, onde não conta na força. */
const ROTATING_WEIGHT = 0.5;

/** Dois sem notas no mesmo time só quando não há outro jeito: pesa mais que tudo. */
const UNKNOWN_PAIR_WEIGHT = 1000;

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
  rotatingMode?: RotatingMode;
  players: RatedPlayer[];
  rng?: Rng;
};

export function shuffled<T>(items: readonly T[], rng: Rng): T[] {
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

export function draw(input: DrawInput): DrawResult {
  if (input.rotatingMode !== "field") return drawTeams(input);
  const isFixed = (p: RatedPlayer) => p.primaryPositionId === input.config.rotatingPositionId;
  const result = drawTeams({ ...input, players: input.players.filter((p) => !isFixed(p)) });
  return { ...result, fixed: input.players.filter(isFixed).map((p) => p.id) };
}

function drawTeams({ config, formation, teamCount, mode, rotatingMode, players, rng = Math.random }: DrawInput): DrawResult {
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
    if (!rotating || rotatingMode === "rotation") return [];
    const all = players.map((_, i) => i);
    const id = rotating.positionId;
    const primary = all.filter((i) => players[i]!.primaryPositionId === id);
    const secondary = all.filter((i) => players[i]!.primaryPositionId !== id && plays(players[i]!, id));
    return [...shuffled(primary, rng), ...shuffled(secondary, rng)].slice(0, teamCount);
  }

  const isUnknown = (i: number) => players[i]!.unknown;

  /**
   * Divide quem sobrou entre os times e, na última lista, as reservas.
   * Quem não tem notas joga, no lugar de um reserva se preciso, e vai para o time com menos gente assim.
   */
  function spread(rest: number[], sizes: number[], fixedPlayers: number[], teamOrder: number[]): number[][] {
    const room = [...sizes];
    const unknowns = new Array<number>(teamCount).fill(0);
    fixedPlayers.forEach((player, k) => {
      room[teamOrder[k]!]!--;
      if (isUnknown(player)) unknowns[teamOrder[k]!]!++;
    });
    const seats = room.reduce((sum, r) => sum + r, 0);
    const playing = rest.slice(0, seats);
    const bench = rest.slice(seats);
    bench.forEach((player, b) => {
      const out = isUnknown(player) ? playing.findIndex((i) => !isUnknown(i)) : -1;
      if (out >= 0) [playing[out], bench[b]] = [player, playing[out]!];
    });
    const members = Array.from({ length: teamCount }, (): number[] => []);
    for (const player of [...playing.filter(isUnknown), ...playing.filter((i) => !isUnknown(i))]) {
      const open = teamOrder.filter((t) => room[t]! > 0);
      const team = isUnknown(player) ? open.reduce((least, t) => (unknowns[t]! < unknowns[least]! ? t : least)) : open[0]!;
      members[team]!.push(player);
      room[team]!--;
      if (isUnknown(player)) unknowns[team]!++;
    }
    return [...members.map((m) => shuffled(m, rng)), bench];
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
    const members = spread(rest, sizes, fixedPlayers, teamOrder);
    fixedPlayers.forEach((player, k) => {
      const team = teamOrder[k]!;
      fixed[team] = true;
      cells[team * slotCount + rotatingIndex] = player;
    });
    for (let team = 0; team < teamCount; team++) {
      // A vaga de rodízio vem primeiro: nunca fica vazia se o time tem alguém.
      const fillOrder = slots.map((_, s) => s).sort((a, b) => Number(b === rotatingIndex) - Number(a === rotatingIndex));
      for (const s of fillOrder) {
        const cell = team * slotCount + s;
        if (cells[cell] === EMPTY) cells[cell] = members[team]!.pop() ?? EMPTY;
      }
    }
    cells.push(...members[teamCount]!);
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
      let unknowns = 0;
      const offset = team * slotCount;
      const usesRotation = rotatingIndex >= 0 && !fixed[team];
      for (let s = 0; s < slotCount; s++) {
        const player = cells[offset + s]!;
        if (player !== EMPTY && isUnknown(player)) unknowns++;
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
      misfit[team] = penalty + (UNKNOWN_PAIR_WEIGHT * unknowns * (unknowns - 1)) / 2;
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
      // Quem não tem notas não vai para a reserva para aliviar o time.
      if ((ti === teamCount || tj === teamCount) && isUnknown(a) !== isUnknown(b)) return false;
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
