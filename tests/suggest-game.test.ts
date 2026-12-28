import assert from "node:assert/strict";
import { test } from "node:test";
import { formationsFor } from "../src/domain/formations.js";
import { countFixed, describeSetup, suggestSetup } from "../src/domain/suggestGame.js";
import { config, player } from "./helpers.js";

const field = (id: string) => config.fieldTypes.find((f) => f.id === id)!;
const line = (fieldId: string, present: number, fixed: number) =>
  describeSetup(config, present, fixed, suggestSetup(field(fieldId), present, fixed));

test("sugestão mostra a conta em uma linha", () => {
  assert.equal(line("society", 20, 3), "20 presentes, 3 goleiros: 3 times de 6, 2 reservas");
  assert.equal(line("society", 14, 2), "14 presentes, 2 goleiros: 2 times de 7");
  assert.equal(line("society", 14, 0), "14 presentes, 0 goleiros: 2 times de 7");
  assert.equal(line("society", 20, 1), "20 presentes, 1 goleiro: 3 times de 6, 2 reservas");
  assert.equal(line("society", 14, 3), "14 presentes, 3 goleiros: 2 times de 7", "goleiros demais não criam times pequenos");
  assert.equal(line("society", 28, 2), "28 presentes, 2 goleiros: 3 times de 9, 1 reserva", "reservas demais viram outro time");
  assert.equal(line("quadra", 7, 1), "7 presentes, 1 goleiro: 2 times de 4, falta 1");
  assert.equal(line("campo", 22, 2), "22 presentes, 2 goleiros: 2 times de 11");
});

test("sugestão sempre respeita os limites do campo e tem formação", () => {
  for (const f of config.fieldTypes) {
    for (let present = 0; present <= 60; present++) {
      for (let fixed = 0; fixed <= Math.min(present, 9); fixed++) {
        const { teamCount, playersPerTeam } = suggestSetup(f, present, fixed);
        assert.ok(teamCount >= 2 && teamCount <= 8);
        assert.ok(playersPerTeam >= f.minPlayers && playersPerTeam <= f.maxPlayers);
        assert.ok(present < 2 * f.minPlayers || teamCount * playersPerTeam <= present, `${f.id} ${present} ${fixed}`);
        assert.ok(formationsFor(config, f.id, playersPerTeam).length > 0);
      }
    }
  }
});

test("goleiro fixo é quem tem o gol como principal", () => {
  assert.equal(countFixed(config, [player("a", "gol"), player("b", "zag", ["gol"]), player("c", "ca")]), 1);
});
