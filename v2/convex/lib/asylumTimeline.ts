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
import { firstOutOfOrder } from "./stepOrder";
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
export const asylumOrderProblem = (t: Partial<Record<AsylumDateId, string>>) => firstOutOfOrder<AsylumDateId>(ASYLUM_DATES, t);

/** What is told of one asylum case. */
export type AsylumFacts = Partial<Record<AsylumDateId, string>> & { asylumOutcome?: OfficeOutcome; asylumOffice?: string };

/** A shared timeline, the connection it came from, and its mark (`asylumMark` in convex/caseFigures.ts). */
export type SharedAsylum = AsylumFacts & { ipHash: string; mark: string };

/**
 * One case as the totals count it. `person` is who it's about: a connection's timelines are one person's, and each saved case
 * is its own, because a firm's account holds many people's. `heldBy` is every account that keeps it, or the connection that
 * shared it: a figure all of whose people sit in one of them would show a firm's own clients (`minOutside` in
 * scripts/data/asylum_figure_rules.json). `marks` is one for each saved copy and shared timeline that tells of the case, so a
 * published figure comes down once any of them is taken back.
 */
export type AsylumSource = AsylumFacts & { person: string; heldBy: readonly string[]; marks: readonly string[] };

/** One account's copy of a saved case, with its I-589's receipt number where it has one, read to match copies and dropped. */
export type SavedAsylum = AsylumSource & { receipt?: string };

const sameDays = (a: AsylumFacts, b: AsylumFacts) => ASYLUM_DATES.filter(({ id }) => a[id] && a[id] === b[id]).length;
const either = (a: readonly string[], b: readonly string[]) => [...new Set([...a, ...b])];
const nothingDiffers = (a: AsylumFacts, b: AsylumFacts) => ASYLUM_FIELDS.every((f) => !a[f] || !b[f] || a[f] === b[f]);

/**
 * Whether two tellings are one case: two days the same, or one the same and nothing they both hold that differs. Two people
 * filed on one day read as one until something tells them apart, on purpose: counting too few keeps "from at least five
 * people" true, and counting one person twice wouldn't.
 */
export function sameAsylumCase(a: AsylumFacts, b: AsylumFacts): boolean {
  const days = sameDays(a, b);
  return days >= 2 || (days === 1 && nothingDiffers(a, b));
}

/**
 * Saved cases with each one once, held by every account that keeps it: a firm and its client can both keep one. Two receipt
 * numbers say whether two copies are one case; without both, the days do. Inside one account anything that differs tells two
 * clients apart. The copy holding most is the one counted, and the fullest go first, so a thin copy joins one case.
 */
export function savedAsylumOnce(copies: readonly SavedAsylum[]): AsylumSource[] {
  const held = (c: SavedAsylum) => ASYLUM_FIELDS.filter((f) => c[f]).length;
  const oneCase = (a: SavedAsylum, b: SavedAsylum) => {
    if (a.receipt && b.receipt) return a.receipt === b.receipt;
    const oneAccount = a.heldBy.some((h) => b.heldBy.includes(h));
    return sameAsylumCase(a, b) && (!oneAccount || nothingDiffers(a, b));
  };
  const cases: SavedAsylum[] = [];
  for (const copy of [...copies].sort((a, b) => held(b) - held(a))) {
    const at = cases.findIndex((c) => oneCase(c, copy));
    if (at < 0) cases.push(copy);
    else {
      const kept = cases[at]!;
      cases[at] = { ...kept, receipt: kept.receipt ?? copy.receipt, heldBy: either(kept.heldBy, copy.heldBy), marks: either(kept.marks, copy.marks) };
    }
  }
  return cases.map(({ receipt: _receipt, ...c }) => c);
}

/**
 * Shared timelines and counted saved cases with each case once. A person can do both, and filling the form from the case
 * makes that the usual way. Each connection whose timeline is a saved case counts as that case's person, one person at
 * most, so someone who shared from two places is still one. The timeline nearest to a case fills what the case lacks, and
 * any other timeline of a saved case is left out.
 *
 * Facts only ever go from a timeline to a saved case, and only to the person its connection counts as. Anyone can type a
 * day into the form: a saved case's facts on every timeline that names its day would let one person count as five and show
 * what theirs held, and one connection's facts on five people's cases would do the same with what it typed.
 */
export function asylumCasesOnce(shared: readonly SharedAsylum[], saved: readonly AsylumSource[]): AsylumSource[] {
  const pairs = shared
    .flatMap((t) => saved.filter((c) => sameAsylumCase(t, c)).map((c) => ({ t, c, days: sameDays(t, c) })))
    .sort((a, b) => b.days - a.days);
  const caseOf = new Map<string, AsylumSource>();
  for (const { t, c } of pairs) if (!caseOf.has(t.ipHash)) caseOf.set(t.ipHash, c);
  const joined = pairs.filter(({ t, c }) => caseOf.get(t.ipHash)!.person === c.person);
  const counted = new Set(pairs.map(({ t }) => t));
  const filled = new Set<SharedAsylum>();
  const own = saved.map((c) => {
    const near = joined.find((p) => p.c === c && !filled.has(p.t))?.t;
    // Every timeline told of this case, one left out because the case already says it included: its owner may take it back.
    const told = [...counted].filter((t) => t === near || caseOf.get(t.ipHash) === c).map((t) => t.mark);
    const marks = either(c.marks, told);
    if (!near) return { ...c, marks };
    filled.add(near);
    const row: Record<string, string> = {};
    for (const f of ASYLUM_FIELDS) {
      const v = c[f] || near[f];
      if (v) row[f] = v;
    }
    return { ...row, person: c.person, heldBy: c.heldBy, marks };
  });
  const rest = shared.filter((t) => !counted.has(t)).map(({ ipHash, mark, ...t }): AsylumSource => {
    const { person, heldBy } = caseOf.get(ipHash) ?? { person: ipHash, heldBy: [ipHash] };
    return { ...t, person, heldBy, marks: [mark] };
  });
  return [...own, ...rest];
}

/** The four waits the totals print, each between two of the days. */
export const ASYLUM_WAITS = [
  { id: "filedToFingerprints", from: "i589FiledOn", to: "asylumBiometricsOn" },
  { id: "filedToInterview", from: "i589FiledOn", to: "asylumInterviewOn" },
  { id: "interviewToDecision", from: "asylumInterviewOn", to: "asylumDecidedOn" },
  { id: "filedToDecision", from: "i589FiledOn", to: "asylumDecidedOn" },
] as const satisfies readonly { id: string; from: AsylumDateId; to: AsylumDateId }[];
export type AsylumWaitId = (typeof ASYLUM_WAITS)[number]["id"];

/** One case as the totals are worked out from it: how many days each step took, never a date. */
export type AsylumTotalsRow = { person: number; heldBy: number[]; marks: string[]; office?: string; outcome?: OfficeOutcome } & Partial<Record<AsylumWaitId, number>>;

/** Numbers whatever it's handed 1, 2, 3, in the order it first sees each. */
function numbered(): (key: string) => number {
  const seen = new Map<string, number>();
  return (key) => {
    if (!seen.has(key)) seen.set(key, seen.size + 1);
    return seen.get(key)!;
  };
}

/**
 * The asylum cases as the server's totals read them: day counts, the office and the decision, with no date, id or case.
 * `person` and `heldBy` are numbers that mean something in this list alone, so the totals can count people, and see whether
 * one account holds them all, without being handed anything about either. A mark says only whether what a published figure
 * was made from is still here. The rows are sorted by what they hold, so their order says nothing.
 */
export function asylumTotalsRows(cases: readonly AsylumSource[]): AsylumTotalsRow[] {
  const rows = cases.map((t) => {
    const row: Omit<AsylumTotalsRow, "person" | "heldBy" | "marks"> = {};
    if (t.asylumOffice) row.office = t.asylumOffice;
    if (t.asylumOutcome) row.outcome = t.asylumOutcome;
    for (const w of ASYLUM_WAITS) {
      const days = daysBetweenOrNull(t[w.from], t[w.to]);
      if (days !== null && days >= 0) row[w.id] = days;
    }
    return { t, row, key: JSON.stringify(row) };
  });
  rows.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  const [person, holder] = [numbered(), numbered()];
  return rows.map(({ t, row }) => ({ person: person(t.person), heldBy: t.heldBy.map(holder), marks: [...t.marks], ...row }));
}
