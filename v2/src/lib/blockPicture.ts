/**
 * A USCIS receipt block's figures as a square picture to pass around a chat: the block, the forms picked on its card,
 * each one's cases as a bar in the status colours with every group's share beside its colour, and the day they were
 * checked by. Drawn in the person's browser from the figures already on their screen, never on the server.
 *
 * The same facts as the share line under the card (`blockShareLine`, `blockShareLineMany`): the day and the received
 * days come from `blockShareHead`, each share from `formatShareOf`, so the two can't disagree (sharePictures.test.ts).
 * The address isn't drawn: the block's number and permtracker.app at the foot lead back to its page.
 */
import { formatInt, formatShareOf } from "@/lib/format";
import { asciiOnly, textWidth } from "@/lib/pictureFontMetrics";
import { CHART_FILLS, CONTENT, FIGURE_FOOT, PICTURE_COLORS, SQUARE, framePicture, pen, type PictureLayout } from "@/lib/pictureFrame";
import { blockShareHead, type BlockFormChoice, type BlockMix } from "@/lib/uscisSample";

const C = PICTURE_COLORS;
const X0 = CONTENT.x;
const W = CONTENT.width;
type Pen = ReturnType<typeof pen>;

/** A group's fill: the chart colour its `bg-chart-*` class names on the page's card. */
const fillOf = (fill: string) => CHART_FILLS[fill.replace(/^bg-chart-/, "")] ?? C.track;

/**
 * The mix as one bar on an ink ground: each group a share of the width, at least a sliver so a small one is seen, with
 * an ink line between groups. Returns the bar's bottom.
 */
function bar(p: Pen, top: number, mix: BlockMix, h: number): number {
  const groups = mix.groups.filter((g) => g.n > 0);
  const edge = 3;
  const inner = W - 2 * edge - edge * Math.max(0, groups.length - 1);
  const widths = groups.map((g) => Math.max(6, (g.n / mix.total) * inner));
  const over = widths.reduce((a, b) => a + b, 0) - inner;
  const widest = widths.indexOf(Math.max(...widths));
  if (widest >= 0) widths[widest]! -= over;
  p.rect(X0, top, W, h, C.ink);
  let x = X0 + edge;
  groups.forEach((g, i) => {
    p.rect(x, top + edge, widths[i]!, h - 2 * edge, fillOf(g.fill));
    x += widths[i]! + edge;
  });
  return top + h;
}

/**
 * Each group's colour, name and share, flowing left to right and onto a new line when the next won't fit. Returns the
 * last line's baseline.
 */
function legend(p: Pen, top: number, mix: BlockMix, size: number): number {
  const sq = Math.round(size * 0.86);
  const gap = 40;
  const lead = size + 24;
  let x = X0;
  let base = top + size;
  for (const g of mix.groups) {
    const label = asciiOnly(g.label);
    const share = formatShareOf(g.n, mix.total);
    const room = textWidth("body", size, `${label} `);
    const w = sq + 14 + room + textWidth("bold", size, share);
    if (x > X0 && x + w > X0 + W) {
      x = X0;
      base += lead;
    }
    p.rect(x, base - sq + 2, sq, sq, fillOf(g.fill), C.ink, 2);
    p.text(x + sq + 14, base, label, "body", size, C.ink);
    p.text(x + sq + 14 + room, base, share, "bold", size, C.ink);
    x += w + gap;
  }
  return base;
}

/**
 * Lay out the picture for the forms picked on a block's card: one form (or every form together) as a big figure over
 * its bar, or several, each with its own count and bar, never summed. `noun` names what the numbers are, as the card
 * does: a block, or a range that isn't one.
 */
export function layoutBlockPicture(
  block: string,
  asOf: string,
  picks: readonly BlockFormChoice[],
  coverage: { every: boolean; received?: { from: string; to: string } },
  noun: "block" | "range" = "block",
): PictureLayout {
  const p = pen();
  const head = blockShareHead(asOf, coverage);
  const checked = `${coverage.every ? "Every number checked" : "Checked"} by ${head.when}`;
  const received = head.received ? `Received about ${head.received}` : null;

  let y = CONTENT.top + 26;
  p.text(X0, y, `USCIS receipt ${noun}`, "bold", 30, C.muted);
  y = p.title(y + 14, asciiOnly(block), 96, 56);

  const one = picks.length === 1 ? picks[0]! : null;
  if (one) {
    y += 54;
    p.text(X0, y, one.key === "all" ? "All forms" : `${asciiOnly(one.label)} cases`, "body", 36, C.soft);
    y = p.figure(y + 34, formatInt(one.mix.total), "cases", received ? [checked, received] : [checked], 128);
    y = bar(p, y + 36, one.mix, 64);
    y = legend(p, y + 22, one.mix, 30);
  } else {
    y = p.lines(X0, y + 52, checked, "bold", 32, C.ink, W, 44);
    if (received) y = p.lines(X0, y + 44, received, "body", 30, C.soft, W, 40);
    for (const c of picks) {
      y = p.lines(X0, y + 72, `${asciiOnly(c.label)}: ${formatInt(c.mix.total)} cases`, "heading", 40, C.ink, W, 48);
      y = bar(p, y + 20, c.mix, 44);
      y = legend(p, y + 16, c.mix, 28);
    }
  }
  return framePicture(p.ops, y, FIGURE_FOOT, SQUARE);
}
