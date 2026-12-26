/**
 * An asylum timeline (Form I-589, USCIS's asylum office): the six things one may hold, and the order its days go in.
 * The save rules themselves are `validateTimeline`'s (./communityTimeline.ts), which reads these.
 *
 * PRIVACY. An asylum timeline is private however it's sent: it's in no list, search, download or API answer, and never
 * shown by itself. It counts only in the asylum totals. No name, country, A-number, case or receipt number is asked
 * for, and a save keeps none that's sent.
 */

import { ASYLUM_OFFICES, asylumOfficeLabel } from "../../src/lib/asylumOffices";
import { OFFICE_OUTCOMES, type OfficeOutcome } from "./caseOutcomes";
import { daysBetweenOrNull } from "./time";

/**
 * Whether an asylum timeline can be shared. On only while the Privacy Policy's "Timelines You Share" names what one holds
 * (policy-covers-switches.test.ts holds this to that text). While off, the form offers no asylum choice, the HTTP layer
 * drops the six fields, every save refuses the category, no export sends one, and no page shows a figure from them.
 */
export const ASYLUM_TIMELINES_OPEN = true as boolean;

/**
 * Whether a person's own saved asylum case can fill the form with what they tick (src/lib/asylumTimelinePrefill.ts). On
 * only while the policy's three "Case Data" lines that hold those facts carry ASYLUM_FROM_CASE_LINE, which the page prints
 * from here once this is on.
 */
export const ASYLUM_FROM_CASE_OPEN = true as boolean;
export const ASYLUM_FROM_CASE_LINE =
  "If you choose to share an asylum timeline, we copy the ones you pick into its form for you to check, and nothing is shared until you press Save";

/**
 * An asylum case's days at the asylum office, in the order it meets them. `after` names the days each can't come before:
 * the case form's own rules for the interview and the decision (V-GC-24, V-GC-25), and fingerprints between the filing
 * and the decision. Fingerprints can be taken again after an interview, so those two aren't held to an order.
 */
export const ASYLUM_DATES = [
  { id: "i589FiledOn", label: "I-589 filed", after: [] },
  { id: "asylumBiometricsOn", label: "Fingerprints taken", after: ["i589FiledOn"] },
  { id: "asylumInterviewOn", label: "Asylum interview", after: ["i589FiledOn"] },
  { id: "asylumDecidedOn", label: "Asylum office decision", after: ["i589FiledOn", "asylumBiometricsOn", "asylumInterviewOn"] },
] as const satisfies readonly { id: string; label: string; after: readonly string[] }[];
export type AsylumDateId = (typeof ASYLUM_DATES)[number]["id"];

/** What the office decided, in the case form's own words: a referral is never called a denial. */
export const ASYLUM_OUTCOMES: readonly { id: OfficeOutcome; label: string }[] = OFFICE_OUTCOMES.map((o) => ({ id: o.value, label: o.label }));

/** The asylum offices a timeline can name, by the case form's ids. */
export const ASYLUM_OFFICE_CHOICES: readonly { id: string; label: string }[] = ASYLUM_OFFICES.map((o) => ({ id: o.id, label: asylumOfficeLabel(o) }));

/** Every field an asylum timeline has beside its category. */
export const ASYLUM_FIELDS = [...ASYLUM_DATES.map((d) => d.id), "asylumOutcome", "asylumOffice"] as const;
export type AsylumField = AsylumDateId | "asylumOutcome" | "asylumOffice";

/** The first day dated before one it follows, or null. */
export function asylumOrderProblem(t: Partial<Record<AsylumDateId, string>>): { field: AsylumDateId; message: string } | null {
  for (const d of ASYLUM_DATES) {
    const on = t[d.id];
    if (on === undefined) continue;
    for (const id of d.after) {
      const earlier = t[id];
      if (earlier !== undefined && on < earlier) {
        const before = ASYLUM_DATES.find((x) => x.id === id)!.label;
        return { field: d.id, message: `These two dates are out of order: "${d.label}" is before "${before}".` };
      }
    }
  }
  return null;
}

/** An asylum timeline's own answers, and who it counts as in the totals: a connection, or an account. */
export type AsylumSource = Partial<Record<AsylumDateId, string>> & { asylumOutcome?: OfficeOutcome; asylumOffice?: string; ipHash: string };

/**
 * Whether a shared timeline and a saved case are one case: two days the same, or one the same and nothing they both hold
 * that differs. Two people filed on one day read as one until something tells them apart, on purpose: counting too few
 * keeps "from at least five people" true, and counting one person twice wouldn't.
 */
export function sameAsylumCase(a: AsylumSource, b: AsylumSource): boolean {
  const both = ASYLUM_FIELDS.filter((f) => a[f] && b[f]);
  const days = ASYLUM_DATES.filter(({ id }) => both.includes(id) && a[id] === b[id]).length;
  return days >= 2 || (days === 1 && both.every((f) => a[f] === b[f]));
}

/**
 * Shared timelines and counted saved cases with each case once. A person can do both, and filling the form from the case
 * makes that the usual way. Each connection whose timeline is a saved case counts as that case's account, one account at
 * most, so a person who shared from two places is still one. The timeline nearest to a case fills what the case lacks, and
 * any other timeline of the same case is left out.
 *
 * Facts only ever go from a timeline to a saved case, and only to the account its connection counts as. Anyone can type a
 * day into the form: a saved case's facts on every timeline that names its day would let one person count as five and show
 * what theirs held, and one connection's facts on five accounts' cases would do the same with what it typed.
 */
export function asylumCasesOnce(shared: readonly AsylumSource[], saved: readonly AsylumSource[]): AsylumSource[] {
  const sameDays = (a: AsylumSource, b: AsylumSource) => ASYLUM_DATES.filter(({ id }) => a[id] && a[id] === b[id]).length;
  const pairs = shared
    .flatMap((t) => saved.filter((c) => sameAsylumCase(t, c)).map((c) => ({ t, c, days: sameDays(t, c) })))
    .sort((a, b) => b.days - a.days);
  const account = new Map<string, string>();
  for (const { t, c } of pairs) if (!account.has(t.ipHash)) account.set(t.ipHash, c.ipHash);
  const joined = pairs.filter(({ t, c }) => account.get(t.ipHash) === c.ipHash);
  const counted = new Set(joined.map(({ t }) => t));
  const filled = new Set<AsylumSource>();
  const own = saved.map((c) => {
    const near = joined.find((p) => p.c === c && !filled.has(p.t))?.t;
    if (!near) return c;
    filled.add(near);
    const row: Record<string, string> = {};
    for (const f of ASYLUM_FIELDS) {
      const v = c[f] || near[f];
      if (v) row[f] = v;
    }
    return { ...row, ipHash: c.ipHash } as AsylumSource;
  });
  return [...own, ...shared.filter((t) => !counted.has(t)).map((t) => ({ ...t, ipHash: account.get(t.ipHash) ?? t.ipHash }))];
}

/** The four waits the totals print, each between two of the days. */
export const ASYLUM_WAITS = [
  { id: "filedToFingerprints", from: "i589FiledOn", to: "asylumBiometricsOn" },
  { id: "filedToInterview", from: "i589FiledOn", to: "asylumInterviewOn" },
  { id: "interviewToDecision", from: "asylumInterviewOn", to: "asylumDecidedOn" },
  { id: "filedToDecision", from: "i589FiledOn", to: "asylumDecidedOn" },
] as const satisfies readonly { id: string; from: AsylumDateId; to: AsylumDateId }[];
export type AsylumWaitId = (typeof ASYLUM_WAITS)[number]["id"];

/** One timeline as the totals are worked out from it: how many days each step took, never a date. */
export type AsylumTotalsRow = { person: number; office?: string; outcome?: OfficeOutcome } & Partial<Record<AsylumWaitId, number>>;

/**
 * The shared asylum timelines as the server's totals read them: day counts, the office and the decision, with no date,
 * id or case. `person` numbers the connections 1, 2, 3 in this list alone, so the totals can count people without
 * being handed anything about them. The rows are sorted by what they hold, so their order says nothing either.
 */
export function asylumTotalsRows(timelines: readonly AsylumSource[]): AsylumTotalsRow[] {
  const rows = timelines.map((t) => {
    const row: Omit<AsylumTotalsRow, "person"> = {};
    if (t.asylumOffice) row.office = t.asylumOffice;
    if (t.asylumOutcome) row.outcome = t.asylumOutcome;
    for (const w of ASYLUM_WAITS) {
      const days = daysBetweenOrNull(t[w.from], t[w.to]);
      if (days !== null && days >= 0) row[w.id] = days;
    }
    return { by: t.ipHash, row, key: JSON.stringify(row) };
  });
  rows.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  const people = new Map<string, number>();
  return rows.map(({ by, row }) => {
    if (!people.has(by)) people.set(by, people.size + 1);
    return { person: people.get(by)!, ...row };
  });
}
