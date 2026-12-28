import assert from "node:assert/strict";
import { test } from "node:test";
import { arrange, fitName, LINE, pickHeight, type Measure, type Sizes } from "../src/features/teams/arrange.js";
import { config } from "./helpers.js";

/** Letra de largura fixa, um pouco mais larga que a média da fonte real. */
const measure: Measure = (text, size) => text.length * size * 0.45;
const sizes: Sizes = { circle: 28, name: 14, note: 11, gap: 6 };
const long = ["Thiaguinho dos Santos Nascimento", "Guilherme Vasconcelos", "Zeca Lima", "Wesley Figueiredo de Oliveira", "Canhotinha", "Matheus Albuquerque", "Neto dos Santos Nascimento"];

test("nome sempre inteiro: uma linha, depois duas, e só então letra menor", () => {
  assert.deepEqual(fitName(measure, "Zeca Lima", 200, 14), { lines: ["Zeca Lima"], size: 14 });
  assert.deepEqual(fitName(measure, "Guilherme Vasconcelos", 100, 14), { lines: ["Guilherme", "Vasconcelos"], size: 14 });
  for (const name of [...long, "Christopher"]) {
    for (const max of [30, 60, 90, 150]) {
      const { lines, size } = fitName(measure, name, max, 14);
      assert.equal(lines.join(" "), name);
      assert.ok(lines.length <= 2);
      assert.ok(lines.every((l) => measure(l, size) <= max + 0.01), `${name} em ${max}`);
    }
  }
});

test("nomes longos não encostam em outro jogador, em todas as formações, em 320 e 390px", () => {
  for (const formation of config.formations) {
    const items = formation.slots.map((s, i) => ({ x: s.x, y: s.y, name: long[i % long.length]!, note: i === 0 ? "GOL · rodízio" : "" }));
    for (const w of [320, 390]) {
      for (const flip of [false, true]) {
        const at = (h: number) => arrange(items, { w, h, flip }, sizes, measure);
        const { h } = pickHeight(160, 420, (h) => Math.min(sizes.name * 0.9, at(h).smallest));
        const { spots, smallest } = at(h);
        const where = `${formation.id} ${w} ${flip}`;
        assert.ok(smallest >= 9, `${where}: letra ${smallest}`);
        const boxes = spots.map(({ x, y, label, labelX, item }) => {
          const r = sizes.circle / 2;
          const half = Math.max(...label.lines.map((l) => measure(l, label.size))) / 2;
          const top = y + r + sizes.gap / 4;
          const bottom = top + label.lines.length * label.size * LINE + (item.note ? sizes.note * LINE : 0);
          return [[x - r, y - r, x + r, y + r], [labelX - half, top, labelX + half, bottom]] as const;
        });
        for (const [i, a] of boxes.entries()) {
          for (const [l, t, r, b] of a) assert.ok(l >= 0 && t >= 0 && r <= w && b <= h, `${where}: fora do campo`);
          for (const b of boxes.slice(i + 1)) {
            const hit = a.some((p) => b.some((q) => p[0] < q[2] && q[0] < p[2] && p[1] < q[3] && q[1] < p[3]));
            assert.ok(!hit, `${where}: sobreposição`);
          }
        }
      }
    }
  }
});

test("altura zero não trava o cálculo", () => {
  let calls = 0;
  pickHeight(0, 0, () => ++calls && 0);
  assert.ok(calls < 100);
  assert.equal(pickHeight(100, 200, () => 10).h, 100, "sem ganho, não cresce");
  arrange([{ x: 50, y: 88, name: "Zeca Lima", note: "" }], { w: 0, h: 0, flip: false }, sizes, measure);
});
