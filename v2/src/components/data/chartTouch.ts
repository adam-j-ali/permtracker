/** The geometry behind ChartTips: which mark a finger means, and where its pop-up goes. Pure, in client pixels. */

export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** How far outside a mark, along the way the marks are lined up, a tap still means it. */
const REACH = 12;

const past = (v: number, from: number, to: number) => (v < from ? from - v : v > to ? v - to : 0);

/**
 * The index of the mark a tap at (x, y) means, or -1. A bar can be a few pixels tall, so a tap over a short column, or
 * past the end of a short row, reads that column or row: columns share a bottom edge and are told apart across, rows
 * share a left edge and are told apart down.
 */
export function nearestMark(boxes: readonly Box[], x: number, y: number): number {
  const across = new Set(boxes.map((b) => Math.round(b.left))).size;
  const down = new Set(boxes.map((b) => Math.round(b.bottom))).size;
  const columns = across >= down;
  let best = -1;
  let bestMain = REACH + 1;
  let bestCross = Infinity;
  boxes.forEach((b, i) => {
    const dx = past(x, b.left, b.right);
    const dy = past(y, b.top, b.bottom);
    const main = columns ? dx : dy;
    const cross = columns ? dy : dx;
    if (main < bestMain || (main === bestMain && cross < bestCross)) {
      best = i;
      bestMain = main;
      bestCross = cross;
    }
  });
  return best;
}

/** Room kept between the pop-up and the mark, and between it and the screen's edges. */
const GAP = 10;
const EDGE = 8;
/** A mark this short can have its pop-up under it without the two losing each other. */
const SHORT = 60;

/**
 * The pop-up's top left corner: over the mark's middle, held inside the screen and under the page's header. With no
 * room above, it goes below a short mark, and over the top of a tall one. `within`: a box it also stays inside, left
 * to right.
 */
export function placeTip(mark: Box, tip: { width: number; height: number }, view: { width: number; height: number; top: number }, within?: { left: number; right: number }): { left: number; top: number } {
  const middle = (mark.left + mark.right) / 2 - tip.width / 2;
  const from = Math.max(0, within?.left ?? 0);
  const to = Math.min(view.width, within?.right ?? view.width);
  const left = Math.max(from + EDGE, Math.min(to - tip.width - EDGE, middle));
  const above = mark.top - tip.height - GAP;
  if (above >= view.top + EDGE / 2) return { left, top: above };
  const below = mark.bottom + GAP;
  if (mark.bottom - mark.top <= SHORT && below + tip.height <= view.height - EDGE) return { left, top: below };
  return { left, top: view.top + EDGE / 2 };
}
