import { createContext } from "react";

export interface Ticks {
  done: number;
  total: number;
}

/** How many of a checklist's boxes are ticked, handed down so each part of it knows when to count its own. */
export const ChecklistTicks = createContext<Ticks>({ done: 0, total: 0 });

/** The tick boxes inside an element: Markdown draws them, so their state is read from the page. */
export const boxesIn = (container: Element) => Array.from(container.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'));

export function countTicks(container: Element): Ticks {
  const boxes = boxesIn(container);
  return { done: boxes.filter((box) => box.checked).length, total: boxes.length };
}

/**
 * Puts kept ticks back, matched by position, so only onto a list with as many boxes as the one that was kept: an edited
 * guide starts clean rather than ticking the wrong line.
 */
export function restoreTicks(container: Element, kept: unknown): void {
  const boxes = boxesIn(container);
  if (!Array.isArray(kept) || kept.length !== boxes.length) return;
  boxes.forEach((box, i) => {
    box.checked = kept[i] === true;
  });
}
