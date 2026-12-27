/**
 * What the asylum cases people share or save here add up to, as the server stores it (scripts/lib_reported_summary.py
 * asylum_view, once a week): four waits over everyone, each asylum office's medians, and how cases ended for all offices
 * together.
 *
 * The rules on when a figure may show are one file (scripts/data/asylum_figure_rules.json), and the build works by it.
 * This reads the stored version by the same file and drops whatever breaks a rule, so a page can't draw a figure the
 * Privacy Policy says it never will, whatever was stored.
 */
import { ASYLUM_OFFICES, asylumOfficeLabel } from "@/lib/asylumOffices";
import { formatInt } from "@/lib/format";
import rules from "../../scripts/data/asylum_figure_rules.json";

export const ASYLUM_FIGURE_RULES: Readonly<{ minPeople: number; minOutside: number; minDecisions: number; minDecisionsMoved: number; rebuildDays: number; countsTo: number }> = rules;

/** A count of people or decisions in words. The build stores each rounded down (`countsTo`), so it's "20 or more". */
export const orMore = (count: number): string => (count === 0 ? `fewer than ${rules.countsTo}` : `${formatInt(count)} or more`);

/** The key the build stores them under (scripts/lib_reported_summary.py ASYLUM_KEY). */
export const ASYLUM_FIGURES_KEY = "asylum";

/** The waits in the order a case meets them, in the page's words. */
export const ASYLUM_WAIT_LABELS = [
  { id: "filedToFingerprints", label: "Filing to fingerprints" },
  { id: "filedToInterview", label: "Filing to interview" },
  { id: "interviewToDecision", label: "Interview to decision" },
  { id: "filedToDecision", label: "Filing to decision" },
] as const;
export type AsylumWaitId = (typeof ASYLUM_WAIT_LABELS)[number]["id"];

export interface AsylumFigures {
  /** The Eastern day this version was worked out. */
  builtOn: string;
  all: { id: AsylumWaitId; label: string; weeks: number; people: number }[];
  /** Each office's medians, in whole weeks and with no count: an office shows only over `minPeople` or more. */
  offices: { id: string; name: string; waits: Partial<Record<AsylumWaitId, number>> }[];
  outcomes: { asOf: string; granted: number; referred: number; denied: number; total: number } | null;
}

const whole = (x: unknown): x is number => Number.isInteger(x) && (x as number) >= 0;
const rounded = (x: unknown): x is number => whole(x) && x % rules.countsTo === 0;
const isDay = (x: unknown): x is string => typeof x === "string" && /^\d{4}-\d{2}-\d{2}$/.test(x);
const list = (x: unknown): Record<string, unknown>[] => (Array.isArray(x) ? x.filter((r) => typeof r === "object" && r !== null) : []);

/** The stored version, or null when there's none or nothing in it may show. */
export function parseAsylumFigures(body: string | null | undefined): AsylumFigures | null {
  if (!body) return null;
  let doc: Record<string, unknown>;
  try {
    doc = JSON.parse(body) as Record<string, unknown>;
  } catch {
    return null;
  }
  if (!doc || !isDay(doc.builtOn)) return null;
  const stored = list(doc.all);
  const all = ASYLUM_WAIT_LABELS.flatMap(({ id, label }) => {
    const w = stored.find((x) => x.id === id);
    return w && whole(w.weeks) && rounded(w.people) && w.people >= rules.minPeople ? [{ id, label, weeks: w.weeks, people: w.people }] : [];
  });
  const offices = list(doc.offices).flatMap((o) => {
    const office = ASYLUM_OFFICES.find((x) => x.id === o.id);
    // Only a wait everyone's figures hold too: an office can't have the people a wait needs when all of them don't.
    const waits = Object.fromEntries(
      list(o.waits).flatMap((w) => (whole(w.weeks) && all.some((x) => x.id === w.id) ? [[w.id as AsylumWaitId, w.weeks] as const] : [])),
    );
    return office && Object.keys(waits).length > 0 ? [{ id: office.id, name: asylumOfficeLabel(office), waits }] : [];
  });
  const o = doc.outcomes as Record<string, unknown> | null | undefined;
  let outcomes: AsylumFigures["outcomes"] = null;
  if (o && isDay(o.asOf) && rounded(o.granted) && rounded(o.referred) && rounded(o.denied) && rounded(o.total)) {
    if (o.total >= rules.minDecisions) outcomes = { asOf: o.asOf, granted: o.granted, referred: o.referred, denied: o.denied, total: o.total };
  }
  return all.length > 0 || outcomes ? { builtOn: doc.builtOn, all, offices, outcomes } : null;
}
