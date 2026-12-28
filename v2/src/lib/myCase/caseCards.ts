/**
 * A person's saved cases as one short line per form: "I-485, green card, waiting, 132 days". The picture of all their
 * cases (src/lib/myCase/casesPicture.ts), its words to paste, and the "At a glance" list on their cases page all read
 * this, so none of them can tell a case differently.
 *
 * The dates are the case's own. Where the receipt alert has read a newer status from USCIS, its words and day stand
 * beside them, and a decision it read counts as one, without a day: only the case says which day USCIS decided.
 */
import { claimDecidedOn, type CaseOutcomeFacts } from "@convex/lib/caseOutcomes";
import { holdsPermNumber, holdsWageRequest } from "@convex/lib/dolCaseNumber";
import { eta9089Filed, i140Filed, withoutPlannedFilings, type FiledInput } from "@convex/lib/perm/filed";
import { petitionFormOf } from "@convex/lib/perm/greenCard";
import { denialStands } from "@convex/lib/road/caseRoadView";
import { isFinalStatus, watchableReceipt } from "@convex/lib/uscisWatch";

import { estimateOfStep, type WindowStepId } from "@/lib/caseRoadView";
import { VISA_PETITION_DATES } from "@/lib/caseStepEstimates";

import { shownStatus, type ReceiptWatchReading } from "@/lib/myReceipts";
import { daysBetween } from "@/lib/time";

/** `ended`: withdrawn, closed or rejected, which is neither an approval nor a denial. */
export type CaseCardTone = "good" | "bad" | "waiting" | "ended";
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

interface FormRow {
  form: string;
  name: string;
  filed: string;
  /** The field that holds its approval, or how the case gives the day (asylum: the office's or a judge's). */
  yes: string | ((c: Row) => string | null);
  no?: string;
  receipt?: string;
  /** The word for its good end. */
  word?: string;
  /** The road step whose denial can be reopened or appealed, so a denial is said only while it stands. */
  step?: Parameters<typeof denialStands>[1];
  /** The decision day is saved without saying which way it went: the card says "Decided" and takes no side. */
  eitherWay?: true;
  /** The form's number where the kind of case changes it. */
  formOf?: (c: Record<string, unknown>) => string;
  /** DOL's number for it is on the case: it's listed without a day, as a receipt is. */
  numbered?: (c: Record<string, unknown>) => boolean;
  /** Filed beside a main form and decided on its own (the work permit): while both wait it's listed under that form. */
  beside?: true;
  /** How it ended when no decision day is saved: what a later filing proves, or DOL's live status. */
  endedAs?: (c: Record<string, unknown>) => Exclude<CaseCardTone, "waiting"> | null;
}

/** How DOL's live status for the PERM number in the DOL case number box ends the case, null while it's open. */
function dolEnd(c: Record<string, unknown>): Exclude<CaseCardTone, "waiting"> | null {
  if (!holdsPermNumber({ caseNumber: c.caseNumber as string | undefined }) || typeof c.liveStatus !== "string") return null;
  const status = c.liveStatus.trim().toUpperCase();
  return status.startsWith("CERTIFIED") ? "good" : status.startsWith("DENIED") ? "bad" : status === "WITHDRAWN" ? "ended" : null;
}

/** Each form a case can hold dates for, in the order of a road. */
const FORMS: readonly FormRow[] = [
  { form: "PWD", name: "Wage request", filed: "pwdFilingDate", yes: "pwdDeterminationDate", word: "Issued", numbered: (c) => holdsWageRequest(c), endedAs: (c) => (eta9089Filed(c as FiledInput) ? "good" : null) },
  { form: "PERM", name: "Labor certification", filed: "eta9089FilingDate", yes: "eta9089CertificationDate", no: "eta9089DenialDate", word: "Certified", step: "perm", numbered: (c) => holdsPermNumber(c), endedAs: (c) => (i140Filed(c as FiledInput) ? "good" : c.eta9089DenialDate ? null : dolEnd(c)) },
  { form: "I-130", name: "Family petition", filed: "i130FilingDate", yes: "i130ApprovalDate", no: "i130DenialDate", receipt: "i130ReceiptNumber", step: "i130" },
  { form: "I-140", name: "Immigrant petition", filed: "i140FilingDate", yes: "i140ApprovalDate", no: "i140DenialDate", receipt: "i140ReceiptNumber", step: "i140", formOf: (c) => petitionFormOf(c) },
  { form: "I-485", name: "Green card", filed: "i485FilingDate", yes: "i485ApprovalDate", no: "i485DenialDate", receipt: "i485ReceiptNumber", step: "i485" },
  { form: "I-765", name: "Work permit", filed: "eadFilingDate", yes: "eadApprovalDate", no: "eadDenialDate", receipt: "eadReceiptNumber", beside: true },
  { form: "I-131", name: "Travel document", filed: "apFilingDate", yes: "apApprovalDate", no: "apDenialDate", receipt: "apReceiptNumber", beside: true },
  { form: "I-589", name: "Asylum", filed: "i589FilingDate", yes: (c) => claimDecidedOn(c as CaseOutcomeFacts), receipt: "i589ReceiptNumber", word: "Decided", eitherWay: true },
  { form: "I-821", name: "TPS", filed: "i821FilingDate", yes: "i821ApprovalDate", no: "i821DenialDate", receipt: "i821ReceiptNumber" },
  { form: "I-821D", name: "DACA", filed: "i821dFilingDate", yes: "i821dApprovalDate", no: "i821dDenialDate", receipt: "i821dReceiptNumber" },
  { form: "N-400", name: "Citizenship", filed: "n400FilingDate", yes: "n400ApprovalDate", no: "n400DenialDate", receipt: "n400ReceiptNumber" },
  { form: "I-129", name: "O-1 petition", filed: "o1FilingDate", yes: "o1ApprovalDate", no: "o1DenialDate", receipt: "o1ReceiptNumber" },
  { form: "I-765", name: "OPT work permit", filed: "optFilingDate", yes: "optApprovalDate", no: "optDenialDate", receipt: "optReceiptNumber" },
  { form: "I-751", name: "Removing conditions", filed: "i751FilingDate", yes: "i751ApprovalDate", no: "i751DenialDate", receipt: "i751ReceiptNumber" },
  { form: "I-765", name: "H-4 work permit", filed: "h4FilingDate", yes: "h4ApprovalDate", no: "h4DenialDate", receipt: "h4ReceiptNumber" },
  { form: "I-129F", name: "Fiancé(e) petition", filed: "k1FilingDate", yes: "k1ApprovalDate", no: "k1DenialDate", receipt: "k1ReceiptNumber" },
  { form: "I-730", name: "Petition for a spouse or child", filed: "i730FilingDate", yes: "i730ApprovalDate", no: "i730DenialDate", receipt: "i730ReceiptNumber" },
  { form: "I-539", name: "Change or extension of status", filed: "i539FilingDate", yes: "i539ApprovalDate", no: "i539DenialDate", receipt: "i539ReceiptNumber" },
  { form: "LCA", name: "Labor condition application", filed: "lcaFilingDate", yes: "lcaCertificationDate", word: "Certified" },
  { form: "I-129", name: "H-1B petition", filed: "h1bFilingDate", yes: "h1bApprovalDate", no: "h1bDenialDate", receipt: "h1bReceiptNumber" },
  { form: "ETA 9142", name: "Temporary labor certification", filed: "h2ApplicationDate", yes: "h2CertificationDate", no: "h2DenialDate", word: "Certified" },
  { form: "I-129", name: "Temporary worker petition", filed: "h2PetitionFilingDate", yes: "h2PetitionApprovalDate", no: "h2PetitionDenialDate", receipt: "h2ReceiptNumber", formOf: (c) => (c.caseType === "cw1" ? "I-129CW" : "I-129") },
];

/** How USCIS's status ends a case, or null while it's still waiting. */
const endOf = (read: { grp: string; status: string }): Exclude<CaseCardTone, "waiting"> | null =>
  !isFinalStatus(read.grp, read.status) ? null : read.grp === "approved" ? "good" : read.grp === "denied" ? "bad" : "ended";
const END_WORDS = { good: "Approved", bad: "Denied" } as const;

const day = (v: unknown): string | null => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);

/** The filing each dated estimate is about (estimateOfStep), so a form's row can say when it's likely decided. */
const ESTIMATED: Readonly<Partial<Record<ReturnType<typeof estimateOfStep>, string>>> = {
  pwd: "pwdFilingDate", perm: "eta9089FilingDate", i130: "i130FilingDate", i140: "i140FilingDate", i485: "i485FilingDate",
  i821: "i821FilingDate", tpsEad: "eadFilingDate", i821d: "i821dFilingDate", dacaEad: "eadFilingDate", n400: "n400FilingDate",
  o1: "o1FilingDate", opt: "optFilingDate", i751: "i751FilingDate", h4: "h4FilingDate", h4Stay: "i539FilingDate", k1: "k1FilingDate",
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
      const filed = day(c[f.filed]);
      const receipt = f.receipt && typeof c[f.receipt] === "string" ? watchableReceipt(c[f.receipt] as string) : null;
      if (filed ? filed > today : !receipt && !f.numbered?.(c)) continue;
      const yes = day(typeof f.yes === "string" ? c[f.yes] : f.yes(c));
      const no = f.no ? day(c[f.no]) : null;
      const approved = yes && yes <= today ? yes : null;
      const denied = !approved && no && no <= today && (!f.step || denialStands(c as never, f.step)) ? no : null;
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

