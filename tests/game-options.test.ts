import assert from "node:assert/strict";
import { test } from "node:test";
import { formationsFor, sizeLimits } from "../src/domain/formations.js";
import { countFixed, describePresent, describeSetup, gameOptions } from "../src/domain/gameOptions.js";
import { config, player } from "./helpers.js";

const lines = (fieldId: string, present: number, fixed: number, sport = config) =>
  gameOptions(sport, sport.fieldTypes.find((f) => f.id === fieldId)!, present, fixed).map((o) => describeSetup(sport, o, present, fixed));

test("opções em uma linha, da melhor para a pior", () => {
  assert.deepEqual(lines("society", 20, 2), [
    "3 times de 6 · 2 goleiros fixos no campo",
    "4 times de 5 · rodízio",
    "3 times de 6 · rodízio · 2 reservas",
    "2 times de 9 · goleiro do time · 2 reservas",
  ]);
  assert.deepEqual(lines("campo", 22, 2), ["2 times de 11 · goleiro do time", "2 times de 10 · 2 goleiros fixos no campo"]);
  assert.ok(lines("quadra", 18, 0).includes("4 times de 4 · rodízio · 2 reservas"));
  assert.equal(lines("quadra", 7, 1)[0], "2 times de 4 · rodízio · falta 1", "faltando gente, mostra quantos");
});

test("de 2 a 4 opções diferentes, dentro dos limites e com goleiros que bastam", () => {
  for (const field of config.fieldTypes) {
    for (let present = 4; present <= 60; present++) {
      for (let fixed = 0; fixed <= Math.min(present, 9); fixed++) {
        const options = gameOptions(config, field, present, fixed);
        assert.ok(options.length >= 2 && options.length <= 4, `${field.id} ${present} ${fixed}: ${options.length}`);
        assert.equal(new Set(options.map((o) => JSON.stringify(o))).size, options.length);
        for (const o of options) {
          const { min, max } = sizeLimits(config, field, o.rotatingMode);
          assert.ok(o.playersPerTeam >= min && o.playersPerTeam <= max && o.teamCount >= 2 && o.teamCount <= 8);
          assert.ok(o.rotatingMode !== "team" || fixed >= o.teamCount);
          assert.ok(o.rotatingMode !== "field" || fixed >= 2);
          assert.ok(formationsFor(config, field.id, o.playersPerTeam, o.rotatingMode).length > 0);
        }
      }
    }
  }
});

test("esporte sem posição de rodízio não fala dela", () => {
  const { rotatingPositionId: _, ...sport } = config;
  assert.ok(lines("society", 20, 0, sport).every((l) => /^\d times de \d( · \d+ reservas?)?$/.test(l)), lines("society", 20, 0, sport).join());
  assert.equal(describePresent(sport, 20, 0), "20 presentes");
  assert.equal(describePresent(config, 20, 1), "20 presentes, 1 goleiro");
});

test("goleiro fixo é quem tem o gol como principal", () => {
  assert.equal(countFixed(config, [player("a", "gol"), player("b", "zag", ["gol"]), player("c", "ca")]), 1);
});
