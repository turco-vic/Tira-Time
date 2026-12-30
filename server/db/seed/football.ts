import type { FieldShape, Formation, SportConfig } from "../../../src/domain/types.js";

// Campos em metros, vistos de cima, atacando para cima.

function markings(
  width: number,
  height: number,
  opts: { circle: number; area: [number, number]; smallArea?: [number, number]; spot: number },
): FieldShape[] {
  const box = ([w, h]: [number, number]): FieldShape[] => [
    { kind: "rect", x: (width - w) / 2, y: 0, width: w, height: h },
    { kind: "rect", x: (width - w) / 2, y: height - h, width: w, height: h },
  ];
  return [
    { kind: "rect", x: 0, y: 0, width, height },
    { kind: "line", x1: 0, y1: height / 2, x2: width, y2: height / 2 },
    { kind: "circle", cx: width / 2, cy: height / 2, r: opts.circle },
    { kind: "circle", cx: width / 2, cy: height / 2, r: 0.3, filled: true },
    ...box(opts.area),
    ...(opts.smallArea ? box(opts.smallArea) : []),
    { kind: "circle", cx: width / 2, cy: opts.spot, r: 0.3, filled: true },
    { kind: "circle", cx: width / 2, cy: height - opts.spot, r: 0.3, filled: true },
  ];
}

/** Áreas da quadra: arcos de 6 m a partir das traves (gol de 3 m). */
const courtAreas: FieldShape[] = [
  { kind: "path", d: "M2.5 0 A6 6 0 0 0 8.5 6 H11.5 A6 6 0 0 0 17.5 0" },
  { kind: "path", d: "M2.5 40 A6 6 0 0 1 8.5 34 H11.5 A6 6 0 0 1 17.5 40" },
];

const court = markings(20, 40, { circle: 3, area: [0, 0], spot: 6 }).filter(
  (s) => !(s.kind === "rect" && s.width === 0),
);

type Place = [positionId: string, x: number, y: number, label?: string];

/** Todas começam com o goleiro. As demais vagas vão da defesa ao ataque. */
function formation(fieldTypeId: string, name: string, places: Place[]): Formation {
  const used = new Map<string, number>();
  const slots = ([["gol", 50, 91], ...places] as Place[]).map(([positionId, x, y, label]) => {
    const key = (label ?? positionId).toLowerCase().normalize("NFD").replace(/[^a-z ]/g, "").replace(" ", "-");
    const n = (used.get(key) ?? 0) + 1;
    used.set(key, n);
    return { id: n > 1 ? `${key}-${n}` : key, positionId, x, y, ...(label ? { label } : {}) };
  });
  return { id: `${fieldTypeId}-${slots.length}-${name}`, name, fieldTypeId, playerCount: slots.length, slots };
}

const pair = (positionId: string, x: number, y: number, label?: string): Place[] => [
  [positionId, x, y, label && `${label} E`],
  [positionId, 100 - x, y, label && `${label} D`],
];
const same = (positionId: string, x: number, y: number, label?: string): Place[] => [
  [positionId, x, y, label],
  [positionId, 100 - x, y, label],
];

const backFour = [...pair("lat", 11, 69, "LAT"), ...same("zag", 34, 77)];
const backThree = [...same("zag", 22, 68), ["zag", 50, 77]] as Place[];

// A primeira de cada número é a que vem selecionada.
const formations: Formation[] = [
  formation("campo", "4-3-3", [...pair("lat", 11, 69, "LAT"), ...same("zag", 34, 74), ["vol", 50, 57], ...same("mc", 30, 40), ...pair("ponta", 14, 22, "PON"), ["ca", 50, 14]]),
  formation("campo", "4-4-2", [...backFour, ...same("vol", 38, 45), ...same("mc", 14, 36), ...same("ca", 36, 12)]),
  formation("campo", "4-2-3-1", [...backFour, ...same("vol", 36, 56), ["mc", 50, 36], ...pair("ponta", 14, 32, "PON"), ["ca", 50, 13]]),
  formation("campo", "3-5-2", [...backThree, ["vol", 50, 56], ...pair("lat", 11, 48, "ALA"), ...same("mc", 32, 38), ...same("ca", 36, 13)]),
  formation("campo", "3-4-3", [...backThree, ...pair("lat", 11, 50, "ALA"), ...same("mc", 36, 42), ...pair("ponta", 15, 20, "PON"), ["ca", 50, 13]]),
  formation("campo", "4-3-2", [...backFour, ["vol", 50, 55], ...same("mc", 26, 45), ...same("ca", 36, 13)]),
  formation("campo", "4-4-1", [...backFour, ...same("vol", 38, 45), ...same("mc", 14, 36), ["ca", 50, 13]]),
  formation("campo", "3-4-2", [...backThree, ...pair("lat", 11, 50, "ALA"), ...same("mc", 36, 42), ...same("ca", 34, 13)]),
  formation("campo", "3-3-3", [...backThree, ["vol", 50, 54], ...same("mc", 22, 45), ...pair("ponta", 15, 20, "PON"), ["ca", 50, 13]]),
  formation("campo", "4-3-1", [...backFour, ["vol", 50, 55], ...same("mc", 26, 45), ["ca", 50, 13]]),
  formation("campo", "4-2-2", [...backFour, ...same("mc", 34, 45), ...same("ca", 34, 13)]),
  formation("campo", "3-3-2", [...backThree, ["vol", 50, 54], ...same("mc", 20, 45), ...same("ca", 34, 13)]),
  formation("campo", "3-4-1", [...backThree, ...pair("lat", 11, 50, "ALA"), ...same("mc", 36, 42), ["ca", 50, 13]]),
  formation("campo", "2-4-2", [...same("zag", 34, 77), ...pair("lat", 11, 50, "ALA"), ...same("mc", 37, 45), ...same("ca", 34, 13)]),
  formation("campo", "2-3-2", [...same("zag", 34, 77), ["vol", 50, 55], ...same("mc", 16, 45), ...same("ca", 34, 13)]),
  formation("campo", "4-2-1", [...pair("lat", 13, 67, "LAT"), ...same("zag", 34, 77), ...same("mc", 34, 45), ["ca", 50, 13]]),
  formation("campo", "3-3-1", [...backThree, ["vol", 50, 54], ...same("mc", 20, 45), ["ca", 50, 13]]),
  formation("campo", "3-2-2", [...backThree, ...same("mc", 32, 46), ...same("ca", 34, 13)]),

  formation("society", "2-4-2", [...same("zag", 34, 77), ...pair("lat", 11, 50, "ALA"), ...same("mc", 37, 45), ...same("ca", 34, 13)]),
  formation("society", "4-3-1", [...pair("lat", 11, 69, "ALA"), ...same("zag", 34, 77), ["vol", 50, 55], ...same("mc", 26, 45), ["ca", 50, 13]]),
  formation("society", "3-3-2", [...backThree, ["mc", 50, 48], ...pair("lat", 14, 46, "ALA"), ...same("ca", 34, 13)]),
  formation("society", "3-4-1", [...backThree, ...pair("lat", 11, 50, "ALA"), ...same("mc", 36, 42), ["ca", 50, 13]]),
  formation("society", "3-2-3", [...backThree, ...same("mc", 32, 48), ...pair("ponta", 15, 22, "PON"), ["ca", 50, 13]]),
  formation("society", "2-3-3", [...same("zag", 32, 77), ["vol", 50, 57], ...same("mc", 24, 46), ...pair("ponta", 15, 22, "PON"), ["ca", 50, 13]]),
  formation("society", "4-2-2", [...pair("lat", 11, 69, "ALA"), ...same("zag", 34, 77), ...same("mc", 32, 46), ...same("ca", 34, 13)]),
  formation("society", "2-3-2", [...same("zag", 32, 75), ...pair("lat", 15, 46, "ALA"), ["mc", 50, 50], ...same("ca", 32, 18)]),
  formation("society", "2-4-1", [...same("zag", 32, 78), ...pair("lat", 13, 50, "ALA"), ...same("mc", 38, 46), ["ca", 50, 14]]),
  formation("society", "3-3-1", [...backThree, ["mc", 50, 48], ...pair("lat", 14, 46, "ALA"), ["ca", 50, 14]]),
  formation("society", "3-2-2", [...backThree, ...same("mc", 32, 46), ...same("ca", 34, 14)]),
  formation("society", "4-2-1", [...pair("lat", 11, 69, "ALA"), ...same("zag", 34, 77), ...same("mc", 32, 46), ["ca", 50, 14]]),
  formation("society", "2-3-1", [...same("zag", 30, 72), ...pair("lat", 15, 46, "ALA"), ["mc", 50, 50], ["ca", 50, 20]]),
  formation("society", "3-2-1", [...same("zag", 22, 74), ["zag", 50, 62], ...same("mc", 30, 42), ["ca", 50, 20]]),
  formation("society", "2-2-2", [...same("zag", 30, 74), ...pair("lat", 18, 46, "ALA"), ...same("ca", 32, 18)]),
  formation("society", "3-1-2", [...backThree, ["mc", 50, 48], ...same("ca", 32, 18)]),
  formation("society", "2-2-1", [...same("zag", 30, 72), ...pair("lat", 18, 44, "ALA"), ["ca", 50, 20]]),
  formation("society", "2-1-2", [...same("zag", 30, 72), ["mc", 50, 48], ...same("ca", 30, 20)]),
  formation("society", "1-3-1", [["zag", 50, 72], ...pair("lat", 15, 48, "ALA"), ["mc", 50, 46], ["ca", 50, 18]]),
  formation("society", "3-1-1", [...backThree, ["mc", 50, 48], ["ca", 50, 18]]),
  formation("society", "1-2-2", [["zag", 50, 68], ...pair("lat", 18, 48, "ALA"), ...same("ca", 32, 18)]),
  formation("society", "2-1-1", [...same("zag", 30, 72), ["mc", 50, 49], ["ca", 50, 20]]),
  formation("society", "1-2-1", [["zag", 50, 62], ...pair("lat", 18, 44, "ALA"), ["ca", 50, 20]]),
  formation("society", "1-1-2", [["zag", 50, 70], ["mc", 50, 46], ...same("ca", 30, 20)]),

  formation("quadra", "2-3-1", [...same("vol", 30, 72, "FIXO"), ...pair("lat", 15, 46, "ALA"), ["mc", 50, 50], ["ca", 50, 20, "PIVÔ"]]),
  formation("quadra", "2-2-2", [...same("vol", 30, 74, "FIXO"), ...pair("lat", 18, 46, "ALA"), ...same("ca", 34, 20, "PIVÔ")]),
  formation("quadra", "3-2-1", [...same("vol", 22, 70, "FIXO"), ["vol", 50, 74, "FIXO"], ...pair("lat", 20, 42, "ALA"), ["ca", 50, 18, "PIVÔ"]]),
  formation("quadra", "2-2-1", [...same("vol", 30, 72, "FIXO"), ...pair("lat", 18, 44, "ALA"), ["ca", 50, 20, "PIVÔ"]]),
  formation("quadra", "1-2-2", [["vol", 50, 62, "FIXO"], ...pair("lat", 16, 46, "ALA"), ...same("ca", 32, 18, "PIVÔ")]),
  formation("quadra", "1-3-1", [["vol", 50, 70, "FIXO"], ...pair("lat", 16, 46, "ALA"), ["mc", 50, 46], ["ca", 50, 18, "PIVÔ"]]),
  formation("quadra", "1-2-1", [["vol", 50, 62, "FIXO"], ...pair("lat", 18, 44, "ALA"), ["ca", 50, 22, "PIVÔ"]]),
  formation("quadra", "2-2", [...same("vol", 28, 66, "FIXO"), ...pair("lat", 28, 26, "ALA")]),
  formation("quadra", "1-2", [["vol", 50, 62, "FIXO"], ...pair("lat", 22, 32, "ALA")]),
  formation("quadra", "2-1", [...same("vol", 28, 66, "FIXO"), ["ca", 50, 24, "PIVÔ"]]),
];

export const football: { id: string; name: string; config: SportConfig } = {
  id: "futebol",
  name: "Futebol",
  config: {
    ratingScale: { min: 1, max: 5, initial: 3, labels: ["Ruim", "Fraco", "Mediano", "Bom", "Muito bom"] },
    attributeBlocks: [
      { id: "gerais", name: "Gerais" },
      { id: "linha", name: "Linha" },
      { id: "goleiro", name: "Goleiro" },
    ],
    attributes: [
      { id: "vel", name: "Velocidade", abbr: "VEL", blockId: "gerais" },
      { id: "for", name: "Força", abbr: "FOR", blockId: "gerais" },
      { id: "agi", name: "Agilidade", abbr: "AGI", blockId: "gerais" },
      { id: "res", name: "Resistência", abbr: "RES", blockId: "gerais" },
      { id: "pas", name: "Passe", abbr: "PAS", blockId: "linha" },
      { id: "fin", name: "Finalização", abbr: "FIN", blockId: "linha" },
      { id: "dri", name: "Drible", abbr: "DRI", blockId: "linha" },
      { id: "def", name: "Defesa", abbr: "DEF", blockId: "linha" },
      { id: "ref", name: "Reflexo", abbr: "REF", blockId: "goleiro" },
      { id: "pos", name: "Posicionamento", abbr: "POS", blockId: "goleiro" },
      { id: "sai", name: "Saída do gol", abbr: "SAI", blockId: "goleiro" },
      { id: "rep", name: "Reposição", abbr: "REP", blockId: "goleiro" },
    ],
    areas: [
      { id: "gol", name: "Gol" },
      { id: "defesa", name: "Defesa" },
      { id: "meio", name: "Meio" },
      { id: "ataque", name: "Ataque" },
    ],
    positions: [
      { id: "gol", name: "Goleiro", abbr: "GOL", areaId: "gol", weights: { ref: 35, pos: 25, sai: 15, rep: 10, agi: 10, for: 5 } },
      { id: "zag", name: "Zagueiro", abbr: "ZAG", areaId: "defesa", weights: { def: 45, for: 25, vel: 10, res: 10, pas: 10 } },
      { id: "lat", name: "Lateral / Ala", abbr: "LAT", areaId: "defesa", weights: { vel: 25, def: 25, res: 20, pas: 15, agi: 15 } },
      { id: "vol", name: "Volante / Fixo", abbr: "VOL", areaId: "meio", weights: { def: 35, pas: 25, res: 20, for: 15, agi: 5 } },
      { id: "mc", name: "Meia", abbr: "MC", areaId: "meio", weights: { pas: 35, dri: 20, res: 15, agi: 10, def: 10, fin: 10 } },
      { id: "ponta", name: "Ponta", abbr: "PON", areaId: "ataque", weights: { vel: 30, dri: 30, fin: 20, agi: 10, res: 5, pas: 5 } },
      { id: "ca", name: "Centroavante / Pivô", abbr: "CA", areaId: "ataque", weights: { fin: 45, for: 25, agi: 10, dri: 10, vel: 5, res: 5 } },
    ],
    fieldTypes: [
      {
        id: "campo",
        name: "Campo",
        width: 68,
        height: 105,
        minPlayers: 8,
        maxPlayers: 11,
        defaultPlayers: 11,
        shapes: markings(68, 105, { circle: 9.15, area: [40.3, 16.5], smallArea: [18.3, 5.5], spot: 11 }),
      },
      {
        id: "society",
        name: "Society",
        width: 35,
        height: 55,
        minPlayers: 5,
        maxPlayers: 9,
        defaultPlayers: 7,
        shapes: markings(35, 55, { circle: 5, area: [18, 8], spot: 7 }),
      },
      {
        id: "quadra",
        name: "Quadra",
        width: 20,
        height: 40,
        minPlayers: 4,
        maxPlayers: 7,
        defaultPlayers: 5,
        shapes: [...court, ...courtAreas],
      },
    ],
    formations,
    rotatingPositionId: "gol",
  },
};
