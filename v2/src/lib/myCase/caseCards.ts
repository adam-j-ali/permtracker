/**
 * A person's saved cases as one short line per form: "I-485, green card, waiting, 132 days". The picture of all their
 * cases (src/lib/myCase/casesPicture.ts), its words to paste, and the "At a glance" list on their cases page all read
 * this, so none of them can tell a case differently.
 *
 * The dates are the case's own. Where the receipt alert has read a newer status from USCIS, its words and day stand
 * beside them, and a decision it read counts as one, without a day: only the case says which day USCIS decided.
 */
import { withoutPlannedFilings } from "@convex/lib/perm/filed";
import { isFinalStatus, watchableReceipt } from "@convex/lib/uscisWatch";

import { estimateOfStep, type WindowStepId } from "@/lib/caseRoadView";
import { VISA_PETITION_DATES } from "@/lib/caseStepEstimates";

import { FORMS, formDays, type CaseEnd } from "@/lib/myCase/forms";
import { shownStatus, type ReceiptWatchReading } from "@/lib/myReceipts";
import { daysBetween } from "@/lib/time";

/** `ended`: withdrawn, closed or rejected, which is neither an approval nor a denial. */
export type CaseCardTone = CaseEnd | "waiting";
export type CaseCardWhose = "own" | "spouse" | "child";

export interface CaseCard {
  key: string;
  caseId: string;
  /** "I-485", "PERM". */
  form: string;
  /** What people call it: "Green card". */
  name: string;
  whose: CaseCardWhose;
  /** "Waiting", "Approved", "Certified", "Denied", or USCIS's own words for the status it last read. */
  status: string;
  tone: CaseCardTone;
  /** The filing day, or null where only the receipt number is saved. */
  filed: string | null;
  /** The decision day, or null while it's waiting. */
  decided: string | null;
  /** The day USCIS's words changed, when `status` is USCIS's. */
  statusOn: string | null;
  /** Days from filing to the decision, or to today; null without a filing day. */
  days: number | null;
  /** The newest coded update in the person's own USCIS account ("FTA1"), while the case waits. */
  update: { code: string; on: string } | null;
}

type Row = Record<string, unknown> & { _id: string };

/** A receipt's newest coded update, from what the person saved of their own USCIS account. */
export type UpdatesByReceipt = ReadonlyMap<string, { code: string; on: string }>;

/** How USCIS's status ends a case, or null while it's still waiting. */
const endOf = (read: { grp: string; status: string }): CaseEnd | null =>
  !isFinalStatus(read.grp, read.status) ? null : read.grp === "approved" ? "good" : read.grp === "denied" ? "bad" : "ended";
const END_WORDS = { good: "Approved", bad: "Denied" } as const;

/** The filing each dated estimate is about (estimateOfStep), so a form's row can say when it's likely decided. */
const ESTIMATED: Readonly<Partial<Record<ReturnType<typeof estimateOfStep>, string>>> = {
  pwd: "pwdFilingDate", perm: "eta9089FilingDate", i130: "i130FilingDate", i140: "i140FilingDate", i485: "i485FilingDate",
  i821: "i821FilingDate", tpsEad: "eadFilingDate", i821d: "i821dFilingDate", dacaEad: "eadFilingDate", n400: "n400FilingDate",
  o1: "o1FilingDate", opt: "optFilingDate", i751: "i751FilingDate", h4: "h4FilingDate", h4Stay: "i539FilingDate", k1: "k1FilingDate", other: "otherFilingDate",
};

/** The key of the card an estimate at `step` belongs to, or null when no form is filed there. */
export function cardKeyAt(c: Row, step: WindowStepId): string | null {
  const filed = step === "visaPetition" ? VISA_PETITION_DATES[c.caseType as keyof typeof VISA_PETITION_DATES]?.filed : ESTIMATED[estimateOfStep(c, step)];
  return filed ? `${c._id}-${filed}` : null;
}

const WHOSE: Readonly<Record<string, CaseCardWhose>> = { spouse: "spouse", child: "child" };

const WHOSE_ORDER: readonly CaseCardWhose[] = ["own", "spouse", "child"];

/** Words before a card that isn't the person's own: "Spouse's I-765". */
export const WHOSE_WORDS: Readonly<Record<CaseCardWhose, string>> = { own: "", spouse: "Spouse's ", child: "Child's " };

/**
 * Every form filed on the person's own and their family's cases: what's waiting first, then what's decided. In each the
 * person's own come before their family's, a main form before what's filed beside it while both wait, then the newest
 * filing. The sample, a duplicate, and a filing dated ahead of today are left out. A form
 * with only its receipt number saved is listed without its days.
 */
export function caseCards(cases: readonly Row[], today: string, watches: ReadonlyMap<string, ReceiptWatchReading> = new Map(), updates: UpdatesByReceipt = new Map()): CaseCard[] {
  const out: (CaseCard & { rank: number })[] = [];
  for (const c of cases) {
    if (c.isSample === true || c.duplicateOf) continue;
    for (const [at, f] of FORMS.entries()) {
      const { filed, approved, denied } = formDays(f, c, today);
      const receipt = f.receipt && typeof c[f.receipt] === "string" ? watchableReceipt(c[f.receipt] as string) : null;
      if (filed ? filed > today : !receipt && !f.numbered?.(c)) continue;
      const read = !approved && !denied && receipt ? shownStatus(watches.get(receipt) ?? null, null) : null;
      const readEnd = read ? endOf(read) : !approved && !denied ? (f.endedAs?.(withoutPlannedFilings(c, today)) ?? null) : null;
      // A final status we read ends the count with no day: `sinceDay` is when a check first saw it, which for a receipt
      // decided before it was followed is years after USCIS decided.
      const decided = approved ?? denied;
      const endWord = readEnd === "good" ? (f.word ?? END_WORDS.good) : readEnd === "bad" ? END_WORDS.bad : readEnd === "ended" && !read ? "Withdrawn" : null;
      const tone: CaseCardTone = approved ? (f.eitherWay ? "ended" : "good") : denied ? "bad" : (readEnd ?? "waiting");
      out.push({
        key: `${c._id}-${f.filed}`,
        caseId: c._id,
        form: f.formOf?.(c) ?? f.form,
        name: f.name,
        whose: WHOSE[String(c.householdRole ?? "")] ?? "own",
        status: approved ? (f.word ?? "Approved") : denied ? "Denied" : (endWord ?? read?.status ?? "Waiting"),
        tone,
        filed,
        decided,
        statusOn: read && !readEnd ? read.sinceDay : null,
        days: filed && (decided || tone === "waiting") ? Math.max(0, daysBetween(filed, decided ?? today)) : null,
        update: tone === "waiting" && receipt ? (updates.get(receipt) ?? null) : null,
        rank: (tone === "waiting" && f.beside ? FORMS.length : 0) + at,
      });
    }
  }
  const open = (c: CaseCard) => (c.tone === "waiting" ? 0 : 1);
  const beside = (c: { rank: number }) => Number(c.rank >= FORMS.length);
  return out
    .sort(
      (a, b) =>
        open(a) - open(b) ||
        WHOSE_ORDER.indexOf(a.whose) - WHOSE_ORDER.indexOf(b.whose) ||
        beside(a) - beside(b) ||
        (b.filed ?? "").localeCompare(a.filed ?? "") ||
        a.rank - b.rank ||
        a.key.localeCompare(b.key),
    )
    .map(({ rank: _rank, ...card }) => card);
}

