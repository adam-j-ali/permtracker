/**
 * The numbers around a receipt, packed for the page that draws each one (AroundMap): how far each sits from the
 * reader's number, its form, its status, and where it moved in the last week. Counted here for any distance and any
 * form, so the bar, the sentence and the squares always agree.
 */
import { AROUND_SPAN } from "@/lib/aroundSpan";
import { groupCounts } from "@/lib/uscisSample";

/** [places from the reader's number, group, form, status, the group it moved to in the last week or -1]; each an index. */
export type AroundCell = [number, number, number, number, number];

export interface AroundPack {
  groups: string[];
  /** "" where USCIS's page didn't name the form. */
  forms: string[];
  statuses: string[];
  cells: AroundCell[];
  /** The seven days a move is counted over. */
  from: string;
  to: string;
}

const digits = (receipt: string) => Number(receipt.slice(3));

/** The number `places` along from the reader's. */
export const numberAt = (receipt: string, places: number) => `${receipt.slice(0, 3)}${String(digits(receipt) + places).padStart(10, "0")}`;

export function packAround(
  receipt: string,
  rows: readonly { receipt: string; form: string | null; grp: string; status: string }[],
  moves: readonly { receipt: string; grp: string }[],
  days: { from: string; to: string },
): AroundPack {
  const groups: string[] = [];
  const forms: string[] = [];
  const statuses: string[] = [];
  const at = (list: string[], word: string) => {
    const i = list.indexOf(word);
    return i >= 0 ? i : list.push(word) - 1;
  };
  const moved = new Map(moves.map((m) => [m.receipt, m.grp]));
  const cells = rows.map((r): AroundCell => {
    const to = moved.get(r.receipt);
    return [digits(r.receipt) - digits(receipt), at(groups, r.grp), at(forms, r.form ?? ""), at(statuses, r.status), to === undefined ? -1 : at(groups, to)];
  });
  return { groups, forms, statuses, cells, ...days };
}

export interface AroundView {
  /** The checked numbers within the distance, of any form. */
  checked: number;
  /** Of those, the ones of the form picked; all of them when none is. */
  of: number;
  counts: { grp: string; n: number }[];
  /** How many of them changed status in the week, by the group they moved to. */
  moved: { grp: string; n: number }[];
  /** Every form within the distance, the commonest first. */
  forms: { form: string; n: number }[];
}

export function aroundView(pack: AroundPack, span: number, form: string | null): AroundView {
  const near = pack.cells.filter(([places]) => Math.abs(places) <= span);
  const picked = form === null ? near : near.filter((c) => pack.forms[c[2]] === form);
  const grouped = (ids: number[]) => groupCounts(ids.map((g) => ({ grp: pack.groups[g]! })));
  const byForm = new Map<string, number>();
  for (const c of near) byForm.set(pack.forms[c[2]]!, (byForm.get(pack.forms[c[2]]!) ?? 0) + 1);
  return {
    checked: near.length,
    of: picked.length,
    counts: grouped(picked.map((c) => c[1])),
    moved: grouped(picked.flatMap((c) => (c[4] < 0 ? [] : [c[4]]))),
    forms: [...byForm].map(([f, n]) => ({ form: f, n })).sort((a, b) => b.n - a.n || a.form.localeCompare(b.form)),
  };
}

/** The distance each side the drawing opens on: 500 numbers in all. */
export const MAP_SPAN = 250;

/** Fewer checked numbers than this among those 500, and the drawing is nearly all empty squares: a sentence says so instead. */
export const MAP_FLOOR = 50;

export const drawsMap = (pack: AroundPack): boolean => aroundView(pack, MAP_SPAN, null).checked >= MAP_FLOOR;

/** How many numbers one row of squares holds. */
export const ROW = 25;

/** The rows of squares for a distance: the places each row starts and ends at, lower numbers first. */
export function aroundRows(span: number): { lower: [number, number][]; higher: [number, number][] } {
  const n = Math.ceil(Math.min(span, AROUND_SPAN) / ROW);
  return {
    lower: Array.from({ length: n }, (_, i): [number, number] => [-(n - i) * ROW, -(n - i - 1) * ROW - 1]),
    higher: Array.from({ length: n }, (_, i): [number, number] => [i * ROW + 1, (i + 1) * ROW]),
  };
}
