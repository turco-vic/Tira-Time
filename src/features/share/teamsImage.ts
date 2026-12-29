import { shownOverall, type SlotView, type TeamView } from "../../domain/overall";
import { bibOf, NO_SHIRT, shirtColor, shirtLabel } from "../../domain/shirts";
import type { FieldShape, FieldType } from "../../domain/types";
import { arrange, fitName, LINE, pickHeight, type Measure, type Sizes } from "../teams/arrange";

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

/** Mede com a fonte dada, em qualquer tamanho. */
const measurer =
  (ctx: Ctx, font: (size: number) => string): Measure =>
  (text, size) => {
    ctx.font = font(100);
    return (ctx.measureText(text).width * size) / 100;
  };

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
      const { size } = fitName(measurer(ctx, body), text, WIDTH - PAD - x, 32, 1);
      write(ctx, text, x, y + (line + 0.5) * lineHeight, { font: body(size), color });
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

type LineupOptions = { box: Box; flip: boolean; dark: boolean; sizes: Sizes };

/** O time no formato de `arrange`. Com dois times e pouca gente, a posição também aparece. */
function itemsOf({ showOverall, teams }: ImageInput, team: TeamView) {
  const positions = showOverall && teams.length === 2 && team.slots.length <= 8;
  return team.slots.map((view) => ({
    x: view.slot.x,
    y: view.slot.y,
    name: view.player?.name ?? `${view.label} vazio`,
    note: view.rotating ? "rodízio" : positions && view.player ? view.label : "",
    view,
  }));
}

/** Mais alto, sobra lugar para os nomes, mas a imagem inteira aparece menor na tela: fica a altura em que o menor nome aparece maior. */
function bestHeight(ctx: Ctx, input: ImageInput, w: number, base: number, sizes: Sizes, total: (h: number) => number) {
  const measure = measurer(ctx, display);
  const teams = input.teams.map((team) => itemsOf(input, team));
  return pickHeight(base, base * 1.5, (h) => {
    const smallest = teams.map((items, i) => arrange(items, { w, h, flip: teams.length === 2 && i === 0 }, sizes, measure).smallest);
    return Math.min(...smallest) * Math.min(1, STORY / total(h));
  });
}

/** Um time do meio do campo (em cima) ao próprio gol. `flip`: de cabeça para baixo. */
function lineup(ctx: Ctx, input: ImageInput, team: TeamView, { box, flip, dark, sizes }: LineupOptions) {
  const { showOverall } = input;
  const { circle, note, gap } = sizes;
  const bib = bibOf(team.shirt, dark);
  const { spots } = arrange(itemsOf(input, team), { w: box.w, h: box.h, flip }, sizes, measurer(ctx, display));
  for (const spot of spots) {
    const { view, note: small } = spot.item;
    const { player } = view;
    const x = box.x + spot.x;
    const cy = box.y + spot.y;
    ctx.beginPath();
    ctx.arc(x, cy, circle / 2 - (player ? 0 : 2), 0, 2 * Math.PI);
    if (player) {
      ctx.fillStyle = bib.color;
      ctx.fill();
      if (bib.ring) {
        ctx.strokeStyle = bib.ring;
        ctx.lineWidth = 3;
        ctx.stroke();
      }
      const inside = showOverall ? String(shownOverall(player, view.overall)) : view.label;
      const fitted = fit(ctx, inside, circle * 0.8, Math.round(circle * (showOverall ? 0.6 : 0.42)), display);
      write(ctx, fitted.text, x, cy, { font: fitted.font, color: bib.ink, align: "center" });
    } else {
      ctx.strokeStyle = "rgb(255 255 255 / 60%)";
      ctx.lineWidth = 3;
      ctx.setLineDash([4, 6]);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    const { lines, size } = spot.label;
    const labelX = box.x + spot.labelX;
    let y = cy + circle / 2 + gap / 4;
    for (const line of lines) {
      write(ctx, line, labelX, y + (size * LINE) / 2, { font: display(size), color: WHITE, align: "center" });
      y += size * LINE;
    }
    if (small) write(ctx, small, labelX, y + (note * LINE) / 2, { font: body(note), color: WHITE, align: "center" });
  }
}

function teamTitle(ctx: Ctx, team: TeamView, { showOverall, theme }: ImageInput, { x, y, w, h }: Box) {
  const { text: color, muted } = THEMES[theme];
  const middle = y + h / 2;
  const after = x + write(ctx, team.name, x, middle, { font: display(44), color }) + 12;
  if (team.shirt) {
    const radius = 12;
    ctx.beginPath();
    ctx.arc(after + radius, middle, radius, 0, 2 * Math.PI);
    ctx.fillStyle = shirtColor(team.shirt);
    ctx.fill();
    ctx.strokeStyle = muted;
    ctx.lineWidth = 2;
    if (team.shirt === NO_SHIRT) ctx.setLineDash([5, 4]);
    ctx.stroke();
    ctx.setLineDash([]);
    const start = after + 2 * radius + 8;
    const room = x + w - start - (showOverall ? 48 : 0);
    const long = shirtLabel(team.shirt);
    ctx.font = body(30);
    const name = ctx.measureText(long).width <= room ? long : team.shirt;
    const { lines, size } = fitName(measurer(ctx, body), name, room, 30);
    lines.forEach((line, i) => write(ctx, line, start, middle + (i - (lines.length - 1) / 2) * size * LINE, { font: body(size), color: muted }));
  }
  if (showOverall) write(ctx, String(team.overall), x + w, y + h / 2, { font: display(48), color, align: "right" });
}

const TITLE = 72;
const sizesOf = (circle: number, name: number): Sizes => ({ circle, name, note: Math.round(name * 0.75), gap: 12 });
const PITCH_GAP = 24;

/** Dois times: um campo inteiro, meio para cada. Mais: um meio campo por time. */
function fieldLayout(ctx: Ctx, input: ImageInput, available: number) {
  const { teams } = input;
  const crowded = teams.some((t) => t.slots.length > 8);
  const layout = (cols: number, rows: number, least: number, sizes: Sizes) => {
    const w = (WIDTH - PITCH_GAP * (cols - 1)) / cols;
    const height = (h: number) => rows * (TITLE + h);
    const { h, score } = bestHeight(ctx, input, w, Math.max(least, available / rows - TITLE), sizes, (h) => STORY - available + height(h));
    return { height: height(h), cols, rows, w, sizes, score };
  };
  if (teams.length === 2) return layout(1, 2, 500, crowded ? sizesOf(72, 36) : sizesOf(88, 40));
  const single = layout(1, teams.length, crowded ? 460 : 400, sizesOf(crowded ? 56 : 66, 34));
  if (teams.length === 3) return single;
  // De quatro em diante, duas colunas, a não ser que os nomes fiquem bem mais legíveis numa só.
  const double = layout(2, Math.ceil(teams.length / 2), crowded ? 460 : 400, sizesOf(60, 31));
  return single.score > double.score * 1.1 ? single : double;
}

function drawField(ctx: Ctx, input: ImageInput, y: number, { height, cols, rows, w, sizes }: ReturnType<typeof fieldLayout>) {
  const { teams } = input;
  const [first, second] = teams;
  if (teams.length === 2 && first && second) {
    const inner = { x: PAD, w: WIDTH - 2 * PAD, h: TITLE };
    const box = { x: 0, y: y + TITLE, w: WIDTH, h: height - 2 * TITLE };
    const half = box.h / 2;
    teamTitle(ctx, first, input, { ...inner, y });
    teamTitle(ctx, second, input, { ...inner, y: y + height - TITLE });
    pitch(ctx, input, box, false);
    lineup(ctx, input, first, { box: { ...box, h: half }, flip: true, dark: false, sizes });
    lineup(ctx, input, second, { box: { ...box, y: box.y + half, h: half }, flip: false, dark: true, sizes });
    return;
  }
  const rowHeight = height / rows;
  teams.forEach((team, i) => {
    const col = i % cols;
    const x = col * (w + PITCH_GAP);
    const top = y + Math.floor(i / cols) * rowHeight;
    const left = col === 0 ? PAD : x + 16;
    const right = cols === 1 || col === 1 ? WIDTH - PAD : x + w - 16;
    teamTitle(ctx, team, input, { x: left, y: top, w: right - left, h: TITLE });
    const box = { x, y: top + TITLE, w, h: rowHeight - TITLE };
    pitch(ctx, input, box, true);
    lineup(ctx, input, team, { box, flip: false, dark: i % 2 === 1, sizes });
  });
}

const LIST_GAP = 44;

function listLayout({ teams }: ImageInput, cols: number) {
  const rows = Math.ceil(teams.length / cols);
  const lines = Math.max(...teams.map((t) => t.slots.length));
  return { cols, rows, lines, height: (rowHeight: number) => rows * (TITLE + lines * rowHeight) + (rows - 1) * LIST_GAP };
}

/** Tamanhos e nomes da lista. As linhas crescem até `rowHeight`, ou mais se algum nome precisar de duas. */
function arrangeList(ctx: Ctx, input: ImageInput, cols: number, available: number) {
  const layout = listLayout(input, cols);
  const rowHeight = Math.max(54, Math.min(84, (available - layout.height(0)) / (layout.rows * layout.lines)));
  const gap = 40;
  const w = (WIDTH - 2 * PAD - gap * (cols - 1)) / cols;
  const size = Math.min(34, Math.round(rowHeight * 0.52));
  const labelSize = Math.round(size * 0.72);
  const noteSize = Math.round(size * 0.62);
  const slots = input.teams.flatMap((t) => t.slots);
  const width = (text: string, s: number) => {
    ctx.font = body(s);
    return ctx.measureText(text).width;
  };
  const labelWidth = 16 + Math.max(...slots.map((s) => Math.max(width(s.label, labelSize), s.rotating ? width("rodízio", noteSize) : 0)));
  const room = w - labelWidth - (input.showOverall ? 50 : 0);
  const measure = measurer(ctx, (s) => body(s, 500));
  const name = (view: SlotView) => fitName(measure, view.player?.name ?? "vazio", room, size);
  const names = slots.map(name);
  const tallest = Math.max(...names.map((n) => n.lines.length * n.size * LIST_LINE));
  const small = names.some((n) => n.size < size * 0.8);
  return { ...layout, small, w, gap, size, labelSize, noteSize, labelWidth, name, rowHeight: Math.max(rowHeight, Math.ceil(tallest) + 14) };
}

const LIST_LINE = 1.15;

function drawList(ctx: Ctx, input: ImageInput, y: number, { rowHeight, ...list }: ReturnType<typeof arrangeList>) {
  const { cols, lines, w, gap, size, labelSize, noteSize, labelWidth } = list;
  const colors: Colors = THEMES[input.theme];
  const { showOverall } = input;
  input.teams.forEach((team, i) => {
    const x = PAD + (i % cols) * (w + gap);
    const top = y + Math.floor(i / cols) * (TITLE + lines * rowHeight + LIST_GAP);
    teamTitle(ctx, team, input, { x, y: top, w, h: TITLE });
    team.slots.forEach((view, row) => {
      const lineY = top + TITLE + row * rowHeight;
      const middle = lineY + rowHeight / 2;
      const { player } = view;
      ctx.fillStyle = colors.line;
      ctx.fillRect(x, lineY, w, 2);
      // O rodízio vai embaixo da posição, para sobrar largura para o nome.
      const rotating = view.rotating && !!player;
      write(ctx, view.label, x, middle - (rotating ? noteSize * 0.6 : 0), { font: body(labelSize), color: colors.muted });
      if (rotating) write(ctx, "rodízio", x, middle + labelSize * 0.6, { font: body(noteSize), color: colors.muted });
      const name = list.name(view);
      name.lines.forEach((text, k) => {
        const offset = (k - (name.lines.length - 1) / 2) * name.size * LIST_LINE;
        write(ctx, text, x + labelWidth, middle + offset, { font: body(name.size, 500), color: player ? colors.text : colors.muted });
      });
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
    const layout = fieldLayout(ctx, input, STORY - top - bottom);
    height = top + layout.height + bottom;
    draw = () => drawField(ctx, input, top, layout);
  } else {
    // As linhas crescem para preencher a imagem, até um limite confortável.
    const arrangeIn = (cols: number) => arrangeList(ctx, input, cols, POST - top - bottom);
    const wide = arrangeIn(2);
    const narrow = input.teams.length === 2 || input.teams.length === 4 ? wide : arrangeIn(3);
    // Três colunas só se nenhum nome ficar miúdo.
    const arranged = narrow.small ? wide : narrow;
    height = Math.max(POST, top + arranged.height(arranged.rowHeight) + bottom);
    draw = () => drawList(ctx, input, top, arranged);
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
