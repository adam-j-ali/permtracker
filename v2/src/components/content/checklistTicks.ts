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
