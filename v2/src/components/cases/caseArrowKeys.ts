import type * as React from "react";

/**
 * Arrow keys move between the cases in a list or a grid of cards, on the link (or, while selecting, the button) that
 * opens each one, marked `data-case-open`. Left and right step through them in order; up and down go to the nearest one
 * in the row above or below. Enter is the link's own. Keys pressed anywhere else are left alone.
 */
export function onCaseArrowKeys(e: React.KeyboardEvent<HTMLElement>): void {
  if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
  const from = e.target as HTMLElement;
  if (!from.matches("[data-case-open]")) return;
  const all = [...e.currentTarget.querySelectorAll<HTMLElement>("[data-case-open]")];
  const at = all.indexOf(from);
  let to: HTMLElement | undefined;
  if (e.key === "ArrowRight") to = all[at + 1];
  else if (e.key === "ArrowLeft") to = all[at - 1];
  else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    const down = e.key === "ArrowDown" ? 1 : -1;
    const here = from.getBoundingClientRect();
    // Distance down (or up) to each case in another row, then sideways: the smallest pair wins.
    to = all
      .map((el) => ({ el, box: el.getBoundingClientRect() }))
      .map(({ el, box }) => ({ el, dy: (box.top - here.top) * down, dx: Math.abs(box.left - here.left) }))
      .filter(({ dy }) => dy > 4)
      .sort((a, b) => a.dy - b.dy || a.dx - b.dx)[0]?.el;
  } else return;
  e.preventDefault();
  to?.focus();
}
