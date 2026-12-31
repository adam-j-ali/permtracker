/**
 * The figures over account updates people posted or shared (silent updates and codes), as the hourly build stores them in
 * `reported_summary` (scripts/lib_reported_summary.py update_view): one for everyone and one for each group of them. Pure,
 * so the signed-in screens can use the types; pages read them with readUpdates (src/lib/db/reportedSummary.ts).
 * No key is stored for a group under 5 people, and any figure inside one can be missing for the same reason.
 */

/** The stages of a case an update can come in or be followed by (scripts/data/reported_steps.json "updateStages"). */
export type UpdateStage = "filed" | "biometrics" | "transfer" | "rfe" | "rfe-answered" | "interview" | "ead" | "approved";

/** One group of updates. `code: "silent"` is a silent update; `office` with `category` is that office's cases of it. */
export type UpdatesGroup =
  | "all"
  | { form: string }
  | { code: string }
  | { category: string }
  | { country: string }
  | { center: string }
  | { office: string; category?: string };

export function updatesKey(group: UpdatesGroup): string {
  if (group === "all") return "updates:all";
  if ("office" in group) return group.category ? `updates:office-category:${group.office}:${group.category}` : `updates:office:${group.office}`;
  const [name, value] = Object.entries(group)[0]!;
  return `updates:${name}:${value}`;
}

export interface Middle {
  n: number;
  p25: number;
  median: number;
  p75: number;
}

export interface NextCame {
  step: UpdateStage;
  n: number;
  /** Days from the update to that step. */
  median: number | null;
  /** The share of updates followed by it within 14 and 30 days, 0 to 1; null when too few can be followed that long. */
  in14: number | null;
  in30: number | null;
}

export interface UpdateFigures {
  asOf: string;
  floor: number;
  people: number;
  updates: number;
  silent: number;
  /** Updates each person noted. */
  perPerson: Middle | null;
  /** Days from the form's filing to a person's first update. */
  first: Middle | null;
  /** Days between one update and the next. */
  gap: Middle | null;
  /** The last 60 days, oldest first. */
  days: { day: string; people: number }[];
  /** Of the people whose record reaches each month since filing, how many had had one. */
  byMonth: { month: number; of: number; had: number }[];
  next: NextCame[];
  stages: { stage: UpdateStage; updates: number }[];
  /** Updates in each `days`-day span before an approval, oldest first; the last span ends the day before it. */
  before: { people: number; days: number; updates: number[] } | null;
  /** Of `of` updates, the share an approval came after within `days` days. */
  after: { days: number; of: number; share: number } | null;
}

const isNumber = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const numberOrNull = (v: unknown): number | null => (isNumber(v) ? v : null);
type Raw = Record<string, unknown>;
const asRows = (v: unknown): Raw[] => (Array.isArray(v) ? v.filter((r): r is Raw => typeof r === "object" && r !== null) : []);

function middle(v: unknown): Middle | null {
  const m = v as Partial<Middle> | null | undefined;
  return m && isNumber(m.n) && isNumber(m.p25) && isNumber(m.median) && isNumber(m.p75) ? { n: m.n, p25: m.p25, median: m.median, p75: m.p75 } : null;
}

/** A stored body as figures, or null when there's none or it isn't one. */
export function parseUpdateFigures(body: string | null): UpdateFigures | null {
  if (!body) return null;
  const d = JSON.parse(body) as Raw;
  const { asOf, floor, people, updates, silent } = d;
  if (typeof asOf !== "string" || !isNumber(floor) || !isNumber(people) || !isNumber(updates) || !isNumber(silent)) return null;
  const before = d.before as Raw | null | undefined;
  const after = d.after as Raw | null | undefined;
  return {
    asOf,
    floor,
    people,
    updates,
    silent,
    perPerson: middle(d.perPerson),
    first: middle(d.first),
    gap: middle(d.gap),
    days: asRows(d.days).flatMap((r) => (typeof r.day === "string" && isNumber(r.people) ? [{ day: r.day, people: r.people }] : [])),
    byMonth: asRows(d.byMonth).flatMap((r) =>
      isNumber(r.month) && isNumber(r.of) && isNumber(r.had) ? [{ month: r.month, of: r.of, had: r.had }] : [],
    ),
    next: asRows(d.next).flatMap((r) =>
      typeof r.step === "string" && isNumber(r.n)
        ? [{ step: r.step as UpdateStage, n: r.n, median: numberOrNull(r.median), in14: numberOrNull(r.in14), in30: numberOrNull(r.in30) }]
        : [],
    ),
    stages: asRows(d.stages).flatMap((r) =>
      typeof r.stage === "string" && isNumber(r.updates) ? [{ stage: r.stage as UpdateStage, updates: r.updates }] : [],
    ),
    before:
      before && isNumber(before.people) && isNumber(before.days) && Array.isArray(before.updates) && before.updates.every(isNumber)
        ? { people: before.people, days: before.days, updates: before.updates }
        : null,
    after: after && isNumber(after.days) && isNumber(after.of) && isNumber(after.share) ? { days: after.days, of: after.of, share: after.share } : null,
  };
}
