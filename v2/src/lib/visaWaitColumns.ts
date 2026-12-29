/**
 * The columns of State's Global Visa Wait Times table and how a cell reads in plain words: the part of
 * `visaWaits.ts` the server side (convex/lib/visaWaitFollows.ts) reads too, so it imports nothing.
 */

export type WaitKind = "value" | "na" | "same_day" | "blank" | "unread";

export interface WaitCell {
  post: string;
  visaClass: string;
  measure: "next" | "average";
  waitText: string;
  kind: WaitKind;
  /** The number as printed; null for no figure. */
  amount: number | null;
  unit: "month" | "day" | null;
  /** "under" for State's "<" ("< 0.5 Month"). */
  bound: "under" | null;
  /** State's own arithmetic, a month being 30 days; null for no figure. */
  days: number | null;
}

/** The table's columns, the workers' column first. */
export const WAIT_COLUMNS = [
  { key: "H,L,O,P,Q|next", visaClass: "H,L,O,P,Q", measure: "next", label: "Work visas (H-1B, L, O, P, Q)", short: "H, L, O, P, Q" },
  { key: "F,M,J|next", visaClass: "F,M,J", measure: "next", label: "Students and exchange visitors (F, M, J)", short: "F, M, J" },
  { key: "B1/B2|next", visaClass: "B1/B2", measure: "next", label: "Visitors (B1/B2), next appointment", short: "B1/B2 next" },
  { key: "B1/B2|average", visaClass: "B1/B2", measure: "average", label: "Visitors (B1/B2), last month's average wait", short: "B1/B2 average" },
  { key: "C,D,C1/D|next", visaClass: "C,D,C1/D", measure: "next", label: "Crew and transit (C, D)", short: "C, D" },
] as const;

/** A column as the search's addresses write it: its key in lowercase, hyphenated. */
export const waitColumnChoice = (key: string): string => key.replace(/[^A-Za-z0-9]+/g, "-").toLowerCase();

export type WaitColumnKey = (typeof WAIT_COLUMNS)[number]["key"];

/** The column H-1B, H-4 and L workers read: the next interview for a petition-based visa. */
export const WORK_WAIT: WaitColumnKey = "H,L,O,P,Q|next";

/** A cell in plain words: "Under 15 days", "2.5 months", "Same day", "No figure". */
export function waitWords(c: Pick<WaitCell, "kind" | "amount" | "unit" | "bound" | "days" | "waitText">): string {
  if (c.kind === "same_day") return "Same day";
  // A cell the reader couldn't place keeps State's own words.
  if (c.kind === "unread") return c.waitText;
  if (c.kind === "na" || c.kind === "blank" || c.amount === null) return "No figure";
  if (c.bound === "under") return c.unit === "day" ? `Under ${c.amount} days` : `Under ${Math.round((c.amount ?? 0) * 30)} days`;
  const unit = c.unit === "day" ? "day" : "month";
  const n = Number.isInteger(c.amount) ? String(c.amount) : c.amount.toFixed(1);
  return `${n} ${unit}${c.amount === 1 ? "" : "s"}`;
}
