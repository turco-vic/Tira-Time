import assert from "node:assert/strict";
import { test } from "node:test";
import { draw } from "../src/domain/draw/draw.js";
import { formationsFor } from "../src/domain/formations.js";
import { averageRatings, exactOverall, overall, viewTeam } from "../src/domain/overall.js";
import { isValidResult } from "../src/domain/swap.js";
import type { DrawResult, Formation, RatedPlayer, SportConfig } from "../src/domain/types.js";
import { byId, config, crowd, formation, player, seeded } from "./helpers.js";

/** Média exata de quem conta em cada time. */
const means = (result: DrawResult, f: Formation, players: RatedPlayer[], sport = config) =>
  result.teams.map((team) => {
    const counted = viewTeam(sport, f, team, byId(players)).slots.filter((s) => s.player && !s.rotating);
    return counted.reduce((sum, s) => sum + exactOverall(sport, s.slot.positionId, s.player!.ratings), 0) / counted.length;
  });
const gap = (values: number[]) => Math.max(...values) - Math.min(...values);
const size = (team: DrawResult["teams"][number]) => Object.values(team.lineup).filter(Boolean).length;

test("overall: nota 1 vira 20, 3 vira 60 e 5 vira 99", () => {
  assert.deepEqual([1, 3, 5].map((r) => overall(config, "mc", player("x", "mc", [], r).ratings)), [20, 60, 99]);
});

test("ninguém some nem se repete, em qualquer combinação", () => {
  const rng = seeded(1);
  for (const f of config.formations) {
    const isDefault = config.fieldTypes.some((t) => t.id === f.fieldTypeId && t.defaultPlayers === f.playerCount);
    for (const teamCount of isDefault ? [2, 3, 4] : [2]) {
      if (!isDefault && f.playerCount > 9) continue;
      for (const delta of [-3, -1, 0, 1, 5]) {
        for (const mode of ["balanced", "random"] as const) {
          const players = crowd(f.slots.length * teamCount + delta, Math.floor(rng() * 4), rng);
          const result = draw({ config, formation: f, teamCount, mode, players, rng });
          assert.ok(isValidResult(result, f, teamCount, players.map((p) => p.id)));
          assert.equal(result.reserves.length, Math.max(0, delta));
          assert.ok(gap(result.teams.map(size)) <= 1, "tamanhos diferem no máximo em 1");
        }
      }
    }
  }
});

test("equilibrado fica muito mais parelho que o aleatório", () => {
  const f = formation("society-7-2-3-1");
  const gaps = { balanced: [] as number[], random: [] as number[] };
  for (let seed = 0; seed < 40; seed++) {
    const rng = seeded(seed);
    const players = crowd(14, 2, rng);
    for (const mode of ["balanced", "random"] as const) {
      gaps[mode].push(gap(means(draw({ config, formation: f, teamCount: 2, mode, players, rng }), f, players)));
    }
  }
  const avg = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
  console.log(`diferença média: equilibrado ${avg(gaps.balanced).toFixed(2)} (pior ${Math.max(...gaps.balanced).toFixed(2)}), aleatório ${avg(gaps.random).toFixed(2)}`);
  assert.ok(avg(gaps.balanced) < 1.5);
  assert.ok(Math.max(...gaps.balanced) < 4);
  assert.ok(avg(gaps.balanced) < avg(gaps.random) / 3);
});

test("equilibrado respeita as posições quando elas fecham", () => {
  const f = formation("society-7-2-3-1");
  const players = f.slots.flatMap((s) => [0, 1].map((n) => player(`${s.id}${n}`, s.positionId, [], 3 + n)));
  const result = draw({ config, formation: f, teamCount: 2, mode: "balanced", players, rng: seeded(3) });
  const views = result.teams.map((t) => viewTeam(config, f, t, byId(players)));
  assert.ok(views.every((v) => v.slots.every((s) => !s.outOfPosition)));
});

test("aleatório também organiza as posições dentro do time", () => {
  const f = formation("quadra-5-1-2-1");
  // Qualquer divisão tem encaixe perfeito: cada um joga em todas as posições de linha.
  const line = ["vol", "lat", "ca"];
  const players = Array.from({ length: 8 }, (_, i) => player(`l${i}`, line[i % 3]!, line)).concat(player("g1", "gol"), player("g2", "gol"));
  const result = draw({ config, formation: f, teamCount: 2, mode: "random", players, rng: seeded(4) });
  assert.ok(result.teams.every((t) => viewTeam(config, f, t, byId(players)).slots.every((s) => !s.outOfPosition)));
});

test("sorteios repetidos variam", () => {
  const players = crowd(14, 2, seeded(5));
  const rng = seeded(6);
  const splits = new Set(
    Array.from({ length: 20 }, () => {
      const r = draw({ config, formation: formation("society-7-2-3-1"), teamCount: 2, mode: "balanced", players, rng });
      return r.teams.map((t) => Object.values(t.lineup).sort().join()).sort().join("|");
    }),
  );
  console.log(`${splits.size} divisões diferentes em 20 sorteios`);
  assert.ok(splits.size >= 5);
});

for (const mode of ["balanced", "random"] as const) {
  const f = formation("society-6-2-2-1");
  const goalies = (players: RatedPlayer[], seed: number) =>
    draw({ config, formation: f, teamCount: 2, mode, players, rng: seeded(seed) }).teams.map((t) => ({ id: t.lineup.gol, rotating: t.rotating }));

  test(`goleiro (${mode}): principal > secundária > rodízio`, () => {
    for (let seed = 0; seed < 15; seed++) {
      const line = Array.from({ length: 10 }, (_, i) => player(`l${i}`, "zag", ["lat", "ca"]));
      const main = [player("g1", "gol"), player("g2", "gol")];
      const second = [player("s1", "ca", ["gol"], 5), player("s2", "zag", ["gol"], 5)];

      const two = goalies([...second, ...line.slice(2), ...main], seed);
      assert.deepEqual(two.map((g) => g.id).sort(), ["g1", "g2"]);

      const mixed = goalies([main[0]!, second[0]!, ...line], seed);
      assert.deepEqual(mixed.map((g) => g.id).sort(), ["g1", "s1"]);
      assert.ok(mixed.every((g) => !g.rotating));

      const one = goalies([main[0]!, ...line, player("l10", "ca")], seed);
      assert.equal(one.filter((g) => g.rotating).length, 1);
      assert.equal(one.find((g) => !g.rotating)!.id, "g1");
      assert.ok(one.every((g) => g.id), "a vaga de rodízio é ocupada");

      assert.ok(goalies([...line, player("l10", "ca"), player("l11", "ca")], seed).every((g) => g.rotating));
    }
  });
}

test("fixos no campo ficam fora dos times, e os times são só de linha", () => {
  const f = formationsFor(config, "society", 6, "field")[0]!;
  for (const mode of ["balanced", "random"] as const) {
    const players = crowd(21, 2, seeded(11));
    const result = draw({ config, formation: f, teamCount: 3, mode, rotatingMode: "field", players, rng: seeded(12) });
    assert.deepEqual(result.fixed, ["p0", "p1"]);
    assert.ok(result.teams.every((t) => size(t) === 6 && !t.rotating));
    assert.equal(result.reserves.length, 1);
    assert.ok(isValidResult(result, f, 3, players.map((p) => p.id)));
  }
});

test("em rodízio, todos os times revezam mesmo com goleiros presentes", () => {
  const players = crowd(12, 2, seeded(13));
  const result = draw({ config, formation: formation("society-6-2-2-1"), teamCount: 2, mode: "balanced", rotatingMode: "rotation", players, rng: seeded(14) });
  assert.ok(result.teams.every((t) => t.rotating && t.lineup.gol));
  assert.equal(result.fixed, undefined);
});

test("sem notas: no máximo um por time quando dá, e o mais espalhado possível quando não dá", () => {
  const f = formation("society-6-2-2-1");
  for (const mode of ["balanced", "random"] as const) {
    for (let seed = 0; seed < 12; seed++) {
      for (const [total, unknowns, most] of [[18, 3, 1], [18, 2, 1], [20, 5, 2], [24, 3, 1], [18, 5, 2], [18, 7, 3]] as const) {
        const rng = seeded(seed * 100 + total + unknowns);
        // Os primeiros são goleiros: também valem os fixos sem notas.
        const players = crowd(total, 2, rng).map((p, i) => ({ ...p, unknown: i < unknowns }));
        const result = draw({ config, formation: f, teamCount: 3, mode, players, rng });
        const counts = result.teams.map((t) => Object.values(t.lineup).filter((id) => players.find((p) => p.id === id)?.unknown).length);
        assert.ok(Math.max(...counts) <= most, `${mode} ${total}/${unknowns}: ${counts}`);
        assert.equal(counts.reduce((a, b) => a + b), unknowns, "ninguém sem notas fica na reserva");
      }
    }
  }
});

test("média do grupo: só de quem tem notas e usa o bloco", () => {
  const players = [player("a", "ca", [], 5), player("b", "zag", [], 2), player("g", "gol", [], 1), { ...player("x", "ca"), ratings: {}, unknown: true }];
  const average = averageRatings(config, players);
  assert.equal(average.fin, 3.5, "goleiro não entra na média de linha");
  assert.equal(average.ref, 1, "linha não entra na média de goleiro");
  assert.equal(average.vel, 8 / 3);
  assert.equal(averageRatings(config, []).fin, 3);
});

test("craque não começa no gol do rodízio", () => {
  const f = formation("society-6-2-2-1");
  for (let seed = 0; seed < 20; seed++) {
    const line = ["zag", "zag", "lat", "lat", "ca", "mc"].flatMap((p, i) => [0, 1].map((n) => player(`${i}${n}`, p, ["zag", "lat", "ca"], i === 4 ? 5 : 3)));
    const result = draw({ config, formation: f, teamCount: 2, mode: "balanced", players: line, rng: seeded(seed) });
    assert.ok(result.teams.every((t) => !["40", "41"].includes(t.lineup.gol!)));
  }
});

test("time com um jogador a mais fica com média um pouco menor", () => {
  const f = formation("society-7-2-3-1");
  const diffs: number[] = [];
  for (let seed = 0; seed < 30; seed++) {
    const rng = seeded(seed + 100);
    const players = crowd(13, 2, rng);
    const result = draw({ config, formation: f, teamCount: 2, mode: "balanced", players, rng });
    const [a, b] = means(result, f, players);
    diffs.push(size(result.teams[0]!) > size(result.teams[1]!) ? b! - a! : a! - b!);
  }
  const avg = diffs.reduce((x, y) => x + y, 0) / diffs.length;
  console.log(`com um a menos, a média fica ${avg.toFixed(2)} pontos acima`);
  assert.ok(avg > 2 && avg < 4);
  assert.ok(diffs.every((d) => d > 0));
});

test("11 contra 11 com 4 times termina rápido", () => {
  const players = crowd(50, 4, seeded(9));
  const start = performance.now();
  draw({ config, formation: formation("campo-11-4-3-3"), teamCount: 4, mode: "balanced", players, rng: seeded(9) });
  const ms = performance.now() - start;
  console.log(`${ms.toFixed(0)} ms`);
  assert.ok(ms < 1500);
});

test("outro esporte, sem posição de rodízio, funciona sem mudar código", () => {
  const volley: SportConfig = {
    ratingScale: { min: 0, max: 10, initial: 5, labels: Array.from({ length: 11 }, (_, i) => String(i)) },
    attributeBlocks: [{ id: "geral", name: "Geral" }],
    attributes: [{ id: "saque", name: "Saque", abbr: "SAQ", blockId: "geral" }, { id: "bloq", name: "Bloqueio", abbr: "BLO", blockId: "geral" }],
    areas: [{ id: "rede", name: "Rede" }, { id: "fundo", name: "Fundo" }],
    positions: [
      { id: "lev", name: "Levantador", abbr: "LEV", areaId: "fundo", weights: { saque: 100 } },
      { id: "cen", name: "Central", abbr: "CEN", areaId: "rede", weights: { bloq: 80, saque: 20 } },
    ],
    fieldTypes: [{ id: "q", name: "Quadra", width: 9, height: 9, shapes: [], minPlayers: 2, maxPlayers: 6, defaultPlayers: 3 }],
    formations: [{ id: "v3", name: "Trio", fieldTypeId: "q", playerCount: 3, slots: [
      { id: "a", positionId: "lev", x: 50, y: 80 }, { id: "b", positionId: "cen", x: 30, y: 20 }, { id: "c", positionId: "cen", x: 70, y: 20 },
    ] }],
  };
  assert.deepEqual([0, 10].map((r) => overall(volley, "cen", player("x", "cen", [], r, volley).ratings)), [20, 99]);
  const players = Array.from({ length: 7 }, (_, i) => player(`v${i}`, i % 3 ? "cen" : "lev", [], 3 + i, volley));
  const result = draw({ config: volley, formation: volley.formations[0]!, teamCount: 2, mode: "balanced", players, rng: seeded(1) });
  assert.equal(result.reserves.length, 1);
  assert.ok(result.teams.every((t) => !t.rotating && size(t) === 3));
});
