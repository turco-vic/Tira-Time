import { depthOf } from "./depth";

// Onde fica cada jogador no campo e como o nome dele cabe. Usado na tela e na imagem.

/** Largura do texto na letra dos nomes. */
export type Measure = (text: string, size: number) => number;
export type FittedName = { lines: string[]; size: number };

/** Altura da linha, em relação à letra. */
export const LINE = 1.1;

/** Divide em duas linhas o mais iguais possível, sem partir palavras. */
function halves(measure: Measure, text: string): string[] {
  const words = text.trim().split(/\s+/);
  const longest = (lines: string[]) => Math.max(...lines.map((l) => measure(l, 100)));
  const splits = words.slice(1).map((_, i) => [words.slice(0, i + 1).join(" "), words.slice(i + 1).join(" ")]);
  return splits.sort((a, b) => longest(a) - longest(b))[0] ?? [text];
}

/**
 * O nome sempre inteiro: numa linha, com a letra até 10% menor; senão em duas; e só então a letra diminui mais.
 * Nunca corta nem abrevia.
 */
export function fitName(measure: Measure, name: string, max: number, size: number, maxLines = 2): FittedName {
  const sized = (lines: string[]) => Math.max(size * 0.1, Math.min(size, (size * max) / Math.max(...lines.map((l) => measure(l, size)))));
  const single = sized([name]);
  if (maxLines === 1 || single >= size * 0.9) return { lines: [name], size: single };
  const lines = halves(measure, name);
  return { lines, size: sized(lines) };
}

export type Sizes = { circle: number; name: number; note: number; gap: number };
export type Placed = { x: number; y: number; name: string; note: string };
/** `x` e `y`: centro do círculo. `labelX`: centro do nome, que perto da lateral vai um pouco para dentro. */
export type Spot<T> = { item: T; x: number; y: number; label: FittedName; labelX: number };

/**
 * Um time num retângulo, do ataque (em cima) ao próprio gol. `flip`: de cabeça para baixo.
 * O nome fica sempre embaixo do círculo.
 */
export function arrange<T extends Placed>(items: T[], { w, h, flip }: { w: number; h: number; flip: boolean }, sizes: Sizes, measure: Measure) {
  const { circle, name, note, gap } = sizes;
  const depth = depthOf(items);
  /** Linhas de cada nome. Só aumenta: quem precisou de duas deixa menos lugar para os vizinhos, e tudo é medido de novo. */
  const lines = items.map(() => 1);

  for (;;) {
    const textHeight = (i: number) => gap / 4 + lines[i]! * name * LINE + (items[i]!.note ? note * LINE : 0);
    const first = gap + circle / 2;
    const last = h - gap - circle / 2 - Math.max(...items.map((_, i) => textHeight(i)));
    const centers = items.map((item) => ({
      x: ((flip ? 100 - item.x : item.x) / 100) * w,
      y: first + (flip ? 1 - depth(item.y) : depth(item.y)) * (last - first),
    }));
    let crossed = last < first;
    const spots = items.map((item, i): Spot<T> => {
      const { x, y } = centers[i]!;
      // O nome vai até a beira do campo, o círculo de alguém ou metade do caminho até outro nome.
      let left = gap / 2;
      let right = w - gap / 2;
      const block = (other: number, reach: number) => {
        if (other <= x) left = Math.max(left, other + reach);
        if (other >= x) right = Math.min(right, other - reach);
      };
      centers.forEach((other, k) => {
        if (k === i) return;
        const dy = other.y - y;
        const dx = Math.abs(other.x - x);
        if (Math.hypot(dx, dy) < circle + gap / 4) crossed = true;
        if (dy > 0 && dy < circle + textHeight(i)) block(other.x, circle / 2 + gap / 2);
        if (dy < textHeight(i) && -dy < textHeight(k)) block(other.x, dx / 2 + gap / 4);
      });
      const label = fitName(measure, item.name, Math.max(0, right - left), name);
      const half = Math.max(...label.lines.map((l) => measure(l, label.size))) / 2;
      return { item, x, y, label, labelX: Math.max(left + half, Math.min(right - half, x)) };
    });
    const grown = spots.filter((s, i) => s.label.lines.length > lines[i]!);
    if (!grown.length) return { spots, smallest: crossed ? 0 : Math.min(...spots.map((s) => s.label.size)) };
    spots.forEach((s, i) => (lines[i] = Math.max(lines[i]!, s.label.lines.length)));
  }
}

const STEPS = 24;

/** A menor altura, de `base` em diante, em que crescer mais já não vale a pena. */
export function pickHeight(base: number, max: number, score: (h: number) => number) {
  let best = { h: base, score: score(base) };
  for (let i = 1; i <= STEPS; i++) {
    const h = base + ((max - base) * i) / STEPS;
    const next = score(h);
    if (next > best.score * 1.05) best = { h, score: next };
  }
  return best;
}
