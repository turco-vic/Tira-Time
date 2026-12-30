import assert from "node:assert/strict";
import { test } from "node:test";
import { formationsFor } from "../src/domain/formations.js";
import { blocksFor } from "../src/domain/overall.js";
import { validateSport } from "../src/domain/validateSport.js";
import { football } from "../server/db/seed/football.js";

test("preset de futebol é válido", () => assert.deepEqual(validateSport(football.config), []));

test("há formação cadastrada para cada número de cada campo", () => {
  for (const f of football.config.fieldTypes) {
    for (let n = f.minPlayers; n <= f.maxPlayers; n++) {
      const options = football.config.formations.filter((x) => x.fieldTypeId === f.id && x.playerCount === n);
      assert.ok(options.length >= 1, `${f.id} ${n}`);
      assert.ok(options.every((o) => o.slots.filter((s) => s.positionId === "gol").length === 1));
    }
  }
});

test("society com 8 na linha oferece as formações mais comuns", () => {
  const names = formationsFor(football.config, "society", 8, "field").map((f) => f.name);
  assert.deepEqual(names, ["2-4-2", "4-3-1", "3-3-2", "3-4-1", "3-2-3", "2-3-3", "4-2-2"]);
});

test("cada posição usa os Gerais e mais um bloco: goleiro ou linha", () => {
  const { positions, attributes } = football.config;
  assert.equal(attributes.length, 12);
  for (const p of positions) {
    assert.deepEqual(blocksFor(football.config, [p.id]).map((b) => b.name), ["Gerais", p.id === "gol" ? "Goleiro" : "Linha"], p.id);
  }
  assert.deepEqual(blocksFor(football.config, ["gol", "ca"]).map((b) => b.name), ["Gerais", "Linha", "Goleiro"]);
});

test("validação acusa atributo sem bloco", () => {
  const broken = structuredClone(football.config);
  broken.attributes[0]!.blockId = "outro";
  assert.equal(validateSport(broken).length, 1);
});

test("validação acusa escala de notas errada", () => {
  const broken = structuredClone(football.config);
  broken.ratingScale.initial = 9;
  broken.ratingScale.labels.pop();
  assert.equal(validateSport(broken).length, 2);
});

test("validação acusa pesos que não somam 100", () => {
  const broken = structuredClone(football.config);
  broken.positions[0]!.weights = { ref: 50 };
  assert.equal(validateSport(broken).length, 1);
});
