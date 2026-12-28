/**
 * People with your priority date (N27 section Q.2, Nov 29 2026): the stored lines of scripts/lib_reported_summary.py's
 * `priority_date_view`, one per category, country of chargeability and priority date month, each step's count and,
 * from `floor` people, its days. Plain module: the API route, the timelines page's view and the tests read it. Nothing
 * here works a figure out; it only finds and checks what the hourly build stored.
 */

export type PdStepId = "filed" | "ead" | "ap" | "interview" | "gc";

export interface PdStepFigure {
  id: PdStepId;
  /** People in the line who reported the step. */
  n: number;
  /** Days from filing the I-485, quartiles, only from `floor` people. */
  median: number | null;
  p25: number | null;
  p75: number | null;
  /** The I-485's own line: the month half its people had filed by, only from `floor` people. */
  medianMonth: string | null;
  /** The days' average and nine in ten, from the build's floor for them. */
  mean?: number | null;
  p90?: number | null;
}

export interface PdCohort {
  category: string;
  country: string;
  /** The priority date month, "2024-11". */
  month: string;
  people: number;
  steps: PdStepFigure[];
  /** The newest months of reports, newest first: a month's count of one step. */
  newest: { month: string; step: PdStepId; count: number }[];
}

export interface PriorityDateView {
  today: string;
  floor: number;
  steps: { id: PdStepId; label: string }[];
  cohorts: PdCohort[];
}

/** What the view's pickers need: every line's category and country, and the months each holds, newest first. */
export interface PdIndex {
  today: string;
  floor: number;
  steps: { id: PdStepId; label: string }[];
  lines: { category: string; country: string; months: string[] }[];
}

export interface PdPick {
  category: string;
  country: string;
  month: string;
}

const STEP_IDS: readonly PdStepId[] = ["filed", "ead", "ap", "interview", "gc"];
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const numOrNull = (v: unknown): number | null => (isNum(v) ? v : null);

/** The stored body as a view, or null when it isn't one (a build older than the view, a broken row). */
export function parsePriorityDateView(body: string | null): PriorityDateView | null {
  if (!body) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(body);
  } catch {
    return null;
  }
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.today !== "string" || !isNum(r.floor) || !Array.isArray(r.steps) || !Array.isArray(r.cohorts)) return null;
  const steps = r.steps.flatMap((s) => {
    const o = s as Record<string, unknown>;
    return STEP_IDS.includes(o.id as PdStepId) && typeof o.label === "string" ? [{ id: o.id as PdStepId, label: o.label }] : [];
  });
  const cohorts = r.cohorts.flatMap((c): PdCohort[] => {
    const o = c as Record<string, unknown>;
    if (typeof o.category !== "string" || typeof o.country !== "string" || typeof o.month !== "string" || !MONTH.test(o.month)) return [];
    if (!isNum(o.people) || !Array.isArray(o.steps)) return [];
    const figs = o.steps.flatMap((s): PdStepFigure[] => {
      const f = s as Record<string, unknown>;
      if (!STEP_IDS.includes(f.id as PdStepId) || !isNum(f.n)) return [];
      return [{ id: f.id as PdStepId, n: f.n, median: numOrNull(f.median), p25: numOrNull(f.p25), p75: numOrNull(f.p75), ...(typeof f.mean === "number" ? { mean: f.mean } : {}), ...(typeof f.p90 === "number" ? { p90: f.p90 } : {}), medianMonth: typeof f.medianMonth === "string" ? f.medianMonth : null }];
    });
    const newest = (Array.isArray(o.newest) ? o.newest : []).flatMap((x) => {
      const n = x as Record<string, unknown>;
      return typeof n.month === "string" && STEP_IDS.includes(n.step as PdStepId) && isNum(n.count)
        ? [{ month: n.month, step: n.step as PdStepId, count: n.count }]
        : [];
    });
    return [{ category: o.category, country: o.country, month: o.month, people: o.people, steps: figs, newest }];
  });
  return { today: r.today, floor: r.floor, steps, cohorts };
}

/** The pickers' lists: categories in the order the bulletin prints them, then each line's months, newest first. */
export function pdIndex(view: PriorityDateView): PdIndex {
  const by = new Map<string, { category: string; country: string; months: string[] }>();
  for (const c of view.cohorts) {
    const key = `${c.category}|${c.country}`;
    const line = by.get(key) ?? { category: c.category, country: c.country, months: [] };
    line.months.push(c.month);
    by.set(key, line);
  }
  const lines = [...by.values()].map((l) => ({ ...l, months: [...l.months].sort().reverse() }));
  lines.sort((a, b) => a.category.localeCompare(b.category) || a.country.localeCompare(b.country));
  return { today: view.today, floor: view.floor, steps: view.steps, lines };
}

/** One line, or null when no one in it reported. */
export function findCohort(view: PriorityDateView, pick: PdPick): PdCohort | null {
  return view.cohorts.find((c) => c.category === pick.category && c.country === pick.country && c.month === pick.month) ?? null;
}

/** A pick read from an address ("?category=EB-2&country=India&month=2024-11"), or null when it's incomplete. */
export function parsePdPick(search: string): PdPick | null {
  const q = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  const category = q.get("category")?.trim() ?? "";
  const country = q.get("country")?.trim() ?? "";
  const month = q.get("month")?.trim() ?? "";
  if (!category || !country || !MONTH.test(month)) return null;
  // Bounded, so an address can't carry a page of text into the request.
  if (category.length > 60 || country.length > 60) return null;
  return { category, country, month };
}

/** As much of a pick as an address carries: a link from a bulletin line names its category and country, not a month. */
export function parsePdPartial(search: string): Partial<PdPick> {
  const full = parsePdPick(search);
  if (full) return full;
  const q = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  const category = q.get("category")?.trim() ?? "";
  const country = q.get("country")?.trim() ?? "";
  if (!category || category.length > 60) return {};
  return country && country.length <= 60 ? { category, country } : { category };
}

/** The address part a pick is shared by. */
export function pdSearch(pick: PdPick): string {
  return `?${new URLSearchParams({ category: pick.category, country: pick.country, month: pick.month }).toString()}`;
}

/** The view's own page and place. */
export const PD_PAGE = "/green-card-timelines";
export const PD_ANCHOR = "your-date";

/** The engine's names for a visa bulletin line's category and country (lib_reported_summary.py's labels). */
const PD_CATEGORY: Readonly<Record<string, string>> = { EB1: "EB-1", EB2: "EB-2", EB3: "EB-3", EW3: "EB-3 other workers", F1: "F1", F2A: "F2A", F2B: "F2B", F3: "F3", F4: "F4" };
const PD_COUNTRY: Readonly<Record<string, string>> = {
  india: "India",
  china: "China (mainland born)",
  mexico: "Mexico",
  philippines: "Philippines",
  worldwide: "Rest of world",
};

/**
 * A link to the view, opened on a bulletin line's category and country where the view has them ("EB2", "india"), else
 * on the view alone.
 */
export function pdHref(category?: string, country?: string): string {
  const cat = category ? PD_CATEGORY[category] : undefined;
  const ctry = country ? PD_COUNTRY[country] : undefined;
  if (!cat) return `${PD_PAGE}#${PD_ANCHOR}`;
  const q = new URLSearchParams(ctry ? { category: cat, country: ctry } : { category: cat });
  return `${PD_PAGE}?${q.toString()}#${PD_ANCHOR}`;
}

/** Whether a step's figure may show its share and days: from `floor` people, else its count only. */
export function showsFigure(n: number, floor: number): boolean {
  return n >= floor;
}
