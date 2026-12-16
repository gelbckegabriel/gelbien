import { BRAND, MARK } from "./brand";
import { MONEY_IN_LOOK, REST_COLOR } from "./defaults";
import type { Picked } from "./expense-list";
import type { Formatters, TFn } from "./i18n";
import type { Category, MoneyIn, Transaction } from "./types";
import { monthOf, round2 } from "./utils";

/** More than this and a picture stops being readable (and phones run out of memory): the CSV takes over. */
export const STATEMENT_MAX = 400;
/** Lines per image: the most that keeps one within what phones can draw (iOS stops at 16.7 million pixels) */
const PER_PAGE = 90;

export interface StatementLine {
  kind: "expense" | "in";
  date: string;
  /** only over several months, where "Dec 15" alone could be any year's */
  year: string;
  title: string;
  details: string;
  payment: string;
  amount: string;
  positive: boolean;
  look: { icon: string; color: string };
}

/** Everything the statement says, worded and formatted: drawStatement only places it. */
export interface Statement {
  title: string;
  period: string;
  facts: { label: string; value: string }[];
  /** which filters were on, when some were */
  only: string | null;
  columns: { date: string; description: string; payment: string; amount: string };
  pages: StatementLine[][];
  moneyInLabel: string;
  byCategory: string;
  categories: { name: string; color: string; amount: string }[];
  total: { label: string; amount: string; note: string };
  footer: string;
  pageOf: (n: number) => string;
}

export function buildStatement({
  rows,
  ins,
  month,
  picked,
  query,
  looks,
  name,
  today,
  t,
  f,
}: {
  /** as listed */
  rows: Transaction[];
  ins: MoneyIn[];
  /** null for all time */
  month: string | null;
  picked: Picked;
  query: string;
  looks: Map<string, Category>;
  /** whose expenses these are */
  name: string;
  today: string;
  t: TFn;
  f: Formatters;
}): Statement {
  const dates = [...rows, ...ins].map((x) => x.date).sort();
  const [first, last] = [monthOf(dates[0] ?? today), monthOf(dates.at(-1) ?? today)];
  const period = month ? f.monthLong(month) : first === last ? f.monthLong(first) : `${f.monthLong(first)} – ${f.monthLong(last)}`;
  const day = (date: string) => ({ date: f.dateShort(date), year: month ? "" : date.slice(0, 4) });
  const line = (details: string[], title: string) => details.filter((d) => d && d !== title).join(" · ");

  const lines: StatementLine[] = [
    ...rows.map((tx): StatementLine => {
      const title = tx.description || tx.merchant || tx.subcategory || tx.category;
      const look = looks.get(tx.category);
      return {
        kind: "expense",
        ...day(tx.date),
        title,
        details: line([tx.category, tx.merchant], title),
        payment: tx.payment,
        amount: tx.amount < 0 ? f.moneySigned(-tx.amount) : f.money(tx.amount),
        positive: tx.amount < 0,
        look: { icon: look?.icon ?? "Package", color: look?.color ?? REST_COLOR },
      };
    }),
    ...ins.map((m): StatementLine => {
      const kind = t(`in.kind.${m.kind}`);
      const title = m.description || m.from || kind;
      return { kind: "in", ...day(m.date), title, details: line([kind, m.from], title), payment: "", amount: `+${f.money(m.amount)}`, positive: true, look: MONEY_IN_LOOK[m.kind] };
    }),
  ];
  const pages: StatementLine[][] = [];
  for (let i = 0; i < lines.length; i += PER_PAGE) pages.push(lines.slice(i, i + PER_PAGE));

  const sums = new Map<string, number>();
  for (const tx of rows) sums.set(tx.category, (sums.get(tx.category) ?? 0) + tx.amount);
  const only = [
    picked.categories.join(", "),
    picked.priorities.map((p) => t(`priority.${p}`)).join(", "),
    picked.payments.join(", "),
    query.trim() && `“${query.trim()}”`,
  ].filter(Boolean);

  return {
    title: t("st.title"),
    period,
    facts: [
      { label: t("st.name"), value: name },
      { label: t("st.period"), value: period },
      { label: t("st.issued"), value: `${f.dateShort(today)} ${today.slice(0, 4)}` },
    ].filter((x) => x.value),
    only: only.length > 0 ? t("st.only", { filters: only.join(" · ") }) : null,
    columns: { date: t("exp.col.date"), description: t("exp.col.description"), payment: t("exp.col.payment"), amount: t("exp.col.amount") },
    pages: pages.length > 0 ? pages : [[]],
    moneyInLabel: t("in.row"),
    byCategory: t("st.byCategory"),
    categories: [...sums.entries()].sort((a, b) => b[1] - a[1]).map(([cat, v]) => ({ name: cat, color: looks.get(cat)?.color ?? REST_COLOR, amount: f.money(round2(v)) })),
    total: {
      label: t("st.total"),
      amount: f.money(round2(rows.reduce((a, x) => a + x.amount, 0))),
      note: rows.length === 1 ? t("exp.countOne") : t("exp.count", { count: rows.length }),
    },
    footer: t("st.footer"),
    pageOf: (n) => t("st.page", { n, total: Math.max(1, pages.length) }),
  };
}

// ——— Drawing ———

// Sizes are in CSS pixels, drawn at twice that so text stays crisp when zoomed or printed.
const SCALE = 2;
const W = 760;
const M = 48;
const ROW = 42;
const PAPER = { bg: "#fffdf8", ink: "#1b1a17", soft: "#57534a", muted: "#857f72", line: "#ece5d6", gold: "#a27a24", good: "#17794a", tint: "#f7efdc" };
const COL = { title: M + 112, payment: W - M - 236 };

export interface StatementImage {
  blob: Blob;
  width: number;
  height: number;
}

export const iconKey = (look: { icon: string; color: string }) => `${look.icon}|${look.color}`;

/** The statement as PNG images, one per page. `icons` holds each look's icon (by iconKey), in its colour. */
export async function drawStatement(s: Statement, icons: Map<string, CanvasImageSource>, font: string): Promise<StatementImage[]> {
  const out: StatementImage[] = [];
  // one at a time: each canvas is tens of megabytes
  for (let i = 0; i < s.pages.length; i++) {
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("no canvas");
    // once to learn the height, once for real
    const height = drawPage(ctx, s, i, icons, font);
    canvas.width = W * SCALE;
    canvas.height = height * SCALE;
    ctx.scale(SCALE, SCALE);
    ctx.fillStyle = PAPER.bg;
    ctx.fillRect(0, 0, W, height);
    drawPage(ctx, s, i, icons, font);
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/png"));
    canvas.width = canvas.height = 0;
    if (!blob) throw new Error("no image");
    out.push({ blob, width: W, height });
  }
  return out;
}

/** Draws one page from the top and says how tall it came out. */
function drawPage(ctx: CanvasRenderingContext2D, s: Statement, index: number, icons: Map<string, CanvasImageSource>, font: string): number {
  const lines = s.pages[index];
  const last = index === s.pages.length - 1;
  const right = W - M;

  const text = (str: string, x: number, y: number, { size = 13, weight = 400, color = PAPER.ink, align = "left" as CanvasTextAlign, max = Infinity } = {}) => {
    ctx.font = `${weight} ${size}px ${font}`;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.textBaseline = "alphabetic";
    let shown = str;
    while (shown && ctx.measureText(shown).width > max) shown = shown.slice(0, -2).trimEnd() + "…";
    ctx.fillText(shown, x, y);
  };
  const rule = (y: number, color = PAPER.line, h = 1) => {
    ctx.fillStyle = color;
    ctx.fillRect(M, y, W - 2 * M, h);
  };
  const box = (x: number, y: number, w: number, h: number, r: number, color: string) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
    ctx.fill();
  };

  // who it's from, what it is
  drawMark(ctx, M, 40, 38);
  text("Gelbien", M + 50, 66, { size: 20, weight: 600 });
  text(s.title, right, 57, { size: 18, weight: 600, align: "right" });
  text(s.period, right, 77, { size: 13, color: PAPER.muted, align: "right" });
  rule(100, BRAND.gold, 2);
  let y = 102;

  if (index === 0) {
    const w = (W - 2 * M) / s.facts.length;
    s.facts.forEach((x, i) => {
      text(x.label, M + i * w, y + 28, { size: 11, color: PAPER.muted });
      text(x.value, M + i * w, y + 47, { size: 14, weight: 500, max: w - 16 });
    });
    y += 66;
    if (s.only) {
      ctx.font = `400 12px ${font}`;
      const wrapped = wrap(ctx, s.only, W - 2 * M - 28);
      box(M, y, W - 2 * M, 16 + wrapped.length * 17, 10, PAPER.tint);
      wrapped.forEach((l, i) => text(l, M + 14, y + 21 + i * 17, { size: 12, color: PAPER.gold, weight: 500 }));
      y += 16 + wrapped.length * 17 + 4;
    }
  }

  y += 26;
  text(s.columns.date, M, y, { size: 11, color: PAPER.muted });
  text(s.columns.description, M + 74, y, { size: 11, color: PAPER.muted });
  text(s.columns.payment, COL.payment, y, { size: 11, color: PAPER.muted });
  text(s.columns.amount, right, y, { size: 11, color: PAPER.muted, align: "right" });
  y += 10;
  rule(y);

  lines.forEach((l, i) => {
    const before = lines[i - 1] ?? s.pages[index - 1]?.at(-1);
    if (l.kind === "in" && before?.kind !== "in") {
      // money in is listed apart: it's not part of the total
      y += 30;
      text(s.moneyInLabel, M, y, { size: 13, weight: 600 });
      y += 10;
      rule(y);
    }
    // the date is said once per day
    if (i === 0 || before?.date !== l.date || before.year !== l.year || before.kind !== l.kind) {
      text(l.date, M, y + (l.year ? 20 : 26), { size: 12, color: PAPER.soft, max: 70 });
      if (l.year) text(l.year, M, y + 33, { size: 10, color: PAPER.muted });
    }
    box(M + 74, y + 8, 26, 26, 8, `${l.look.color}24`);
    const icon = icons.get(iconKey(l.look));
    if (icon) ctx.drawImage(icon, M + 74 + 6, y + 14, 14, 14);
    const room = COL.payment - COL.title - 14;
    text(l.title, COL.title, y + (l.details ? 19 : 26), { size: 13, weight: 500, max: room });
    if (l.details) text(l.details, COL.title, y + 33, { size: 11, color: PAPER.muted, max: room });
    text(l.payment, COL.payment, y + 26, { size: 12, color: PAPER.soft, max: 130 });
    text(l.amount, right, y + 26, { size: 13, weight: 500, align: "right", color: l.positive ? PAPER.good : PAPER.ink });
    y += ROW;
    rule(y - 0.5, PAPER.line, 0.5);
  });

  if (last) {
    y += 36;
    const left = 330;
    const top = y;
    text(s.byCategory, M, y, { size: 13, weight: 600 });
    y += 8;
    for (const c of s.categories) {
      y += 23;
      ctx.fillStyle = c.color;
      ctx.beginPath();
      ctx.arc(M + 4, y - 4, 4, 0, Math.PI * 2);
      ctx.fill();
      text(c.name, M + 18, y, { size: 12.5, max: left - 120 });
      text(c.amount, M + left, y, { size: 12.5, align: "right", color: PAPER.soft });
    }
    // the total, in the app's own black and gold
    const w = 250;
    box(right - w, top - 14, w, 104, 16, BRAND.ink);
    text(s.total.label, right - w + 22, top + 16, { size: 12, color: "#bdb8ad" });
    let size = 30;
    ctx.font = `600 ${size}px ${font}`;
    while (size > 16 && ctx.measureText(s.total.amount).width > w - 44) ctx.font = `600 ${--size}px ${font}`;
    text(s.total.amount, right - w + 22, top + 50, { size, weight: 600, color: "#f3d894" });
    text(s.total.note, right - w + 22, top + 72, { size: 12, color: "#85817a" });
    y = Math.max(y, top + 90);
  }

  y += 34;
  rule(y);
  text(s.footer, M, y + 24, { size: 11, color: PAPER.muted });
  if (s.pages.length > 1) text(s.pageOf(index + 1), right, y + 24, { size: 11, color: PAPER.muted, align: "right" });
  return Math.ceil(y + 50);
}

/** The coin on its dark tile (lib/brand.ts, a 64×64 grid) */
function drawMark(ctx: CanvasRenderingContext2D, x: number, y: number, size: number) {
  const polygon = (points: string) => new Path2D(`M${points.split(" ").join("L")}Z`);
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size / 64, size / 64);
  ctx.fillStyle = BRAND.ink;
  ctx.beginPath();
  ctx.roundRect(0, 0, 64, 64, 16);
  ctx.fill();
  ctx.fillStyle = BRAND.gold;
  ctx.fill(polygon(MARK.coin));
  ctx.strokeStyle = BRAND.ink;
  ctx.lineWidth = 3.4;
  ctx.lineCap = ctx.lineJoin = "round";
  ctx.stroke(new Path2D(MARK.g));
  ctx.restore();
}

function wrap(ctx: CanvasRenderingContext2D, str: string, max: number): string[] {
  const out: string[] = [];
  let line = "";
  for (const word of str.split(" ")) {
    const next = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(next).width > max) {
      out.push(line);
      line = word;
    } else line = next;
  }
  return line ? [...out, line] : out;
}
