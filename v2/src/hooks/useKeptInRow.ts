import { useEffect, type RefObject } from "react";

/**
 * A row of choices scrolls sideways on a phone: the chosen one is kept in view, without moving the page.
 *
 * Read from a ResizeObserver's first report, which comes after the browser's own layout, never in the effect itself: a
 * read there made the browser lay out a long page in the middle of loading it, and a row inside a closed fold had its
 * hidden contents laid out too. A row that isn't drawn yet reports when it is.
 */
export function useKeptInRow(row: RefObject<HTMLElement | null>, chosen: string, pick: unknown, gap = 16): void {
  useEffect(() => {
    const list = row.current;
    if (!list || typeof ResizeObserver === "undefined") return;
    const seen = new ResizeObserver(() => {
      seen.disconnect();
      const item = list.querySelector<HTMLElement>(chosen);
      if (!item) return;
      // From the row's own left edge, whether or not the row is what its items are placed against.
      const left = item.offsetLeft - (item.offsetParent === list ? 0 : list.offsetLeft);
      if (left < list.scrollLeft || left + item.offsetWidth > list.scrollLeft + list.clientWidth) {
        list.scrollLeft = Math.max(0, left - gap);
      }
    });
    seen.observe(list);
    return () => seen.disconnect();
  }, [row, chosen, pick, gap]);
}
