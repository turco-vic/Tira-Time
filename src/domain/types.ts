// Tipos compartilhados entre front e API. Nada aqui conhece um esporte específico.

/** Grupo de atributos no cadastro. Só aparece para quem joga numa posição que dá peso a algum deles. */
export type AttributeBlock = { id: string; name: string };
export type Attribute = { id: string; name: string; abbr: string; blockId: string };
export type Area = { id: string; name: string };

export type Position = {
  id: string;
  name: string;
  abbr: string;
  areaId: string;
  /** attributeId -> peso em %. A soma é 100. */
  weights: Record<string, number>;
};

/** Desenho visto de cima, em unidades do próprio campo (width x height). */
export type FieldShape =
  | { kind: "line"; x1: number; y1: number; x2: number; y2: number }
  | { kind: "rect"; x: number; y: number; width: number; height: number }
  | { kind: "circle"; cx: number; cy: number; r: number; filled?: boolean }
  | { kind: "path"; d: string };

export type FieldType = {
  id: string;
  name: string;
  width: number;
  height: number;
  shapes: FieldShape[];
  /** Jogadores por time, contando a posição de rodízio. */
  minPlayers: number;
  maxPlayers: number;
  defaultPlayers: number;
};

export type Slot = {
  id: string;
  positionId: string;
  /** Substitui a sigla da posição neste campo (ex.: a mesma posição com outro nome). */
  label?: string;
  /** Em % do campo. */
  x: number;
  y: number;
};

export type Formation = { id: string; name: string; fieldTypeId: string; playerCount: number; slots: Slot[] };

/** Escala das notas. Cada nota inteira de min a max tem um rótulo, em ordem. */
export type RatingScale = { min: number; max: number; initial: number; labels: string[] };

export type SportConfig = {
  ratingScale: RatingScale;
  attributeBlocks: AttributeBlock[];
  attributes: Attribute[];
  areas: Area[];
  positions: Position[];
  fieldTypes: FieldType[];
  formations: Formation[];
  /** Posição que entra em rodízio quando o time não tem um jogador fixo nela. */
  rotatingPositionId?: string;
};

/** attributeId -> nota, dentro da escala do esporte */
export type Ratings = Record<string, number>;

export type DrawTeam = {
  name: string;
  /** slotId -> playerId, ou null se a vaga ficou vazia */
  lineup: Record<string, string | null>;
  /** true: quem ocupa o slot de rodízio não conta na força do time */
  rotating: boolean;
  /** Cor da camiseta, um id de SHIRTS. */
  shirt?: string | null;
};

export type DrawResult = {
  teams: DrawTeam[];
  reserves: string[];
  /** Para cada reserva, na mesma ordem, o índice do único time em que pode entrar. Nulo: qualquer um. */
  reserveTeams?: (number | null)[];
  /** Fixos no campo: ficam na posição de rodízio para todos os times. Só existe no modo "field". */
  fixed?: string[];
};

export type DrawMode = "balanced" | "random";

/**
 * Quem ocupa a posição de rodízio. Só faz diferença em esportes com `rotatingPositionId`.
 * team: cada time leva um fixo; sem fixo, o time reveza.
 * field: os fixos ficam no campo, e os times não têm essa vaga.
 * rotation: todos os times revezam, mesmo que haja fixos presentes.
 */
export type RotatingMode = "team" | "field" | "rotation";
export const ROTATING_MODES = ["team", "field", "rotation"] as const satisfies RotatingMode[];

/** O que o sorteio precisa saber de um jogador. */
export type RatedPlayer = {
  id: string;
  name: string;
  nickname: string | null;
  ratings: Ratings;
  /** Ainda sem notas. Num jogo, `ratings` vem preenchido com a média do grupo. */
  unknown: boolean;
  primaryPositionId: string;
  secondaryPositionIds: string[];
};
