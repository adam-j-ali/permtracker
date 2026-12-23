import { longDate } from "@convex/lib/months";
import { ROWS, type Tracker } from "@/lib/compare/trackers";
import { MARK_CODES, type PackedCell, type PackedRival } from "@/lib/compare/markCodes";

/**
 * The grid and the evidence list under it travel to the browser as this, not as markup: a client part's props are
 * carried once in the page's data, where the same grid or list drawn on the server was carried twice (its HTML, and
 * every element and class name again in the data). /compare went past the 1.8 MB page check (Dec 7 2026) on the
 * list's copy and past the 1.5 MB budget (Dec 14 2026) on the grid's. The page hands both parts the same packed
 * objects, which the page's data writes once and points to the second time. Trailing empty fields are dropped.
 */
export function packRival(t: Tracker): PackedRival {
  return {
    slug: t.slug,
    name: t.name,
    group: t.group,
    cells: ROWS.map((r) => {
      const c = t.cells[r.key];
      const cell: PackedCell = [
        MARK_CODES.indexOf(c.mark),
        c.note ?? null,
        c.evidence?.quote ?? null,
        c.evidence?.url ?? null,
        longDate(c.checkedOn),
      ];
      while (cell.length > 1 && cell[cell.length - 1] == null) cell.pop();
      return cell;
    }),
  };
}

/** The packed trackers with each page's address written once, in `urls`, and named by number in the cells. */
export function shareUrls(packed: readonly PackedRival[]): { rivals: PackedRival[]; urls: string[] } {
  const urls: string[] = [];
  const at = new Map<string, number>();
  const numbered = (url: string): number => {
    const known = at.get(url);
    if (known !== undefined) return known;
    at.set(url, urls.length);
    return urls.push(url) - 1;
  };
  const rivals = packed.map((t) => ({
    ...t,
    cells: t.cells.map((c) => (typeof c[3] === "string" ? (c.map((v, i) => (i === 3 ? numbered(v as string) : v)) as PackedCell) : c)),
  }));
  return { rivals, urls };
}

/** The row labels the cells line up with. */
export const ROW_LABELS: readonly string[] = ROWS.map((r) => r.label);
