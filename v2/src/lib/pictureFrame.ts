/**
 * What every share picture is made of: one list of shapes and words, 1080 pixels wide, drawn by two painters (a canvas
 * for the PNG a person saves or shares, src/lib/timelinePictureCanvas.ts, and an SVG for the preview,
 * src/components/tools/TimelinePictureSvg.tsx), so the two can't drift.
 *
 * The frame is the site's: the sage tint, one paper object with the house edge (a 2px ink line and a hard offset, scaled
 * to the picture), and a foot under it with a lime square edged in ink, the picture's one lime mark. Light colours only:
 * a saved picture looks the same in every app it's shared to.
 *
 * Each picture's own layout fills the object: the timeline pictures (src/lib/timelinePictureLayout.ts), a receipt
 * block's figures (src/lib/blockPicture.ts) and an employer's PERM hold (src/lib/holdPicture.ts).
 */
import { textWidth, wrapText, type PictureFont } from "@/lib/pictureFontMetrics";

export type PictureOp =
  | { op: "rect"; x: number; y: number; w: number; h: number; fill: string; stroke?: string; strokeWidth?: number }
  | { op: "text"; x: number; y: number; text: string; font: PictureFont; size: number; fill: string; align?: "left" | "right" }
  | { op: "circle"; cx: number; cy: number; r: number; fill: string; stroke?: string; strokeWidth?: number };

export interface PictureLayout {
  width: number;
  height: number;
  ops: PictureOp[];
}

/** The site's light tokens (src/app/globals.css), fixed here: a picture leaves the page and its theme behind. */
export const PICTURE_COLORS = {
  ink: "#141414",
  paper: "#FFFFFF",
  tint: "#EDF2E9",
  soft: "#3D3D3D",
  muted: "#5E5E5E",
  rule: "#D4D4D4",
  track: "#E5E5E5",
  lime: "#2ECC40",
  good: "#2ECC40",
  goodInk: "#1A7A25",
  warn: "#E8A33D",
  warnInk: "#A84D08",
  onInk: "#D4D4D4",
} as const;

/** The site's light chart fills (`--chart-*` in globals.css), by the name a status group's `bg-chart-*` class carries. */
export const CHART_FILLS: Record<string, string> = {
  green: "#8FD694",
  yellow: "#F5D76E",
  orange: "#F2B27A",
  red: "#EE9A90",
  blue: "#9EC3F0",
  sage: "#C9E2C0",
  purple: "#C3AEEB",
};

const C = PICTURE_COLORS;
export const PICTURE_WIDTH = 1080;
/** A picture made to be passed around a chat is square; one whose words need more room grows taller, never narrower. */
export const SQUARE = PICTURE_WIDTH;
const OUT = 48;
const SHADOW = 10;
const EDGE = 5;
const PAD = 64;
const CARD_W = PICTURE_WIDTH - 2 * OUT - SHADOW;
/** The room inside the object: where a layout's words start, how wide they run, and the first line's top. */
export const CONTENT = { x: OUT + PAD, width: CARD_W - 2 * PAD, top: OUT + PAD } as const;
/** From the foot's baseline to the object's bottom edge, and below the foot. */
const FOOT_GAP = 36 + 52;
const FOOT_BELOW = 52;
/** Where a layout's last line may sit and still leave a picture `height` tall: what a part pinned to the foot aims at. */
export const lastLineFor = (height: number) => height - FOOT_BELOW - FOOT_GAP - SHADOW - (PAD - 12);

/** The line under the object: words beside the lime square, and on the right, when given, a second set. */
export interface PictureFoot {
  left: string;
  right?: string;
}

/** The figure pictures' foot: the site's name, and where to find it. */
export const FIGURE_FOOT: PictureFoot = { left: "PERM Tracker", right: "permtracker.app" };

/**
 * The frame around a layout's own ops: the ground, the object as tall as `bottom` (the last word's line plus a pad) or
 * as `minHeight` asks, and the foot.
 */
export function framePicture(body: readonly PictureOp[], bottom: number, foot: PictureFoot, minHeight = 0): PictureLayout {
  const end = bottom + PAD - 12;
  const cardH = Math.max(end - OUT, minHeight - OUT - SHADOW - FOOT_GAP - FOOT_BELOW);
  const footBase = OUT + cardH + SHADOW + FOOT_GAP;
  const height = footBase + FOOT_BELOW;
  const ops: PictureOp[] = [
    { op: "rect", x: 0, y: 0, w: PICTURE_WIDTH, h: height, fill: C.tint },
    { op: "rect", x: OUT + SHADOW, y: OUT + SHADOW, w: CARD_W, h: cardH, fill: C.ink },
    { op: "rect", x: OUT, y: OUT, w: CARD_W, h: cardH, fill: C.paper, stroke: C.ink, strokeWidth: EDGE },
    ...body,
    // The foot: words beside a lime square edged in ink. The timeline's line measured 866 px at 44 in the 924 px beside it.
    { op: "rect", x: OUT, y: footBase - 38, w: 40, h: 40, fill: C.lime, stroke: C.ink, strokeWidth: 3 },
    { op: "text", x: OUT + 60, y: footBase, text: foot.left, font: "heading", size: 44, fill: C.ink },
  ];
  if (foot.right) ops.push({ op: "text", x: OUT + CARD_W + SHADOW, y: footBase, text: foot.right, font: "heading", size: 40, fill: C.soft, align: "right" });
  return { width: PICTURE_WIDTH, height, ops };
}

const MONTH_DAY = /\b(January|February|March|April|May|June|July|August|September|October|November|December) (\d{1,2})\b/g;
const DAY_YEAR = /\b(\d{1,2}), (\d{4})\b/g;
/** A space that holds two words together while a line is wrapped, put back as a plain space after. */
const HELD = "\u00a0";

/** Lines of `s` no wider than `width`, broken at spaces but never inside a date ("December 20, 2026", "10, 2026"). */
export function wrapWords(font: PictureFont, size: number, s: string, width: number): string[] {
  const held = s.replace(MONTH_DAY, `$1${HELD}$2`).replace(DAY_YEAR, `$1,${HELD}$2`);
  const out: string[] = [];
  let line = "";
  for (const word of held.split(" ").filter(Boolean)) {
    const next = line ? `${line} ${word}` : word;
    if (line && textWidth(font, size, next.replaceAll(HELD, " ")) > width) {
      out.push(line);
      line = word;
    } else line = next;
  }
  if (line) out.push(line);
  return out.map((l) => l.replaceAll(HELD, " "));
}

/** Every word a picture draws, in order, one space apart: what its description and a test read. */
export function pictureWords(layout: PictureLayout): string {
  return layout.ops
    .flatMap((o) => (o.op === "text" ? [o.text] : []))
    .join(" ");
}

/**
 * A pen for a layout's body: each call adds one op, and the helpers below place the parts the figure pictures share.
 * `y` is the running baseline a layout moves down the object.
 */
export function pen() {
  const ops: PictureOp[] = [];
  const text = (x: number, y: number, s: string, font: PictureFont, size: number, fill: string, align?: "left" | "right") =>
    ops.push({ op: "text", x, y, text: s, font, size, fill, ...(align ? { align } : {}) });
  const rect = (x: number, y: number, w: number, h: number, fill: string, stroke?: string, strokeWidth?: number) =>
    ops.push({ op: "rect", x, y, w, h, fill, ...(stroke ? { stroke, strokeWidth } : {}) });

  /** Lines of `s` wrapped to `width`, each `lead` below the last, the first at `y`; returns the last line's baseline. */
  const lines = (x: number, y: number, s: string, font: PictureFont, size: number, fill: string, width: number, lead: number) => {
    const all = wrapWords(font, size, s, width);
    all.forEach((l, i) => text(x, y + i * lead, l, font, size, fill));
    return y + (all.length - 1) * lead;
  };

  /**
   * A title as large as fits the width, from `max` down to `min`, wrapped at `min` when even that is too wide. Returns
   * the last line's baseline, with `top` the top of the first line.
   */
  const title = (top: number, s: string, max: number, min: number) => {
    let size = max;
    while (size > min && textWidth("heading", size, s) > CONTENT.width) size -= 4;
    const all = wrapText("heading", size, s, CONTENT.width);
    const first = top + Math.round(size * 0.8);
    all.forEach((l, i) => text(CONTENT.x, first + i * Math.round(size * 1.08), l, "heading", size, C.ink));
    return first + (all.length - 1) * Math.round(size * 1.08);
  };

  /** A status chip: a square in the status's colour, edged in ink, and its word, on the tint. Returns its bottom. */
  const chip = (top: number, label: string, fill: string, size = 32) => {
    const h = Math.round(size * 1.9);
    const sq = Math.round(size * 0.8);
    const w = textWidth("bold", size, label) + 36 + sq + 14;
    rect(CONTENT.x, top, w, h, C.tint);
    rect(CONTENT.x + 18, top + (h - sq) / 2, sq, sq, fill, C.ink, 2);
    text(CONTENT.x + 18 + sq + 14, top + Math.round(h / 2 + size * 0.36), label, "bold", size, C.ink);
    return top + h;
  };

  /**
   * The big figure on the ink card: a number in paper, its unit beside it, and the lines under it. Returns the card's
   * bottom.
   */
  const figure = (top: number, value: string, unit: string, under: readonly string[], numSize = 136) => {
    const inner = CONTENT.width - 80;
    const unitSize = 48;
    const numBase = top + 36 + Math.round(numSize * 0.74);
    const unitFits = textWidth("heading", numSize, value) + 20 + textWidth("bold", unitSize, unit) <= inner;
    const wrapped = under.flatMap((l) => wrapWords("body", 32, l, inner));
    const unitLine = unit && !unitFits ? wrapText("bold", unitSize, unit, inner) : [];
    const h = 36 + Math.round(numSize * 0.74) + unitLine.length * 60 + (wrapped.length ? 20 + wrapped.length * 44 : 0) + 32;
    rect(CONTENT.x, top, CONTENT.width, h, C.ink);
    text(CONTENT.x + 40, numBase, value, "heading", numSize, C.paper);
    if (unit && unitFits) text(CONTENT.x + 40 + textWidth("heading", numSize, value) + 20, numBase, unit, "bold", unitSize, C.paper);
    unitLine.forEach((l, i) => text(CONTENT.x + 40, numBase + 60 * (i + 1), l, "bold", unitSize, C.paper));
    const linesTop = numBase + unitLine.length * 60 + 20;
    wrapped.forEach((l, i) => text(CONTENT.x + 40, linesTop + 32 + i * 44, l, "body", 32, C.onInk));
    return top + h;
  };

  return { ops, text, rect, lines, title, chip, figure };
}
