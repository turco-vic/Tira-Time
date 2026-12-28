import assert from "node:assert/strict";
import { test } from "node:test";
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
