/**
 * The two square pictures behind a share line: a lookup's status and a page's figure. Drawn in the person's browser
 * from what's already on their screen (src/lib/shareSpecs.ts), loaded only when "Make a picture" is tapped.
 *
 * Every word passes `clean` first: a case or receipt number is never drawn, whatever a source's text holds.
 */
import { asciiOnly, textWidth } from "@/lib/pictureFontMetrics";
import { CHART_FILLS, CONTENT, FIGURE_FOOT, SQUARE, framePicture, pen, PICTURE_COLORS, type PictureLayout } from "@/lib/pictureFrame";
import type { FigureSpec, PictureSpec, StatusSpec } from "@/lib/shareSpecs";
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

export function layoutStatusPicture(spec: StatusSpec): PictureLayout {
  const p = pen();
  let y = CONTENT.top + 26;
  p.text(X0, y, clean(spec.kicker), "bold", 30, C.muted);
  y = p.title(y + 14, clean(spec.status), 80, 48);
  y = p.chip(y + 40, "Status", statusFill(spec.status), 36);
  y += 20;
  for (const fact of spec.facts) y = p.lines(X0, y + 64, clean(fact), "bold", 40, C.ink, W, 54);
  return framePicture(p.ops, y, FIGURE_FOOT, SQUARE);
}

export function layoutFigurePicture(spec: FigureSpec): PictureLayout {
  const p = pen();
  let y = CONTENT.top + 26;
  p.text(X0, y, clean(spec.kicker), "bold", 30, C.muted);
  y = p.title(y + 14, clean(spec.title), 80, 48);
  if (spec.value) {
    // A date or a month is wider than a count: the big line shrinks until it fits the card.
    const value = clean(spec.value);
    let size = 128;
    while (size > 64 && textWidth("heading", size, value) > W - 80) size -= 4;
    y = p.figure(y + 44, value, clean(spec.unit ?? ""), spec.under.map(clean), size);
  } else {
    y += 24;
    for (const line of spec.under) y = p.lines(X0, y + 56, clean(line), "body", 40, C.ink, W, 54);
  }
  return framePicture(p.ops, y, FIGURE_FOOT, SQUARE);
}

export function layoutSharePicture(spec: PictureSpec): PictureLayout {
  return spec.kind === "status" ? layoutStatusPicture(spec) : layoutFigurePicture(spec);
}
