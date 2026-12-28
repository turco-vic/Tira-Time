import assert from "node:assert/strict";
import { test } from "node:test";
import { draw } from "../src/domain/draw/draw.js";
import { formationsFor, sizeLimits } from "../src/domain/formations.js";
import { countFixed, crowdOf, describePresent, describeSetup, fitsCrowd, gameOptions, setupWarnings } from "../src/domain/gameOptions.js";
import { config, player } from "./helpers.js";

const lines = (fieldId: string, present: number, fixed: number, sport = config) =>
  gameOptions(sport, sport.fieldTypes.find((f) => f.id === fieldId)!, present, fixed).map((o) => describeSetup(sport, o, { present, fixed, able: fixed }));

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

test("o resumo diz o que o sorteio faz, e avisa quando o modo não fecha", () => {
  const society = config.fieldTypes.find((f) => f.id === "society")!;
  const setup = { teamCount: 3, playersPerTeam: 6, rotatingMode: "team" as const };
  const crowd = { present: 20, fixed: 2, able: 2 };
  assert.equal(describeSetup(config, setup, crowd), "3 times de 6 · goleiro em 2 times, rodízio em 1 · 2 reservas");
  assert.deepEqual(setupWarnings(config, setup, crowd), ["Só 2 jogam de goleiro, para 3 times: 1 fica em rodízio."]);
  assert.deepEqual(setupWarnings(config, setup, { ...crowd, able: 3 }), [], "quem joga no gol como secundária também conta");
  assert.equal(describeSetup(config, setup, { present: 18, fixed: 0, able: 0 }), "3 times de 6 · rodízio");
  assert.deepEqual(setupWarnings(config, { ...setup, rotatingMode: "field" }, { present: 17, fixed: 1, able: 1 }), [
    "Faltam 2 jogadores para completar os times.",
    "Só 1 goleiro para ficar fixo no campo.",
  ]);
  assert.equal(fitsCrowd(config, society, setup, crowd), false);
  assert.equal(fitsCrowd(config, society, { ...setup, rotatingMode: "rotation" }, crowd), true);
  assert.equal(fitsCrowd(config, society, { ...setup, teamCount: 2, rotatingMode: "rotation" }, crowd), false, "sobra gente para outro time");
});

test("o resumo bate com o sorteio para qualquer número de goleiros", () => {
  const f = config.formations.find((x) => x.id === "society-6-2-2-1")!;
  for (let keepers = 0; keepers <= 4; keepers++) {
    const players = Array.from({ length: 18 }, (_, i) => player(`p${i}`, i < keepers ? "gol" : "zag", i === 17 ? ["gol"] : []));
    const crowd = crowdOf(config, players);
    const { teams } = draw({ config, formation: f, teamCount: 3, mode: "random", rotatingMode: "team", players });
    const rotating = teams.filter((t) => t.rotating).length;
    assert.equal(rotating, Math.max(0, 3 - crowd.able));
    assert.equal(setupWarnings(config, { teamCount: 3, playersPerTeam: 6, rotatingMode: "team" }, crowd).length, rotating ? 1 : 0);
  }
});

test("goleiro fixo é quem tem o gol como principal", () => {
  assert.equal(countFixed(config, [player("a", "gol"), player("b", "zag", ["gol"]), player("c", "ca")]), 1);
});
