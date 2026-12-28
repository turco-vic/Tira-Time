/** Onde fica quem joga no gol, em % do campo. Sem ninguém lá, o espaço continua: o fixo do campo o ocupa. */
const GOAL_LINE = 88;

/** Distância até a frente do time: 0 é o mais avançado, 1 é o próprio gol. */
export function depthOf(slots: { y: number }[]): (y: number) => number {
  const ys = slots.map((s) => s.y);
  const front = Math.min(...ys);
  const span = Math.max(GOAL_LINE, ...ys) - front || 1;
  return (y) => (y - front) / span;
}
