import assert from "node:assert/strict";
import { test } from "node:test";
import { draw } from "../src/domain/draw/draw.js";
import { chooseFormation, formationsFor, generateFormation, sizeLimits } from "../src/domain/formations.js";
import { isValidResult } from "../src/domain/swap.js";
import type { Formation, SportConfig } from "../src/domain/types.js";
import { validateSport } from "../src/domain/validateSport.js";
import { config, crowd, seeded } from "./helpers.js";

const lineAreas = (f: Formation, sport = config) => {
  const counts = new Map<string, number>();
  for (const s of f.slots.filter((x) => x.positionId !== sport.rotatingPositionId)) {
    const area = sport.positions.find((p) => p.id === s.positionId)!.areaId;
    counts.set(area, (counts.get(area) ?? 0) + 1);
  }
  return [...counts.values()];
};

test("cadastradas vêm primeiro, e a escolhida precisa servir", () => {
  assert.deepEqual(formationsFor(config, "quadra", 5).map((f) => f.name), ["1-2-1", "2-2"]);
  assert.equal(chooseFormation(config, "quadra", 5)!.name, "1-2-1");
  assert.equal(chooseFormation(config, "quadra", 6, "quadra-5-2-2"), undefined);
});

test("com fixos no campo, o time tem só as vagas de linha, dentro dos limites", () => {
  for (const field of config.fieldTypes) {
    const { min, max, usual } = sizeLimits(config, field, "field");
    assert.deepEqual([min, max, usual], [field.minPlayers - 1, field.maxPlayers - 1, field.defaultPlayers - 1]);
    for (let n = min; n <= max; n++) {
      const options = formationsFor(config, field.id, n, "field");
      assert.ok(options.length > 0);
      assert.ok(options.every((f) => f.playerCount === n && f.slots.length === n && f.slots.every((s) => s.positionId !== "gol")));
    }
  }
});

test("sem formação cadastrada, gera uma válida para qualquer número e o sorteio roda", () => {
  const rng = seeded(1);
  for (const field of config.fieldTypes) {
    for (let n = 2; n <= field.maxPlayers + 2; n++) {
      const sparse: SportConfig = { ...config, formations: config.formations.filter((f) => f.playerCount !== n) };
      const [f] = formationsFor(sparse, field.id, n);
      assert.equal(f!.slots.length, n);
      assert.equal(new Set(f!.slots.map((s) => s.id)).size, n);
      assert.equal(f!.slots.filter((s) => s.positionId === "gol").length, 1);
      assert.equal(new Set(f!.slots.map((s) => `${s.x},${s.y}`)).size, n, "ninguém no mesmo ponto");
      assert.deepEqual(validateSport({ ...sparse, formations: [f!] }), []);
      const players = crowd(n * 2, 1, rng);
      const result = draw({ config: sparse, formation: f!, teamCount: 2, mode: "random", players, rng });
      assert.ok(isValidResult(result, f!, 2, players.map((p) => p.id)));
    }
  }
});

test("adiciona e remove de forma equilibrada entre as áreas", () => {
  const only = (id: string): SportConfig => ({ ...config, formations: config.formations.filter((f) => f.id === id) });
  const bigger = generateFormation(only("quadra-5-1-2-1"), "quadra", 9);
  assert.ok(Math.max(...lineAreas(bigger)) - Math.min(...lineAreas(bigger)) <= 1, lineAreas(bigger).join());
  const smaller = generateFormation(only("campo-11-4-3-3"), "campo", 7);
  assert.ok(Math.max(...lineAreas(smaller)) - Math.min(...lineAreas(smaller)) <= 1, lineAreas(smaller).join());
});

test("funciona sem posição de rodízio e até sem nenhuma formação cadastrada", () => {
  const volley: SportConfig = {
    ratingScale: { min: 1, max: 3, initial: 2, labels: ["1", "2", "3"] },
    attributeBlocks: [{ id: "geral", name: "Geral" }],
    attributes: [{ id: "a", name: "A", abbr: "A", blockId: "geral" }],
    areas: [{ id: "fundo", name: "Fundo" }, { id: "rede", name: "Rede" }],
    positions: [
      { id: "lib", name: "Líbero", abbr: "LIB", areaId: "fundo", weights: { a: 100 } },
      { id: "cen", name: "Central", abbr: "CEN", areaId: "rede", weights: { a: 100 } },
    ],
    fieldTypes: [{ id: "q", name: "Quadra", width: 9, height: 9, shapes: [], minPlayers: 2, maxPlayers: 6, defaultPlayers: 6 }],
    formations: [],
  };
  const f = generateFormation(volley, "q", 6);
  assert.equal(f.name, "3-3");
  assert.equal(f.slots.length, 6);
});
