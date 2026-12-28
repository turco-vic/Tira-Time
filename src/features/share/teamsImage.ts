import { shownOverall, type SlotView, type TeamView } from "../../domain/overall";
import type { FieldShape, FieldType } from "../../domain/types";
import { depthOf } from "../teams/depth";

export type ImageFormat = "field" | "list";
type Person = { name: string; overall: number | string };
export type ImageInput = {
  format: ImageFormat;
  theme: ImageTheme;
  showOverall: boolean;
  groupName: string;
  date: string;
  location: string | null;
  field: Pick<FieldType, "width" | "height" | "shapes">;
  teams: TeamView[];
  shortNames: ReadonlyMap<string, string>;
  fixed: { title: string; people: Person[] };
  reserves: Person[];
  link: string;
};

// Medidas na largura de 1080. O arquivo sai com o dobro, para telas retina.
const WIDTH = 1080;
const PAD = 56;
const SCALE = 2;
/** Campo ocupa a proporção de stories, 9:16. A lista pode ser menor, até 4:5. */
const STORY = 1920;
const POST = 1350;
/** O Safari do iPhone não cria imagens maiores que isto. */
const MAX_PIXELS = 16_000_000;

// As mesmas cores do app em cada tema.
const THEMES = {
  light: { bg: "#f3f4f2", text: "#171917", muted: "#5c625d", line: "#d9dcd7", turf: "#2f7340" },
  dark: { bg: "#111311", text: "#eceeeb", muted: "#9ba29c", line: "#2b2f2c", turf: "#255a33" },
};
export type ImageTheme = keyof typeof THEMES;
type Colors = (typeof THEMES)[ImageTheme];
const DARK_BIB = "#171917";
const TURF_LINE = "rgb(255 255 255 / 32%)";
const WHITE = "#ffffff";

const display = (size: number) => `600 ${size}px "Barlow Condensed", "Arial Narrow", sans-serif`;
const body = (size: number, weight = 400) => `${weight} ${size}px "Inter Variable", system-ui, sans-serif`;

type Ctx = CanvasRenderingContext2D;
type Box = { x: number; y: number; w: number; h: number };
type TextOptions = { font: string; color: string; align?: CanvasTextAlign };

/** `y` é o meio da linha. */
function write(ctx: Ctx, text: string, x: number, y: number, { font, color, align = "left" }: TextOptions) {
  ctx.font = font;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = "alphabetic";
  // Pela altura das maiúsculas: igual em qualquer fonte e navegador.
  const cap = ctx.measureText("H").actualBoundingBoxAscent;
  ctx.fillText(text, x, y + cap / 2);
  return ctx.measureText(text).width;
}

/** Diminui a letra até caber. Se nem assim, corta com reticências. */
function fit(ctx: Ctx, text: string, max: number, size: number, font: (size: number) => string) {
  const smallest = Math.round(size * 0.75);
  const width = (t: string) => ctx.measureText(t).width;
  for (let s = size; s >= smallest; s--) {
    ctx.font = font(s);
    if (width(text) <= max) return { text, font: ctx.font };
  }
  let cut = text;
  while (cut.length > 1 && width(`${cut}…`) > max) cut = cut.slice(0, -1).trimEnd();
  return { text: `${cut}…`, font: ctx.font };
}

/** Título e nomes, em quantas linhas precisar. Devolve a altura; sem `y`, só mede. */
function people(ctx: Ctx, title: string, list: Person[], showOverall: boolean, color: string, y?: number): number {
  if (!list.length) return 0;
  const lineHeight = 46;
  ctx.font = display(40);
  const start = PAD + ctx.measureText(title).width + 24;
  if (y !== undefined) write(ctx, title, PAD, y + lineHeight / 2, { font: display(40), color });
  let x = start;
  let line = 0;
  list.forEach((p, i) => {
    const text = `${p.name}${showOverall ? ` ${p.overall}` : ""}${i < list.length - 1 ? "," : ""}`;
    ctx.font = body(32);
    const width = ctx.measureText(text).width;
    if (x > start && x + width > WIDTH - PAD) {
      x = start;
      line++;
    }
    if (y !== undefined) {
      const fitted = fit(ctx, text, WIDTH - PAD - x, 32, body);
      write(ctx, fitted.text, x, y + (line + 0.5) * lineHeight, { font: fitted.font, color });
    }
    x += width + 10;
  });
  return (line + 1) * lineHeight;
}

/** Os mesmos desenhos da tela. Com `half`, só a metade de baixo. */
function pitch(ctx: Ctx, { field, theme }: ImageInput, box: Box, half: boolean) {
  const inset = 16;
  const clip = { x: box.x + inset, y: box.y + (half ? 0 : inset), w: box.w - 2 * inset, h: box.h - (half ? 1 : 2) * inset };
  const height = half ? clip.h * 2 : clip.h;
  const top = clip.y + clip.h - height;
  const px = (v: number) => clip.x + (v / field.width) * clip.w;
  const py = (v: number) => top + (v / field.height) * height;
  const radius = Math.sqrt((clip.w ** 2 + height ** 2) / (field.width ** 2 + field.height ** 2));

  ctx.save();
  ctx.fillStyle = THEMES[theme].turf;
  ctx.fillRect(box.x, box.y, box.w, box.h);
  ctx.beginPath();
  // Folga para o traço da borda não sair pela metade.
  ctx.rect(clip.x - 2, half ? clip.y : clip.y - 2, clip.w + 4, clip.h + (half ? 2 : 4));
  ctx.clip();
  ctx.strokeStyle = TURF_LINE;
  ctx.fillStyle = TURF_LINE;
  ctx.lineWidth = 3;
  const draw = (shape: FieldShape) => {
    ctx.beginPath();
    if (shape.kind === "path") {
      const path = new Path2D();
      path.addPath(new Path2D(shape.d), new DOMMatrix([clip.w / field.width, 0, 0, height / field.height, clip.x, top]));
      ctx.stroke(path);
      return;
    }
    if (shape.kind === "line") {
      ctx.moveTo(px(shape.x1), py(shape.y1));
      ctx.lineTo(px(shape.x2), py(shape.y2));
    } else if (shape.kind === "rect") {
      ctx.rect(px(shape.x), py(shape.y), px(shape.width) - px(0), py(shape.height) - py(0));
    } else {
      ctx.arc(px(shape.cx), py(shape.cy), shape.r * radius, 0, 2 * Math.PI);
    }
    if (shape.kind === "circle" && shape.filled) ctx.fill();
    else ctx.stroke();
  };
  field.shapes.forEach(draw);
  ctx.restore();
}

type LineupOptions = { box: Box; flip: boolean; dark: boolean; circle: number; name: number };

/** Um time do meio do campo (em cima) ao próprio gol. `flip`: de cabeça para baixo. */
function lineup(ctx: Ctx, input: ImageInput, team: TeamView, { box, flip, dark, circle, name }: LineupOptions) {
  const { showOverall, shortNames } = input;
  const depth = depthOf(team.slots.map((s) => s.slot));
  const crowded = team.slots.length > 8 || box.w < WIDTH;
  const note = (s: SlotView) => (s.rotating ? "rodízio" : showOverall && !crowded && input.teams.length === 2 && s.player ? s.label : "");
  const nameHeight = name * 1.1;
  const noteSize = Math.round(name * 0.75);
  const group = circle + nameHeight + noteSize;
  const edge = group / 2 + 12;

  const places = team.slots.map((view) => {
    const d = edge + depth(view.slot.y) * (box.h - 2 * edge);
    return { view, x: box.x + ((flip ? 100 - view.slot.x : view.slot.x) / 100) * box.w, y: flip ? box.y + box.h - d : box.y + d };
  });
  for (const place of places) {
    const { view, x, y } = place;
    const { player } = view;
    const near = places.filter((p) => p !== place && Math.abs(p.y - y) < group * 0.8).map((p) => Math.abs(p.x - x) - 12);
    const room = Math.min(...near, 2 * Math.min(x - box.x, box.x + box.w - x) - 12);
    const cy = y - (nameHeight + noteSize) / 2;
    const bib = dark ? DARK_BIB : WHITE;

    ctx.beginPath();
    ctx.arc(x, cy, circle / 2 - (player ? 0 : 2), 0, 2 * Math.PI);
    if (player) {
      ctx.fillStyle = bib;
      ctx.fill();
      const inside = showOverall ? String(shownOverall(player, view.overall)) : view.label;
      const fitted = fit(ctx, inside, circle * 0.8, Math.round(circle * (showOverall ? 0.6 : 0.42)), display);
      write(ctx, fitted.text, x, cy, { font: fitted.font, color: dark ? WHITE : DARK_BIB, align: "center" });
    } else {
      ctx.strokeStyle = "rgb(255 255 255 / 60%)";
      ctx.lineWidth = 3;
      ctx.setLineDash([4, 6]);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    let label = player ? (crowded ? (shortNames.get(player.id) ?? player.name) : player.name) : `${view.label} vazio`;
    ctx.font = display(name);
    if (player && ctx.measureText(label).width > room) label = shortNames.get(player.id) ?? label;
    const fitted = fit(ctx, label, room, name, display);
    const nameY = cy + circle / 2 + nameHeight / 2 + 3;
    write(ctx, fitted.text, x, nameY, { font: fitted.font, color: WHITE, align: "center" });
    const small = note(view);
    if (small) write(ctx, small, x, nameY + nameHeight / 2 + noteSize / 2, { font: body(noteSize), color: WHITE, align: "center" });
  }
}

function teamTitle(ctx: Ctx, team: TeamView, { showOverall, theme }: ImageInput, { x, y, w, h }: Box) {
  const { text: color } = THEMES[theme];
  write(ctx, team.name, x, y + h / 2, { font: display(44), color });
  if (showOverall) write(ctx, String(team.overall), x + w, y + h / 2, { font: display(48), color, align: "right" });
}

const TITLE = 72;

/** Dois times: um campo inteiro, meio para cada. Mais: um meio campo por time, em uma coluna ou, de quatro em diante, duas. */
function fieldLayout({ teams }: ImageInput) {
  if (teams.length === 2) return { height: 2 * TITLE + 1000, cols: 1, rows: 1 };
  const crowded = teams.some((t) => t.slots.length > 8);
  const cols = teams.length > 3 ? 2 : 1;
  const rows = Math.ceil(teams.length / cols);
  return { height: rows * (TITLE + (crowded ? 460 : 400)), cols, rows };
}

function drawField(ctx: Ctx, input: ImageInput, y: number, height: number) {
  const { teams } = input;
  const crowded = teams.some((t) => t.slots.length > 8);
  const { cols, rows } = fieldLayout(input);
  const [first, second] = teams;
  if (teams.length === 2 && first && second) {
    const inner = { x: PAD, w: WIDTH - 2 * PAD, h: TITLE };
    const box = { x: 0, y: y + TITLE, w: WIDTH, h: height - 2 * TITLE };
    const half = box.h / 2;
    const sizes = crowded ? { circle: 72, name: 36 } : { circle: 88, name: 40 };
    teamTitle(ctx, first, input, { ...inner, y });
    teamTitle(ctx, second, input, { ...inner, y: y + height - TITLE });
    pitch(ctx, input, box, false);
    lineup(ctx, input, first, { box: { ...box, h: half }, flip: true, dark: false, ...sizes });
    lineup(ctx, input, second, { box: { ...box, y: box.y + half, h: half }, flip: false, dark: true, ...sizes });
    return;
  }
  const gap = 24;
  const w = cols === 1 ? WIDTH : (WIDTH - gap) / 2;
  const rowHeight = height / rows;
  const sizes = cols === 1 ? { circle: crowded ? 56 : 66, name: 34 } : { circle: 60, name: 31 };
  teams.forEach((team, i) => {
    const col = i % cols;
    const x = col * (w + gap);
    const top = y + Math.floor(i / cols) * rowHeight;
    const left = col === 0 ? PAD : x + 16;
    const right = cols === 1 || col === 1 ? WIDTH - PAD : x + w - 16;
    teamTitle(ctx, team, input, { x: left, y: top, w: right - left, h: TITLE });
    const box = { x, y: top + TITLE, w, h: rowHeight - TITLE };
    pitch(ctx, input, box, true);
    lineup(ctx, input, team, { box, flip: false, dark: i % 2 === 1, ...sizes });
  });
}

const LIST_GAP = 44;

function listLayout({ teams }: ImageInput) {
  const cols = teams.length === 2 || teams.length === 4 ? 2 : 3;
  const rows = Math.ceil(teams.length / cols);
  const lines = Math.max(...teams.map((t) => t.slots.length));
  return { cols, rows, lines, height: (rowHeight: number) => rows * (TITLE + lines * rowHeight) + (rows - 1) * LIST_GAP };
}

function drawList(ctx: Ctx, input: ImageInput, y: number, rowHeight: number) {
  const { cols, lines } = listLayout(input);
  const colors: Colors = THEMES[input.theme];
  const { showOverall } = input;
  const gap = 40;
  const w = (WIDTH - 2 * PAD - gap * (cols - 1)) / cols;
  const size = Math.min(34, Math.round(rowHeight * 0.52));
  const labelSize = Math.round(size * 0.72);
  ctx.font = body(labelSize);
  const labelWidth = 16 + Math.max(...input.teams.flatMap((t) => t.slots.map((s) => ctx.measureText(s.label).width)));
  input.teams.forEach((team, i) => {
    const x = PAD + (i % cols) * (w + gap);
    const top = y + Math.floor(i / cols) * (TITLE + lines * rowHeight + LIST_GAP);
    teamTitle(ctx, team, input, { x, y: top, w, h: TITLE });
    team.slots.forEach((view, row) => {
      const lineY = top + TITLE + row * rowHeight;
      const middle = lineY + rowHeight / 2;
      ctx.fillStyle = colors.line;
      ctx.fillRect(x, lineY, w, 2);
      write(ctx, view.label, x, middle, { font: body(labelSize), color: colors.muted });
      const { player } = view;
      let room = w - labelWidth - (showOverall ? 50 : 0);
      if (view.rotating && player) {
        ctx.font = body(labelSize);
        const text = "rodízio";
        room -= ctx.measureText(text).width + 12;
        write(ctx, text, x + w - (showOverall ? 50 : 0), middle, { font: body(labelSize), color: colors.muted, align: "right" });
      }
      ctx.font = body(size, 500);
      let name = player?.name ?? "vazio";
      if (player && ctx.measureText(name).width > room) name = input.shortNames.get(player.id) ?? name;
      const fitted = fit(ctx, name, room, size, (s) => body(s, 500));
      write(ctx, fitted.text, x + labelWidth, middle, { font: fitted.font, color: player ? colors.text : colors.muted });
      if (showOverall && player) {
        write(ctx, String(shownOverall(player, view.overall)), x + w, middle, { font: display(size + 6), color: colors.text, align: "right" });
      }
    });
  });
}

/** Desenha os times e devolve um PNG. Tudo acontece no navegador. */
export async function renderTeamsImage(input: ImageInput): Promise<Blob> {
  const { groupName, date, location, fixed, reserves, showOverall, link } = input;
  const colors = THEMES[input.theme];
  const letters = [groupName, location, ...input.teams.flatMap((t) => t.slots.map((s) => s.player?.name)), ...fixed.people.map((p) => p.name), ...reserves.map((p) => p.name)].join("");
  await Promise.all([display(40), body(32), body(32, 500), body(32, 600)].map((font) => document.fonts.load(font, `Aã${letters}`)));

  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Este navegador não conseguiu criar a imagem.");

  const headerHeight = PAD + 48 + 96 + (location ? 48 : 0) + 24;
  const fixedHeight = people(ctx, fixed.title, fixed.people, showOverall, colors.text);
  const reservesHeight = people(ctx, "Reservas", reserves, showOverall, colors.text);
  const top = headerHeight + (fixedHeight && fixedHeight + 20);
  const bottom = (reservesHeight && reservesHeight + 28) + 112;
  let height: number;
  let draw: () => void;
  if (input.format === "field") {
    height = Math.max(STORY, top + fieldLayout(input).height + bottom);
    draw = () => drawField(ctx, input, top, height - top - bottom);
  } else {
    // As linhas crescem para preencher a imagem, até um limite confortável.
    const list = listLayout(input);
    const spare = POST - top - bottom - list.height(0);
    const rowHeight = Math.max(54, Math.min(84, spare / (list.rows * list.lines)));
    height = Math.max(POST, top + list.height(rowHeight) + bottom);
    draw = () => drawList(ctx, input, top, rowHeight);
  }

  height = Math.ceil(height);
  const scale = Math.min(SCALE, Math.sqrt(MAX_PIXELS / (WIDTH * height)));
  canvas.width = Math.floor(WIDTH * scale);
  canvas.height = Math.floor(height * scale);
  ctx.scale(scale, scale);
  ctx.fillStyle = colors.bg;
  ctx.fillRect(0, 0, WIDTH, height);

  const inner = WIDTH - 2 * PAD;
  const group = fit(ctx, groupName, inner, 34, (s) => body(s, 500));
  write(ctx, group.text, PAD, PAD + 20, { font: group.font, color: colors.muted });
  write(ctx, date, PAD, PAD + 48 + 46, { font: display(92), color: colors.text });
  if (location) {
    const place = fit(ctx, location, inner, 34, body);
    write(ctx, place.text, PAD, PAD + 48 + 96 + 24, { font: place.font, color: colors.muted });
  }
  people(ctx, fixed.title, fixed.people, showOverall, colors.text, headerHeight);
  draw();
  people(ctx, "Reservas", reserves, showOverall, colors.text, height - bottom + 28);
  write(ctx, "Tira Time", PAD, height - 52, { font: display(32), color: colors.muted });
  write(ctx, link, WIDTH - PAD, height - 52, { font: body(24), color: colors.muted, align: "right" });

  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("Não foi possível criar a imagem."))), "image/png"),
  );
}
