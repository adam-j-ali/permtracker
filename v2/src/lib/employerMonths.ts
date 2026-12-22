/**
 * One employer's PERM cases by month, from perm_employer_months (scripts/lib_employer_months.py).
 *
 * A month with nothing in it has no key, so it's never a zero: a figure nothing was held for is absent.
 */

/** Days from filing to decision, each with how many cases took that long. */
export type DayCounts = Readonly<Record<string, number>>;

export interface EmployerMonthsStored {
  filed: Record<string, number>;
  waits: Record<string, DayCounts>;
  /** [certified, denied, withdrawn, other] status changes seen that month. */
  moves: Record<string, readonly [number, number, number, number]>;
  /** The decisions of the last 90 days. */
  recent: DayCounts;
}

export interface SpanFigures {
  filed?: number;
  certified?: number;
  denied?: number;
  withdrawn?: number;
  other?: number;
  /** The span's decision days added together, for a median. */
  days?: DayCounts;
}

/** The figures of the months from `from` to `to`, both included. A figure no month held is left out, never 0. */
export function spanFigures(m: EmployerMonthsStored, span: { from: string; to: string }): SpanFigures {
  const out: SpanFigures = {};
  const add = (key: "filed" | "certified" | "denied" | "withdrawn" | "other", n: number) => {
    if (n > 0) out[key] = (out[key] ?? 0) + n;
  };
  const held = <T>(by: Record<string, T>) => Object.entries(by).filter(([month]) => month >= span.from && month <= span.to);
  for (const [, n] of held(m.filed)) add("filed", n);
  for (const [, [certified, denied, withdrawn, other]] of held(m.moves)) {
    add("certified", certified);
    add("denied", denied);
    add("withdrawn", withdrawn);
    add("other", other);
  }
  const days = addDays(held(m.waits).map(([, hist]) => hist));
  if (Object.keys(days).length > 0) out.days = days;
  return out;
}

/** Several months' days as one. */
export function addDays(hists: readonly DayCounts[]): DayCounts {
  const out: Record<string, number> = {};
  for (const hist of hists) for (const [d, n] of Object.entries(hist)) out[d] = (out[d] ?? 0) + n;
  return out;
}

/** The stored row's JSON, or null where any part doesn't read. */
export function parseEmployerMonths(row: { filed: string; waits: string; moves: string; recent: string }): EmployerMonthsStored | null {
  try {
    return { filed: JSON.parse(row.filed), waits: JSON.parse(row.waits), moves: JSON.parse(row.moves), recent: JSON.parse(row.recent) };
  } catch {
    return null;
  }
}
