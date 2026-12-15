/**
 * Where everything on a timeline picture goes: one list of shapes and words, 1080 pixels wide and as tall as the
 * card's updates need. The canvas painter (the PNG a person saves) and the SVG painter (the example on the pages that
 * link here) draw this list as it is, so the two can't drift.
 *
 * The look is the site's: paper and the sage tint, ink text, one object with the house edge (a 2px ink line and a hard
 * offset, scaled to the picture), the big figure on the ink card, status colours only where they mean something
 * (amber for the wait, green for a decision), and "permtracker.app" at the foot. Light colours only: a saved picture
 * looks the same in every app it's shared to.
 */
import { shortDate } from "@convex/lib/months";

import { textWidth, wrapText, type PictureFont } from "@/lib/pictureFontMetrics";
import { daysBetween } from "@/lib/time";
import { figureOf, sourceLine, type TimelineCard } from "@/lib/timelinePicture";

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

const C = PICTURE_COLORS;
export const PICTURE_WIDTH = 1080;
/** The picture's last line, also the last sentence of its description. */
export const FOOT_LINE = "Track yours free at permtracker.app";
const OUT = 48;
const SHADOW = 10;
const EDGE = 5;
const PAD = 64;
const CARD_W = PICTURE_WIDTH - 2 * OUT - SHADOW;
const X0 = OUT + PAD;
const CW = CARD_W - 2 * PAD;
const X1 = X0 + CW;
/** The most update rows a picture lists; older ones are counted in one line. */
export const MAX_ROWS = 40;

/** Lay out one card. */
export function layoutPicture(card: TimelineCard): PictureLayout {
  const body: PictureOp[] = [];
  const text = (x: number, y: number, s: string, font: PictureFont, size: number, fill: string, align?: "left" | "right") =>
    body.push({ op: "text", x, y, text: s, font, size, fill, ...(align ? { align } : {}) });
  const rect = (x: number, y: number, w: number, h: number, fill: string, stroke?: string, strokeWidth?: number) =>
    body.push({ op: "rect", x, y, w, h, fill, ...(stroke ? { stroke, strokeWidth } : {}) });

  let y = OUT + PAD;

  // The chip at the top right: "Example case" on the pages' example, or the decision as a status chip.
  const chip = card.example
    ? { label: "Example case", square: null }
    : card.source === "timeline"
      ? card.end.decided
        ? { label: card.decision?.word ?? (card.form === "Immigrant visa" ? "Issued" : "Approved"), square: C.good }
        : { label: "Waiting", square: C.warn }
      : null;
  let chipW = 0;
  if (chip) {
    const size = 28;
    chipW = textWidth("bold", size, chip.label) + 36 + (chip.square ? 34 : 0);
    const cx = X1 - chipW;
    rect(cx, y, chipW, 52, C.tint);
    if (chip.square) rect(cx + 18, y + 15, 22, 22, chip.square, C.ink, 2);
    text(cx + 18 + (chip.square ? 34 : 0), y + 36, chip.label, "bold", size, C.ink);
  }

  // The form, as large as fits beside the chip, and what people call it.
  let titleSize = 96;
  const titleRoom = CW - (chipW ? chipW + 24 : 0);
  while (titleSize > 56 && textWidth("heading", titleSize, card.form) > titleRoom) titleSize -= 4;
  text(X0, y + Math.round(titleSize * 0.8), card.form, "heading", titleSize, C.ink);
  y += Math.round(titleSize * 0.8) + 16;
  if (card.name) {
    y += 44;
    text(X0, y, card.name, "body", 40, C.soft);
  }
  y += 44;

  // The big figure on the ink card: the days in process, and what they count.
  const fig = figureOf(card);
  const boxY = y;
  const numSize = 176;
  const numBase = boxY + 40 + 128;
  const lineSize = 32;
  const lines = wrapText("body", lineSize, fig.line, CW - 80);
  const boxH = 40 + 128 + 24 + lines.length * 44 + 32;
  rect(X0, boxY, CW, boxH, C.ink);
  text(X0 + 40, numBase, fig.value, "heading", numSize, C.paper);
  text(X0 + 40 + textWidth("heading", numSize, fig.value) + 20, numBase, fig.unit, "bold", 52, C.lime);
  lines.forEach((l, i) => text(X0 + 40, numBase + 24 + 32 + i * 44, l, "body", lineSize, C.onInk));
  y = boxY + boxH + 44;

  // The office.
  if (card.office) {
    text(X0, y + 26, "Office", "bold", 28, C.muted);
    y += 26;
    for (const l of wrapText("body", 36, card.office, CW)) {
      y += 48;
      text(X0, y, l, "body", 36, C.ink);
    }
    y += 44;
  }

  // The road as a picture: a track from the first day to the last, a dot on each update, the decision in green, today
  // as an open dot on a case still waiting, and the longest quiet stretch in the waiting amber with its days above it.
  const first = card.start?.on ?? card.marks[0]?.on ?? card.end.on;
  const lastMark = card.marks.length > 0 ? card.marks[card.marks.length - 1]!.on : card.end.on;
  const last = [card.end.on, lastMark].sort().at(-1)!;
  const span = Math.max(1, daysBetween(first, last));
  const at = (day: string) => X0 + 16 + ((CW - 32) * Math.min(span, Math.max(0, daysBetween(first, day)))) / span;
  // The stretch's label sits over the track; with no stretch to name, the track moves up into its place.
  const labelY = y + 30;
  const trackY = card.quiet ? labelY + 30 : y + 16;
  rect(X0, trackY, CW, 16, C.track);
  if (card.quiet) {
    const qx = at(card.quiet.from);
    const qw = Math.max(8, at(card.quiet.to) - qx);
    rect(qx, trackY, qw, 16, C.warn);
    const label = `${card.quiet.days.toLocaleString("en-US")} days ${card.quiet.ongoing ? "and counting " : ""}with no visible movement`;
    const lw = textWidth("bold", 28, label);
    const lx = Math.min(X1 - lw, Math.max(X0, qx + qw / 2 - lw / 2));
    text(lx, labelY, label, "bold", 28, C.warnInk);
  }
  const mid = trackY + 8;
  // The first day as a tick, where no dot already sits on or beside it.
  const startX = card.start ? at(card.start.on) : null;
  if (startX !== null && !card.marks.some((m) => Math.abs(at(m.on) - startX) < 32)) rect(startX - 3, mid - 20, 6, 40, C.ink);
  for (const m of card.marks) {
    if (m.kind === "decision") continue;
    body.push({ op: "circle", cx: at(m.on), cy: mid, r: 13, fill: C.ink, stroke: C.paper, strokeWidth: 4 });
  }
  for (const m of card.marks.filter((x) => x.kind === "decision")) rect(at(m.on) - 16, mid - 16, 32, 32, C.good, C.ink, 3);
  if (!card.end.decided) body.push({ op: "circle", cx: at(card.end.on), cy: mid, r: 13, fill: C.paper, stroke: C.ink, strokeWidth: 4 });
  const dateY = trackY + 16 + 44;
  text(X0, dateY, shortDate(first) ?? first, "body", 28, C.muted);
  text(X1, dateY, card.end.decided ? (shortDate(card.end.on) ?? card.end.on) : `Today, ${shortDate(card.end.on) ?? card.end.on}`, "body", 28, C.muted, "right");
  y = dateY + 52;

  // Each update by date: the day, the code and what it's known to mean, or the step's name.
  y += 40;
  text(X0, y, card.source === "account" ? "Each update, by date" : "Each step, by date", "heading", 40, C.ink);
  y += 22;
  rect(X0, y, CW, 3, C.ink);
  y += 3;
  const shown = card.marks.slice(-MAX_ROWS);
  const hidden = card.marks.length - shown.length;
  if (hidden > 0) {
    y += 52;
    text(X0, y, `And ${hidden} earlier ${hidden === 1 ? "update" : "updates"}, not shown`, "body", 30, C.muted);
    y += 22;
    rect(X0, y, CW, 2, C.rule);
    y += 2;
  }
  const DATE_W = 250;
  const CODE_W = 170;
  for (const m of shown) {
    const top = y;
    const base = top + 22 + 32;
    text(X0, base, shortDate(m.on) ?? m.on, "bold", 32, C.ink);
    let rowLines: string[];
    if (m.code) {
      const w = textWidth("bold", 28, m.code) + 28;
      rect(X0 + DATE_W, top + 20, w, 46, C.tint);
      text(X0 + DATE_W + 14, top + 20 + 33, m.code, "bold", 28, C.ink);
      rowLines = wrapText("body", 32, m.label, CW - DATE_W - CODE_W);
      rowLines.forEach((l, i) => text(X0 + DATE_W + CODE_W, base + i * 42, l, "body", 32, C.soft));
    } else if (m.kind === "decision") {
      rect(X0 + DATE_W, top + 28, 24, 24, C.good, C.ink, 2);
      rowLines = wrapText("bold", 32, m.label, CW - DATE_W - 40);
      rowLines.forEach((l, i) => text(X0 + DATE_W + 40, base + i * 42, l, "bold", 32, C.goodInk));
    } else {
      rowLines = wrapText("bold", 32, m.label, CW - DATE_W);
      rowLines.forEach((l, i) => text(X0 + DATE_W, base + i * 42, l, "bold", 32, C.ink));
    }
    y = top + 22 + 32 + (rowLines.length - 1) * 42 + 26;
    rect(X0, y, CW, 2, C.rule);
    y += 2;
  }

  // The longest stretch with no visible movement, said in words too.
  if (card.quiet) {
    y += 40;
    const boxTop = y;
    const when = `${shortDate(card.quiet.from)} to ${card.quiet.ongoing ? "today" : shortDate(card.quiet.to)}`;
    const whenLines = wrapText("body", 30, when, CW - 80);
    const h = 32 + 30 + 20 + 52 + 16 + whenLines.length * 40 + 24;
    rect(X0, boxTop, CW, h, C.tint);
    rect(X0, boxTop, 10, h, C.warn);
    text(X0 + 40, boxTop + 32 + 24, "Longest stretch with no visible movement", "bold", 30, C.ink);
    text(X0 + 40, boxTop + 32 + 30 + 20 + 44, `${card.quiet.days.toLocaleString("en-US")} days${card.quiet.ongoing ? " and counting" : ""}`, "heading", 52, C.ink);
    whenLines.forEach((l, i) => text(X0 + 40, boxTop + 32 + 30 + 20 + 52 + 16 + 28 + i * 40, l, "body", 30, C.soft));
    y = boxTop + h;
  }

  // Where it came from, and that a code isn't a decision.
  y += 24;
  for (const l of wrapText("body", 26, sourceLine(card), CW)) {
    y += 36;
    text(X0, y, l, "body", 26, C.muted);
  }
  y += PAD - 12;

  const cardH = y - OUT;
  const footBase = OUT + cardH + SHADOW + 36 + 52;
  const height = footBase + 52;
  const ops: PictureOp[] = [
    { op: "rect", x: 0, y: 0, w: PICTURE_WIDTH, h: height, fill: C.tint },
    { op: "rect", x: OUT + SHADOW, y: OUT + SHADOW, w: CARD_W, h: cardH, fill: C.ink },
    { op: "rect", x: OUT, y: OUT, w: CARD_W, h: cardH, fill: C.paper, stroke: C.ink, strokeWidth: EDGE },
    ...body,
    // The foot: an invitation to track your own, with the address, beside a lime square edged in ink. Measured: 778 px
    // at 44 in the 924 px beside the square.
    { op: "rect", x: OUT, y: footBase - 38, w: 40, h: 40, fill: C.lime, stroke: C.ink, strokeWidth: 3 },
    { op: "text", x: OUT + 60, y: footBase, text: FOOT_LINE, font: "heading", size: 44, fill: C.ink },
  ];
  return { width: PICTURE_WIDTH, height, ops };
}
