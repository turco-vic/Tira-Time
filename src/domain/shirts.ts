/** `ring` contorna as cores que somem no gramado. */
type Shirt = { id: string; color: string; ink: string; ring?: string };

const BLACK = "#171917";
const WHITE = "#ffffff";

/** O id é também o nome da cor, como aparece no app: "camiseta preta". */
export const SHIRTS: Shirt[] = [
  { id: "preta", color: BLACK, ink: WHITE },
  { id: "branca", color: WHITE, ink: BLACK },
  { id: "cinza", color: "#a3a9a4", ink: BLACK },
  { id: "azul", color: "#1f5fc4", ink: WHITE },
  { id: "vermelha", color: "#c62f2b", ink: WHITE },
  { id: "amarela", color: "#f5d020", ink: BLACK },
  { id: "verde", color: "#1a7a35", ink: WHITE, ring: WHITE },
  { id: "laranja", color: "#f07f1f", ink: BLACK },
  { id: "roxa", color: "#6b3fa0", ink: WHITE },
  { id: "rosa", color: "#f28bb8", ink: BLACK },
];

export const shirtColor = (id: string) => SHIRTS.find((s) => s.id === id)?.color ?? WHITE;

/** As cores do time no campo. Sem camiseta escolhida, `dark` só diferencia um time do outro. */
export function bibOf(shirt: string | null | undefined, dark: boolean): Shirt {
  return SHIRTS.find((s) => s.id === (shirt ?? (dark ? "preta" : "branca"))) ?? SHIRTS[1]!;
}
