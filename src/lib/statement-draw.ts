import { BRAND, MARK } from "./brand";
import { inkOn } from "./entry";
import { MONEY_IN_STATEMENT_LOOK, type Look, type Statement, type StatementRow } from "./statement";

/**
 * Where everything on the statement goes: the ticket (an image) and the pages (a PDF). Both are drawn through a
 * Pen, so the same pages are drawn on a canvas to preview them and into the file itself (statement-pdf.ts).
 * Sizes are CSS pixels, y down, text by its baseline.
 */
export interface Pen {
  text: (str: string, x: number, y: number, style?: TextStyle) => void;
  width: (str: string, style?: TextStyle) => number;
  /** an SVG path, from its own grid */
  path: (d: string, look: { x?: number; y?: number; scale?: number; fill?: string; stroke?: string; line?: number }) => void;
  /** what comes next goes on a new page */
  page: () => void;
}

export interface TextStyle {
  size?: number;
  weight?: 400 | 500 | 600;
  color?: string;
  align?: "left" | "center" | "right";
  /** letter spacing, in em */
  spacing?: number;
}

/** Each icon's shapes as SVG paths (24×24, stroked), by name */
export type IconPaths = Map<string, string[]>;

// ——— shapes ———

const n = (v: number) => Number(v.toFixed(3));

function rect(x: number, y: number, w: number, h: number, r = 0): string {
  const c = Math.min(r, w / 2, h / 2);
  if (c <= 0) return `M${n(x)} ${n(y)}H${n(x + w)}V${n(y + h)}H${n(x)}Z`;
  const arc = (dx: number, dy: number) => `a${n(c)} ${n(c)} 0 0 1 ${n(dx)} ${n(dy)}`;
  return `M${n(x + c)} ${n(y)}H${n(x + w - c)}${arc(c, c)}V${n(y + h - c)}${arc(-c, c)}H${n(x + c)}${arc(-c, -c)}V${n(y + c)}${arc(c, -c)}Z`;
}

const circle = (x: number, y: number, r: number) => `M${n(x - r)} ${n(y)}a${n(r)} ${n(r)} 0 1 1 ${n(2 * r)} 0a${n(r)} ${n(r)} 0 1 1 ${n(-2 * r)} 0Z`;

const polygon = (points: string) => `M${points.split(" ").map((p) => p.replace(",", " ")).join("L")}Z`;

function coin(pen: Pen, x: number, y: number, size: number) {
  // the mark's own grid puts the coin 13 in from each side, 38 across
  const scale = size / 38;
  const at = { x: x - 13 * scale, y: y - 13 * scale, scale };
  pen.path(polygon(MARK.coin), { ...at, fill: BRAND.gold, stroke: BRAND.gold, line: 2 });
  pen.path(polygon(MARK.rim), { ...at, stroke: "#a98a49", line: 1 });
  pen.path(MARK.g, { ...at, stroke: BRAND.ink, line: 3.4 });
}

/** An icon on a disc of its colour */
function disc(pen: Pen, icons: IconPaths, look: Look, x: number, y: number, size: number) {
  pen.path(circle(x + size / 2, y + size / 2, size / 2), { fill: look.color });
  const glyph = size * 0.52;
  const gap = (size - glyph) / 2;
  for (const d of icons.get(look.icon) ?? icons.get("Package") ?? []) pen.path(d, { x: x + gap, y: y + gap, scale: glyph / 24, stroke: inkOn(look.color), line: 2.1 });
}

// ——— text that fits ———

/** Cut to a width, with "…" */
function fit(pen: Pen, str: string, max: number, style: TextStyle): string {
  if (pen.width(str, style) <= max) return str;
  const letters = [...str];
  while (letters.length > 1 && pen.width(`${letters.join("").trimEnd()}…`, style) > max) letters.pop();
  return `${letters.join("").trimEnd()}…`;
}

/** In as many lines as it takes, up to `most` */
function wrap(pen: Pen, str: string, max: number, most: number, style: TextStyle): string[] {
  const out: string[] = [];
  let line = "";
  for (const word of str.split(" ")) {
    const next = line ? `${line} ${word}` : word;
    if (line && pen.width(next, style) > max) {
      out.push(line);
      line = word;
    } else line = next;
  }
  if (line) out.push(line);
  const shown = out.length > most ? [...out.slice(0, most - 1), out.slice(most - 1).join(" ")] : out;
  return shown.map((l) => fit(pen, l, max, style));
}

/** An amount with its cents drawn smaller, as everywhere in the app; a smaller size when it wouldn't fit. */
function money(pen: Pen, amount: string, x: number, y: number, { size, max, align = "left", color }: { size: number; max: number; align?: "left" | "center" | "right"; color: string }) {
  const m = /^(.*?)([.,]\d{2})(\D*)$/.exec(amount);
  const parts = m ? [{ str: m[1], k: 1 }, { str: m[2], k: 0.58 }, { str: m[3].trim(), k: 0.58 }] : [{ str: amount, k: 1 }];
  const measure = (s: number) => parts.map(({ str, k }) => (str ? pen.width(str, { size: s * k, weight: 600, spacing: -0.022 }) : 0));
  const sum = (w: number[]) => w.reduce((a, b) => a + b, 0) + (m?.[3].trim() ? size * 0.12 : 0);
  let s = size;
  while (s > 14 && sum(measure(s)) > max) s -= 1;
  const widths = measure(s);
  let at = x - (align === "right" ? sum(widths) : align === "center" ? sum(widths) / 2 : 0);
  parts.forEach(({ str, k }, i) => {
    if (i === 2 && str) at += size * 0.12;
    if (str) pen.text(str, at, y, { size: s * k, weight: 600, spacing: -0.022, color });
    at += widths[i];
  });
}

// ——— the ticket ———

export const TICKET_WIDTH = 540;
const DARK = { bg: "#09090b", card: "#17171c", ink: "#f4f1ea", soft: "#bdb8ad", muted: "#85817a", line: "#2f2f34", gold: BRAND.gold, none: "#232329" };
const RAMP = ["#3a3120", "#5c4a24", "#836828", "#ad8a33", "#d4ad4c", "#f0cf7a"];
/** past this many categories, the smallest go in one line */
const MOST_CATEGORIES = 6;

/** The period at a glance, on the app's own ticket. Returns how tall it came out: draw it once to learn that, then for real. */
export function drawTicket(pen: Pen, s: Statement, icons: IconPaths): number {
  const L = 36;
  const R = TICKET_WIDTH - 36;
  const mid = TICKET_WIDTH / 2;
  const inL = L + 28;
  const inR = R - 28;
  const card = (y: number, h: number) => pen.path(rect(L, y - 0.5, R - L, h + 1), { fill: DARK.card });
  const tear = (y: number) => {
    card(y, 24);
    for (let x = L + 22; x < R - 22; x += 11) pen.path(rect(x, y + 11.25, 6, 1.5), { fill: "#45454a" });
    for (const x of [L, R]) pen.path(circle(x, y + 12, 12), { fill: DARK.bg });
    return y + 24;
  };

  coin(pen, mid - 32, 30, 64);
  pen.path(`M${mid} 106L${mid + 11} 117H${mid - 11}Z`, { fill: DARK.gold });

  // the head: what it adds up to
  const top = 117;
  const only = s.only ? wrap(pen, s.only, inR - inL, 2, { size: 14, weight: 500 }) : [];
  const spread = s.strip.values.length > 1;
  const total = top + 145;
  const stripTop = total + 38 + (only.length ? 12 + only.length * 20 : 0);
  const headEnd = spread ? stripTop + 40 + 46 : stripTop - 6;
  const cap = (y: number, ry: number) => `M${L} ${top + 26}A26 ${ry} 0 0 1 ${L + 26} ${y}H${R - 26}A26 ${ry} 0 0 1 ${R} ${top + 26}V${headEnd + 0.5}H${L}Z`;
  pen.path(cap(top, 26), { fill: DARK.gold });
  pen.path(cap(top + 3, 23), { fill: DARK.card });
  pen.text(fit(pen, s.period, inR - inL, { size: 19 }), mid, top + 48, { size: 19, color: DARK.soft, align: "center" });
  money(pen, s.total.amount, mid, total, { size: 84, max: inR - inL, align: "center", color: DARK.ink });
  only.forEach((line, i) => pen.text(line, mid, total + 38 + i * 20, { size: 14, weight: 500, color: DARK.gold, align: "center" }));
  if (spread) {
    const { values, ends } = s.strip;
    const peak = Math.max(...values, 0);
    const step = (inR - inL) / values.length;
    const gap = Math.min(3, step * 0.2);
    values.forEach((v, i) => {
      // by its square root, so one huge day (rent) doesn't make the others all look the same
      const color = v > 0 ? RAMP[Math.min(5, Math.floor(Math.sqrt(v / peak) * 5.99))] : DARK.none;
      pen.path(rect(inL + i * step + gap / 2, stripTop, step - gap, 40, 4), { fill: color });
    });
    pen.text(ends[0], inL, stripTop + 60, { size: 13, color: DARK.muted });
    pen.text(ends[1], inR, stripTop + 60, { size: 13, color: DARK.muted, align: "right" });
  }

  // three facts
  let y = tear(headEnd);
  card(y, 76);
  const cell = (R - L) / s.facts.length;
  s.facts.forEach((x, i) => {
    const at = L + cell * (i + 0.5);
    if (i > 0) pen.path(rect(L + cell * i, y + 8, 1, 60), { fill: DARK.line });
    pen.text(fit(pen, x.label, cell - 16, { size: 14 }), at, y + 30, { size: 14, color: DARK.muted, align: "center" });
    pen.text(fit(pen, x.value, cell - 12, { size: 19, weight: 500 }), at, y + 56, { size: 19, weight: 500, color: DARK.ink, align: "center" });
  });
  y = tear(y + 76);

  // where it went
  const all = s.categories.length <= MOST_CATEGORIES;
  const shown = all ? s.categories : s.categories.slice(0, MOST_CATEGORIES - 1);
  const rest = all ? null : s.others(shown.length);
  const amounts = [...shown.map((c) => c.amount), ...(rest ? [rest.amount] : [])];
  const strong: TextStyle = { size: 17, weight: 600 };
  const room = inR - inL - 54 - Math.max(...amounts.map((a) => pen.width(a, strong)), 0) - 16;
  const listed = 12 + amounts.length * 60 + 18;
  card(y, listed);
  let row = y + 12;
  const line = (name: string, amount: string, color: string, dy: number) => {
    pen.text(fit(pen, name, room, { size: 17, weight: 500 }), inL + 54, row + dy, { size: 17, weight: 500, color });
    pen.text(amount, inR, row + 36, { ...strong, color: DARK.ink, align: "right" });
  };
  for (const c of shown) {
    disc(pen, icons, c.look, inL, row + 11, 38);
    line(c.name, c.amount, DARK.ink, c.part > 0 ? 28 : 36);
    if (c.part > 0) pen.path(rect(inL + 54, row + 39, Math.max(5, room * c.part), 5, 2.5), { fill: c.look.color });
    row += 60;
  }
  if (rest) {
    pen.path(circle(inL + 19, row + 30, 19), { fill: DARK.none });
    pen.text(`+${s.categories.length - shown.length}`, inL + 19, row + 34.5, { size: 13, color: DARK.soft, align: "center" });
    line(rest.label, rest.amount, DARK.soft, 36);
  }
  y += listed;

  // where it was torn off
  const teeth = 20;
  const tooth = (R - L) / teeth;
  pen.path(`M${L} ${n(y - 0.5)}H${R}V${n(y)}${Array.from({ length: teeth }, (_, i) => `L${n(R - (i + 0.5) * tooth)} ${n(y + 12)}L${n(R - (i + 1) * tooth)} ${n(y)}`).join("")}Z`, { fill: DARK.card });
  pen.text(s.footer, mid, y + 50, { size: 14, color: DARK.muted, align: "center" });
  return Math.ceil(y + 78);
}

// ——— the pages ———

const PAPER = { ink: "#17171c", soft: "#57524a", muted: "#7d776c", faint: "#938d81", rule: "#cfc7b6", line: "#ebe6da", green: "#17794a", tint: "#f7efdc", band: "#131316", bandInk: "#f4f1ea", bandSoft: "#a8a397", bandGold: "#f3d894" };
const ROW = 25;

export interface Paper {
  width: number;
  height: number;
}

/** Canada and the US print on Letter, everyone else on A4. */
export const paperFor = (currency: string): Paper => (["CAD", "USD"].includes(currency) ? { width: 816, height: 1056 } : { width: 794, height: 1123 });

/**
 * Every expense, by category with a subtotal for each, and the total at the end. Returns how many pages it took:
 * they say "Page 1 of 3", so it's drawn once to count them (on a pen that only measures) and then for real.
 */
export function drawPages(pen: Pen, s: Statement, icons: IconPaths, paper: Paper, pages: number): number {
  const L = 52;
  const R = paper.width - 52;
  const bottom = paper.height - 62;
  let page = 0;
  let y = 0;

  const start = () => {
    pen.page();
    page++;
    pen.text(s.footer, L, paper.height - 32, { size: 10.5, color: PAPER.faint });
    pen.text(s.pageOf(page, pages), R, paper.height - 32, { size: 10.5, color: PAPER.faint, align: "right" });
    if (page === 1) return;
    coin(pen, L, 40, 26);
    pen.text("Gelbien", L + 36, 59, { size: 17, weight: 600, color: PAPER.ink });
    pen.text(fit(pen, s.period, 320, { size: 12.5, weight: 500 }), R, 58, { size: 12.5, weight: 500, color: PAPER.soft, align: "right" });
    y = 96;
  };

  // ——— the band: what this is and what it adds up to ———
  start();
  const only = s.only ? wrap(pen, s.only, R - L, 3, { size: 12, weight: 500 }) : [];
  const band = 174 + (only.length ? 6 + only.length * 17 : 0);
  pen.path(rect(0, 0, paper.width, band), { fill: PAPER.band });
  coin(pen, L, 34, 30);
  pen.text("Gelbien", L + 41, 55, { size: 17, weight: 600, color: PAPER.bandInk });
  pen.text(s.total.label, R, 64, { size: 12, color: PAPER.bandSoft, align: "right" });
  money(pen, s.total.amount, R, 118, { size: 50, max: 300, align: "right", color: PAPER.bandGold });
  pen.text(s.total.note, R, 144, { size: 12, color: PAPER.bandSoft, align: "right" });
  let title = 34;
  while (title > 20 && pen.width(s.period, { size: title, weight: 600, spacing: -0.03 }) > R - L - 320) title--;
  pen.text(fit(pen, s.period, R - L - 310, { size: title, weight: 600, spacing: -0.03 }), L, 118, { size: title, weight: 600, spacing: -0.03, color: PAPER.bandInk });
  pen.text(fit(pen, s.byline, R - L - 240, { size: 12 }), L, 144, { size: 12, color: PAPER.bandSoft });
  only.forEach((line, i) => pen.text(line, L, 168 + i * 17, { size: 12, weight: 500, color: BRAND.gold }));
  y = band + 26;

  // ——— the columns: as wide as what's in them, the description takes the rest ———
  const body: TextStyle = { size: 12.5 };
  const strong: TextStyle = { size: 12.5, weight: 500 };
  const sections = [
    ...s.categories.map((c) => ({ ...c, note: "", color: PAPER.ink })),
    ...(s.moneyIn ? [{ name: s.moneyIn.label, look: MONEY_IN_STATEMENT_LOOK, amount: s.moneyIn.amount, share: "", part: 0, rows: s.moneyIn.rows, note: s.moneyIn.note, color: PAPER.green }] : []),
  ];
  const rows = sections.flatMap((c) => c.rows);
  const widest = (values: string[], style: TextStyle, from: number, to: number) => Math.min(to, Math.max(from, ...values.map((v) => pen.width(v, style))));
  const dateW = widest(rows.map((r) => r.date), body, 40, 130) + 16;
  const merchantW = widest(rows.map((r) => r.merchant), body, 0, 168) + 16;
  const paymentW = widest(rows.map((r) => r.payment), body, 0, 150) + 16;
  const amountW = Math.max(widest(rows.map((r) => r.amount), strong, 60, 200), widest(sections.map((c) => c.amount), { size: 15, weight: 600 }, 60, 200));
  const nameW = widest(sections.map((c) => c.name), { size: 15, weight: 600 }, 90, 220);
  const paymentX = R - amountW - paymentW;
  const merchantX = paymentX - merchantW;

  for (const c of sections) {
    const header = (again: boolean) => {
      disc(pen, icons, c.look, L, y, 26);
      const name = fit(pen, c.name, nameW, { size: 15, weight: 600 });
      pen.text(name, L + 37, y + 18, { size: 15, weight: 600, color: PAPER.ink });
      if (again) pen.text(s.continued, L + 37 + pen.width(name, { size: 15, weight: 600 }) + 8, y + 18, { size: 12, color: PAPER.faint });
      else {
        const from = L + 37 + nameW + 14;
        const to = R - amountW - 62;
        if (c.part > 0) pen.path(rect(from, y + 10.5, Math.max(4, (to - from) * c.part), 5, 2.5), { fill: c.look.color });
        if (c.note) pen.text(c.note, from, y + 17.5, { size: 12, color: PAPER.faint });
        pen.text(c.share, R - amountW - 14, y + 17.5, { size: 12.5, color: PAPER.faint, align: "right" });
        pen.text(c.amount, R, y + 18, { size: 15, weight: 600, color: c.color, align: "right" });
      }
      pen.path(rect(L, y + 34, R - L, 1), { fill: PAPER.rule });
      y += 35;
    };
    // never a title alone at the foot of a page
    if (y + 35 + Math.min(2, c.rows.length) * ROW > bottom) start();
    header(false);
    c.rows.forEach((r: StatementRow, i) => {
      if (y + ROW > bottom) {
        start();
        header(true);
      }
      const base = y + 17;
      pen.text(r.date, L, base, { ...body, color: PAPER.muted });
      pen.text(fit(pen, r.title, (r.merchant ? merchantX : r.payment ? paymentX : R - amountW) - L - dateW - 14, body), L + dateW, base, { ...body, color: PAPER.ink });
      if (r.merchant) pen.text(fit(pen, r.merchant, merchantW - 14, body), merchantX, base, { ...body, color: PAPER.soft });
      if (r.payment) pen.text(fit(pen, r.payment, paymentW - 14, body), paymentX, base, { ...body, color: PAPER.soft });
      pen.text(r.amount, R, base, { ...strong, color: r.positive ? PAPER.green : PAPER.ink, align: "right" });
      y += ROW;
      if (i < c.rows.length - 1) pen.path(rect(L, y - 0.5, R - L, 0.75), { fill: PAPER.line });
    });
    y += 22;
  }

  // ——— the total ———
  if (y + 60 > bottom) start();
  y += 4;
  pen.path(rect(L, y, R - L, 56, 14), { fill: PAPER.tint });
  pen.text(s.total.label, L + 22, y + 33.5, { size: 15, weight: 500, color: PAPER.ink });
  const labelW = pen.width(s.total.label, { size: 15, weight: 500 });
  money(pen, s.total.amount, R - 22, y + 36.5, { size: 26, max: 260, align: "right", color: PAPER.ink });
  pen.text(fit(pen, s.period, R - L - 44 - labelW - 280, { size: 12.5 }), L + 22 + labelW + 12, y + 33.5, { size: 12.5, color: PAPER.muted });
  return page;
}

// ——— on a canvas ———

/** `ctx` says where to draw now; null only measures. */
export function canvasPen(family: string, ctx: () => CanvasRenderingContext2D | null, page: () => void = () => undefined): Pen {
  const ruler = document.createElement("canvas").getContext("2d")!;
  const font = ({ size = 12.5, weight = 400 }: TextStyle) => `${weight} ${size}px ${family}`;
  const width = (str: string, style: TextStyle = {}) => {
    ruler.font = font(style);
    if (!style.spacing) return ruler.measureText(str).width;
    return [...str].reduce((a, letter) => a + ruler.measureText(letter).width + style.spacing! * (style.size ?? 12.5), 0);
  };
  return {
    page,
    width,
    text: (str, x, y, style = {}) => {
      const c = ctx();
      if (!c) return;
      const { align = "left", size = 12.5, spacing = 0, color = "#000" } = style;
      let at = x - (align === "right" ? width(str, style) : align === "center" ? width(str, style) / 2 : 0);
      c.font = font(style);
      c.fillStyle = color;
      c.textBaseline = "alphabetic";
      if (!spacing) return c.fillText(str, at, y);
      // Letter by letter: not every browser's canvas can space them, and the PDF's letters go by their own width too
      // (kerning on top of this would make a 7 and a 6 touch).
      ruler.font = font(style);
      for (const letter of str) {
        c.fillText(letter, at, y);
        at += ruler.measureText(letter).width + spacing * size;
      }
    },
    path: (d, { x = 0, y = 0, scale = 1, fill, stroke, line = 1 }) => {
      const c = ctx();
      if (!c) return;
      const shape = new Path2D(d);
      c.save();
      c.translate(x, y);
      c.scale(scale, scale);
      if (fill) {
        c.fillStyle = fill;
        c.fill(shape);
      }
      if (stroke) {
        c.strokeStyle = stroke;
        c.lineWidth = line;
        c.lineCap = c.lineJoin = "round";
        c.stroke(shape);
      }
      c.restore();
    },
  };
}

export interface Picture {
  blob: Blob;
  width: number;
  height: number;
}

function canvasOf(width: number, height: number, scale: number, background: string) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("no canvas");
  ctx.scale(scale, scale);
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, width, height);
  return { canvas, ctx };
}

async function toPicture(canvas: HTMLCanvasElement, width: number, height: number): Promise<Picture> {
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/png"));
  canvas.width = canvas.height = 0;
  if (!blob) throw new Error("no image");
  return { blob, width, height };
}

/** The ticket as a PNG, twice its size so it stays sharp. */
export async function ticketImage(s: Statement, icons: IconPaths, family: string): Promise<Picture> {
  const height = drawTicket(canvasPen(family, () => null), s, icons);
  const { canvas, ctx } = canvasOf(TICKET_WIDTH, height, 2, DARK.bg);
  drawTicket(canvasPen(family, () => ctx), s, icons);
  return toPicture(canvas, TICKET_WIDTH, height);
}

/** The first pages as pictures, to see them before they're saved, and how many there are in all. */
export async function pagePreviews(s: Statement, icons: IconPaths, paper: Paper, family: string, most: number): Promise<{ pictures: Picture[]; pages: number }> {
  const pages = drawPages(canvasPen(family, () => null), s, icons, paper, 1);
  const sheets: ReturnType<typeof canvasOf>[] = [];
  let at = -1;
  const pen = canvasPen(
    family,
    () => sheets[at]?.ctx ?? null,
    () => {
      at++;
      if (at < most) sheets.push(canvasOf(paper.width, paper.height, 1.5, "#ffffff"));
    },
  );
  drawPages(pen, s, icons, paper, pages);
  return { pictures: await Promise.all(sheets.map((x) => toPicture(x.canvas, paper.width, paper.height))), pages };
}

/**
 * Arcs spelled out: icons write them packed ("a2 2 0 00-2 2": the two flags need no space before what follows),
 * which browsers read and pdf-lib doesn't.
 */
export function spellArcs(d: string): string {
  return d.replace(/([aA])([^a-zA-Z]*)/g, (_, command: string, args: string) => {
    const out: string[] = [];
    let rest = args;
    while ((rest = rest.replace(/^[\s,]+/, ""))) {
      // radius, radius, rotation, flag, flag, x, y
      const flag = out.length % 7 === 3 || out.length % 7 === 4;
      const next = (flag ? /^[01]/ : /^[-+]?(\d+\.?\d*|\.\d+)/).exec(rest)?.[0];
      if (!next) break;
      out.push(next);
      rest = rest.slice(next.length);
    }
    return command + out.join(" ");
  });
}

/** An icon on the page as paths any pen can draw. */
export function svgPaths(svg: SVGSVGElement): string[] {
  return [...svg.children].flatMap((el) => {
    const v = (name: string) => Number(el.getAttribute(name) ?? 0);
    switch (el.tagName.toLowerCase()) {
      case "path":
        return [spellArcs(el.getAttribute("d") ?? "")];
      case "circle":
        return [circle(v("cx"), v("cy"), v("r"))];
      case "ellipse":
        return [`M${v("cx") - v("rx")} ${v("cy")}a${v("rx")} ${v("ry")} 0 1 1 ${2 * v("rx")} 0a${v("rx")} ${v("ry")} 0 1 1 ${-2 * v("rx")} 0Z`];
      case "rect":
        return [rect(v("x"), v("y"), v("width"), v("height"), v("rx") || v("ry"))];
      case "line":
        return [`M${v("x1")} ${v("y1")}L${v("x2")} ${v("y2")}`];
      case "polyline":
      case "polygon": {
        const points = (el.getAttribute("points") ?? "").trim().split(/[\s,]+/);
        const pairs = points.flatMap((p, i) => (i % 2 ? [] : [`${p} ${points[i + 1]}`]));
        return [`M${pairs.join("L")}${el.tagName.toLowerCase() === "polygon" ? "Z" : ""}`];
      }
      default:
        return [];
    }
  });
}
