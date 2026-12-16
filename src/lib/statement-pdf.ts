import fontkit from "@pdf-lib/fontkit";
import {
  beginText, endText, LineCapStyle, LineJoinStyle, PDFDocument, popGraphicsState, pushGraphicsState, rgb, setCharacterSpacing, setFillingColor, setFontAndSize, setLineJoin, setTextMatrix, showText,
  type PDFFont, type PDFPage,
} from "pdf-lib";
import type { Statement } from "./statement";
import { drawPages, type IconPaths, type Paper, type Pen, type TextStyle } from "./statement-draw";

// Loaded only when a PDF is made (import() in export.tsx): the library and the fonts are a few hundred kilobytes.

/** CSS pixels to points */
const K = 0.75;
const WEIGHTS = { 400: "Regular", 500: "Medium", 600: "SemiBold" } as const;

const color = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  return rgb(r, g, b);
};

/** The pages as a PDF: real text (to search and copy) in the app's font, shapes that stay sharp at any size. */
export async function statementPdf(s: Statement, icons: IconPaths, paper: Paper, { family, language }: { /** the page's font, for what the PDF's doesn't have */ family: string; language: string }): Promise<Blob> {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const fonts = {} as Record<keyof typeof WEIGHTS, PDFFont>;
  const sets = {} as Record<keyof typeof WEIGHTS, Set<number>>;
  await Promise.all(
    ([400, 500, 600] as const).map(async (w) => {
      const file = await fetch(`/fonts/Geist-${WEIGHTS[w]}.ttf`);
      if (!file.ok) throw new Error(`font ${file.status}`);
      // no ligatures: "fi" drawn as one letter can't always be found when searching
      fonts[w] = await doc.embedFont(await file.arrayBuffer(), { subset: true, features: { liga: false } });
      sets[w] = new Set(fonts[w].getCharacterSet());
    }),
  );
  doc.setTitle(`${s.title}, ${s.period}`, { showInWindowTitleBar: true });
  doc.setCreator("Gelbien");
  doc.setProducer("Gelbien");
  doc.setLanguage(language);

  let page: PDFPage | null = null;
  let keys = {} as Record<keyof typeof WEIGHTS, ReturnType<PDFPage["node"]["newFontDictionary"]>>;
  // emoji and other scripts in what people typed: drawn by the browser and placed as pictures
  const pictures: (() => Promise<void>)[] = [];
  const clean = (str: string) => str.replace(/[   \t\n\r]/g, " ");
  const has = (str: string, weight: keyof typeof WEIGHTS) => [...str].every((c) => sets[weight].has(c.codePointAt(0)!));
  const ruler = document.createElement("canvas").getContext("2d")!;

  const width = (raw: string, { size = 12.5, weight = 400, spacing = 0 }: TextStyle = {}) => {
    const str = clean(raw);
    if (!has(str, weight)) {
      ruler.font = `${weight} ${size}px ${family}`;
      return ruler.measureText(str).width;
    }
    return fonts[weight].widthOfTextAtSize(str, size) + spacing * size * [...str].length;
  };
  // counting the pages first draws on nothing
  const pen: Pen = {
    width,
    page: () => undefined,
    text: () => undefined,
    path: () => undefined,
  };
  const pages = drawPages(pen, s, icons, paper, 1);

  const flip = (y: number) => (paper.height - y) * K;
  pen.page = () => {
    page = doc.addPage([paper.width * K, paper.height * K]);
    page.pushOperators(setLineJoin(LineJoinStyle.Round));
    const { node } = page;
    keys = { 400: node.newFontDictionary("Geist", fonts[400].ref), 500: node.newFontDictionary("Geist", fonts[500].ref), 600: node.newFontDictionary("Geist", fonts[600].ref) };
  };
  pen.text = (raw, x, y, style = {}) => {
    const str = clean(raw);
    if (!str || !page) return;
    const { size = 12.5, weight = 400, align = "left", spacing = 0 } = style;
    const at = x - (align === "right" ? width(str, style) : align === "center" ? width(str, style) / 2 : 0);
    if (!has(str, weight)) {
      const on = page;
      pictures.push(async () => {
        const w = Math.ceil(width(str, style)) + 2;
        const h = Math.ceil(size * 1.6);
        const image = await doc.embedPng(await textPicture(str, w, h, `${weight} ${size}px ${family}`, style.color ?? "#000000", size * 1.2));
        on.drawImage(image, { x: at * K, y: flip(y + h - size * 1.2), width: w * K, height: h * K });
      });
      return;
    }
    page.pushOperators(
      pushGraphicsState(),
      beginText(),
      setFillingColor(color(style.color ?? "#000000")),
      setFontAndSize(keys[weight], size * K),
      setCharacterSpacing(spacing * size * K),
      setTextMatrix(1, 0, 0, 1, at * K, flip(y)),
      showText(fonts[weight].encodeText(str)),
      endText(),
      popGraphicsState(),
    );
  };
  pen.path = (d, { x = 0, y = 0, scale = 1, fill, stroke, line = 1 }) => {
    page?.drawSvgPath(d, {
      x: x * K,
      y: flip(y),
      scale: scale * K,
      ...(fill && { color: color(fill) }),
      ...(stroke && { borderColor: color(stroke), borderWidth: line, borderLineCap: LineCapStyle.Round }),
    });
  };
  drawPages(pen, s, icons, paper, pages);
  for (const place of pictures) await place();

  return new Blob([(await doc.save()) as Uint8Array<ArrayBuffer>], { type: "application/pdf" });
}

async function textPicture(str: string, w: number, h: number, font: string, fill: string, baseline: number): Promise<ArrayBuffer> {
  const canvas = document.createElement("canvas");
  canvas.width = w * 4;
  canvas.height = h * 4;
  const ctx = canvas.getContext("2d")!;
  ctx.scale(4, 4);
  ctx.font = font;
  ctx.fillStyle = fill;
  ctx.fillText(str, 0, baseline);
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/png"));
  if (!blob) throw new Error("no image");
  return blob.arrayBuffer();
}
