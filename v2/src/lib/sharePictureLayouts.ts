/**
 * The pictures behind a share line: a lookup's status, a page's figure, and a row of bars. Drawn in the person's browser
 * from what's already on their screen (src/lib/shareSpecs.ts), loaded only when "Make a picture" is tapped.
 *
 * Every word passes `clean` first: a case or receipt number is never drawn, whatever a source's text holds.
 */
import { asciiOnly, textWidth } from "@/lib/pictureFontMetrics";
import { CHART_FILLS, CONTENT, FIGURE_FOOT, SQUARE, framePicture, lastLineFor, pen, PICTURE_COLORS, wrapWords, type PictureLayout } from "@/lib/pictureFrame";
import type { BarsSpec, FigureSpec, PictureSpec, StatusSpec } from "@/lib/shareSpecs";
import { groupOf } from "@/lib/uscisNext";

const C = PICTURE_COLORS;
const X0 = CONTENT.x;
const W = CONTENT.width;

/** USCIS receipts (three letters, ten digits) and DOL case numbers, old and new. */
const NUMBERS = /\b(?:[A-Z]{3}\d{10}|[A-Z]-\d{3}-\d{5}-\d{6}|A-\d{5}-\d{5}|I-\d{5}-\d{7}|JO-A-\d{3}-\d{5}-\d{6})\b/gi;
const clean = (s: string) => asciiOnly(s.replace(NUMBERS, "")).replace(/\s{2,}/g, " ").trim();

/** The one status colour code: certified or approved green, denied red, withdrawn purple, everything open yellow. */
function statusFill(status: string): string {
  const group = groupOf(status);
  if (group === "approved") return CHART_FILLS.green!;
  if (group === "denied" || group === "rejected" || group === "revoked") return CHART_FILLS.red!;
  if (group === "withdrawn") return CHART_FILLS.purple!;
  if (group === "closed" || group === "decided") return CHART_FILLS.sage!;
  if (/withdrawn/i.test(status)) return CHART_FILLS.purple!;
  if (/denied|rejected/i.test(status)) return CHART_FILLS.red!;
  if (/certif|determination issued/i.test(status) && !/pending|review/i.test(status)) return CHART_FILLS.green!;
  return CHART_FILLS.yellow!;
}

/** Where the last line may sit on a square picture, and where a card filling the object ends. */
const FLOOR = lastLineFor(SQUARE);

/** The kicker over a picture's title. Returns the y the title starts from. */
function kickerLine(p: ReturnType<typeof pen>, kicker: string): number {
  const y = CONTENT.top + 30;
  p.text(X0, y, clean(kicker), "bold", 36, C.muted);
  return y + 18;
}

/**
 * A lookup's status as large as the square holds. It wraps onto as many lines as it needs at the largest size where
 * the chip and the facts still fit, and the room left over is shared between them, so it reads at thumb size.
 */
export function layoutStatusPicture(spec: StatusSpec): PictureLayout {
  const status = clean(spec.status);
  const draw = (size: number, gap: number) => {
    const p = pen();
    const top = kickerLine(p, spec.kicker);
    const lead = Math.round(size * 1.08);
    let y = top + Math.round(size * 0.8) - lead;
    for (const l of wrapWords("heading", size, status, W)) p.text(X0, (y += lead), l, "heading", size, C.ink);
    // Whose status it is: the agency the lookup asked.
    y = p.chip(y + 44 + gap, spec.kicker.startsWith("USCIS") ? "USCIS status" : "DOL status", statusFill(spec.status), 48) + gap;
    for (const fact of spec.facts) y = p.lines(X0, y + 80, clean(fact), "bold", 56, C.ink, W, 70);
    return { p, y };
  };
  const tooWide = (size: number) => status.split(" ").some((w) => textWidth("heading", size, w) > W);
  let size = 160;
  while (size > 64 && (tooWide(size) || draw(size, 0).y > FLOOR)) size -= 8;
  const gap = Math.max(0, Math.floor((FLOOR - draw(size, 0).y) / 2));
  const { p, y } = draw(size, gap);
  return framePicture(p.ops, y, FIGURE_FOOT, SQUARE);
}

/**
 * A page's figure on an ink card that fills the square under the title: the number or date as large as fits, its unit
 * and the parts beneath it. Without a figure the lines take the card.
 */
export function layoutFigurePicture(spec: FigureSpec): PictureLayout {
  const p = pen();
  const top = p.title(kickerLine(p, spec.kicker), clean(spec.title), 88, 56) + 44;
  const inner = W - 80;
  const wrap = (font: "body" | "bold", size: number, s: string) => wrapWords(font, size, s, inner);
  const value = spec.value ? clean(spec.value) : "";
  const unit = value && spec.unit ? wrap("bold", 68, clean(spec.unit)) : [];
  const size = value ? 200 : 0;
  const lineSize = value ? 52 : 56;
  const lead = Math.round(lineSize * 1.35);
  const under = spec.under.flatMap((l) => wrap(value ? "body" : "bold", lineSize, clean(l)));
  let figure = size;
  while (figure > 72 && textWidth("heading", figure, value) > inner) figure -= 4;
  const numberH = value ? Math.round(figure * 0.74) : 0;
  const unitH = unit.length * 82;
  const underH = under.length * lead + (value && under.length ? 28 : 0);
  const content = numberH + unitH + underH;
  const bottom = Math.max(FLOOR + 40, top + content + 96);
  p.rect(X0, top, W, bottom - top, C.ink);
  let y = top + Math.round((bottom - top - content) / 2);
  if (value) {
    y += numberH;
    p.text(X0 + 40, y, value, "heading", figure, C.paper);
    for (const l of unit) p.text(X0 + 40, (y += 82), l, "bold", 68, C.paper);
    y += 28;
  }
  for (const l of under) p.text(X0 + 40, (y += lead), l, value ? "body" : "bold", lineSize, value ? C.onInk : C.paper);
  return framePicture(p.ops, bottom, FIGURE_FOOT, SQUARE);
}

/** A bar to a row, as tall as its rows need: the label, the bar on its track, the share at the right edge. */
export function layoutBarsPicture(spec: BarsSpec): PictureLayout {
  const p = pen();
  let y = p.title(CONTENT.top, clean(spec.title), 72, 48) + 74;
  const value = clean(spec.lead.value);
  const valueW = textWidth("bold", 40, value);
  p.rect(X0, y - 38, valueW + 24, 52, CHART_FILLS.green!);
  p.text(X0 + 12, y, value, "bold", 40, C.ink);
  const [first, ...more] = wrapWords("body", 40, clean(spec.lead.rest), W - valueW - 40);
  if (first) p.text(X0 + valueW + 40, y, first, "body", 40, C.ink);
  for (const l of more) p.text(X0, (y += 52), l, "body", 40, C.ink);
  y += 40;
  const labels = spec.rows.map((r) => clean(r.label));
  const labelW = Math.max(...labels.map((l) => textWidth("bold", 34, l)));
  const textW = Math.max(...spec.rows.map((r) => textWidth("bold", 34, r.text)));
  const barX = X0 + labelW + 24;
  const barW = W - labelW - textW - 48;
  const top = Math.max(1, ...spec.rows.map((r) => r.value));
  spec.rows.forEach((r, i) => {
    p.text(X0, y + 36, labels[i]!, "bold", 34, C.ink);
    p.rect(barX, y + 6, barW, 38, C.tint);
    if (r.value > 0) p.rect(barX, y + 6, Math.max(4, Math.round((r.value / top) * barW)), 38, CHART_FILLS[r.fill ?? (r.older ? "blue" : "green")]!, C.ink, 2);
    p.text(X0 + W, y + 36, r.text, "bold", 34, C.ink, "right");
    y += 62;
  });
  return framePicture(p.ops, p.lines(X0, y + 36, clean(spec.note), "body", 30, C.soft, W, 42), FIGURE_FOOT, SQUARE);
}

export function layoutSharePicture(spec: PictureSpec): PictureLayout {
  if (spec.kind === "bars") return layoutBarsPicture(spec);
  return spec.kind === "status" ? layoutStatusPicture(spec) : layoutFigurePicture(spec);
}
