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

/** Divide em duas linhas o mais iguais possível, sem partir palavras. */
function halves(ctx: Ctx, text: string): string[] {
  const words = text.split(" ");
  const longest = (lines: string[]) => Math.max(...lines.map((l) => ctx.measureText(l).width));
  const splits = words.slice(1).map((_, i) => [words.slice(0, i + 1).join(" "), words.slice(i + 1).join(" ")]);
  return splits.sort((a, b) => longest(a) - longest(b))[0] ?? [text];
}

type FittedName = { lines: string[]; size: number };

/**
 * O nome sempre inteiro: numa linha, com a letra até 10% menor; senão em duas; e só então a letra diminui mais.
 * Nunca corta nem abrevia.
 */
function fitName(ctx: Ctx, name: string, max: number, size: number, font: (size: number) => string, maxLines = 2): FittedName {
  const fits = (lines: string[]) => lines.every((l) => ctx.measureText(l).width <= max);
  for (let s = size; s >= size * 0.9; s--) {
    ctx.font = font(s);
    if (fits([name])) return { lines: [name], size: s };
  }
  for (let s = size; ; s--) {
    ctx.font = font(s);
    const lines = maxLines > 1 ? halves(ctx, name) : [name];
    if (fits(lines) || s <= 8) return { lines, size: s };
  }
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
      const { size } = fitName(ctx, text, WIDTH - PAD - x, 32, body, 1);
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

type Sizes = { circle: number; name: number };
type LineupOptions = Sizes & { box: Box; flip: boolean; dark: boolean };

const LINE = 1.1;

/** Onde fica cada jogador e como o nome dele cabe. Só mede, não desenha. */
function arrange(ctx: Ctx, input: ImageInput, team: TeamView, { box, flip, circle, name }: Sizes & { box: Box; flip: boolean }) {
  const { showOverall } = input;
  const depth = depthOf(team.slots.map((s) => s.slot));
  const crowded = team.slots.length > 8 || box.w < WIDTH;
  const note = (s: SlotView) => (s.rotating ? "rodízio" : showOverall && !crowded && input.teams.length === 2 && s.player ? s.label : "");
  const noteSize = Math.round(name * 0.75);

  const place = (maxLines: number) => {
    const nameHeight = maxLines * name * LINE;
    const group = circle + nameHeight + noteSize;
    const edge = group / 2 + 12;
    const spots = team.slots.map((view) => {
      const d = edge + depth(view.slot.y) * (box.h - 2 * edge);
      const y = flip ? box.y + box.h - d : box.y + d;
      return { view, small: note(view), x: box.x + ((flip ? 100 - view.slot.x : view.slot.x) / 100) * box.w, cy: y - (nameHeight + noteSize) / 2 };
    });
    return spots.map((spot) => {
      const { x, cy, view } = spot;
      const textHeight = (s: typeof spot) => 3 + nameHeight + (s.small ? noteSize : 0);
      // O nome vai até a beira do campo, o círculo de alguém ou metade do caminho até outro nome.
      let room = 2 * Math.min(x - box.x, box.x + box.w - x) - 12;
      for (const other of spots) {
        if (other === spot) continue;
        const dx = Math.abs(other.x - x);
        const dy = other.cy - cy;
        if (dy > 0 && dy < circle + textHeight(spot)) room = Math.min(room, 2 * (dx - circle / 2 - 6));
        if (dy < textHeight(spot) && -dy < textHeight(other)) room = Math.min(room, dx - 12);
      }
      return { ...spot, label: fitName(ctx, view.player?.name ?? `${view.label} vazio`, room, name, display) };
    });
  };
  const single = place(1);
  const places = single.some((p) => p.label.lines.length > 1) ? place(2) : single;
  return { places, noteSize, smallest: Math.min(...places.map((p) => p.label.size)) };
}

/**
 * Altura de cada meio campo. Mais alto, sobra lugar para os nomes, mas a imagem inteira aparece menor na tela:
 * fica a altura em que o menor nome aparece maior. `total`: altura da imagem para uma altura de campo.
 */
function bestHeight(ctx: Ctx, input: ImageInput, w: number, base: number, sizes: Sizes, total: (h: number) => number) {
  let best = { h: base, score: 0 };
  for (let h = base; h <= base * 1.5; h += 20) {
    const smallest = Math.min(
      ...input.teams.map((team, i) => arrange(ctx, input, team, { box: { x: 0, y: 0, w, h }, flip: input.teams.length === 2 && i === 0, ...sizes }).smallest),
    );
    const score = smallest * Math.min(1, STORY / total(h));
    // Só cresce se valer a pena.
    if (score > best.score * 1.05) best = { h, score };
  }
  return best;
}

/** Um time do meio do campo (em cima) ao próprio gol. `flip`: de cabeça para baixo. */
function lineup(ctx: Ctx, input: ImageInput, team: TeamView, { dark, ...options }: LineupOptions) {
  const { showOverall } = input;
  const { circle } = options;
  const { places, noteSize } = arrange(ctx, input, team, options);
  for (const { view, x, cy, label, small } of places) {
    const { player } = view;
    ctx.beginPath();
    ctx.arc(x, cy, circle / 2 - (player ? 0 : 2), 0, 2 * Math.PI);
    if (player) {
      ctx.fillStyle = dark ? DARK_BIB : WHITE;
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

    let y = cy + circle / 2 + 3;
    for (const line of label.lines) {
      write(ctx, line, x, y + (label.size * LINE) / 2, { font: display(label.size), color: WHITE, align: "center" });
      y += label.size * LINE;
    }
    if (small) write(ctx, small, x, y + noteSize / 2, { font: body(noteSize), color: WHITE, align: "center" });
  }
}

function teamTitle(ctx: Ctx, team: TeamView, { showOverall, theme }: ImageInput, { x, y, w, h }: Box) {
  const { text: color } = THEMES[theme];
  write(ctx, team.name, x, y + h / 2, { font: display(44), color });
  if (showOverall) write(ctx, String(team.overall), x + w, y + h / 2, { font: display(48), color, align: "right" });
}

const TITLE = 72;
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
  if (teams.length === 2) return layout(1, 2, 500, crowded ? { circle: 72, name: 36 } : { circle: 88, name: 40 });
  const single = layout(1, teams.length, crowded ? 460 : 400, { circle: crowded ? 56 : 66, name: 34 });
  if (teams.length === 3) return single;
  // De quatro em diante, duas colunas, a não ser que os nomes fiquem bem mais legíveis numa só.
  const double = layout(2, Math.ceil(teams.length / 2), crowded ? 460 : 400, { circle: 60, name: 31 });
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
    lineup(ctx, input, first, { box: { ...box, h: half }, flip: true, dark: false, ...sizes });
    lineup(ctx, input, second, { box: { ...box, y: box.y + half, h: half }, flip: false, dark: true, ...sizes });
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
    lineup(ctx, input, team, { box, flip: false, dark: i % 2 === 1, ...sizes });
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
  const name = (view: SlotView) => fitName(ctx, view.player?.name ?? "vazio", room, size, (s) => body(s, 500));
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
