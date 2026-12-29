/**
 * Each form a case can hold dates for, and which field holds its filing and its decision. The cases at a glance
 * (./caseCards.ts) and the timeline's bars (src/lib/timeline/milestones.ts) both read this.
 */
import { otherCaseForm } from "@convex/lib/perm/greenCard";
import { claimDecidedOn, type CaseOutcomeFacts } from "@convex/lib/caseOutcomes";
import { holdsPermNumber, holdsWageRequest } from "@convex/lib/dolCaseNumber";
import { eta9089Filed, i140Filed, type FiledInput } from "@convex/lib/perm/filed";
import { petitionFormOf } from "@convex/lib/perm/greenCard";
import { denialStands } from "@convex/lib/road/caseRoadView";

/** `ended`: withdrawn, closed or rejected, which is neither an approval nor a denial. */
export type CaseEnd = "good" | "bad" | "ended";

export interface FormRow {
  form: string;
  name: string;
  filed: string;
  /** The field that holds its approval, or how the case gives the day (asylum: the office's or a judge's). */
  yes: string | ((c: Record<string, unknown>) => string | null);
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
  endedAs?: (c: Record<string, unknown>) => CaseEnd | null;
}

/** How DOL's live status for the PERM number in the DOL case number box ends the case, null while it's open. */
function dolEnd(c: Record<string, unknown>): CaseEnd | null {
  if (!holdsPermNumber({ caseNumber: c.caseNumber as string | undefined }) || typeof c.liveStatus !== "string") return null;
  const status = c.liveStatus.trim().toUpperCase();
  return status.startsWith("CERTIFIED") ? "good" : status.startsWith("DENIED") ? "bad" : status === "WITHDRAWN" ? "ended" : null;
}

/** Each form a case can hold dates for, in the order of a road. */
export const FORMS: readonly FormRow[] = [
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
  // A case on any other form, named by the form it's on.
  { form: "USCIS form", name: "Another USCIS form", filed: "otherFilingDate", yes: "otherApprovalDate", no: "otherDenialDate", receipt: "otherReceiptNumber", formOf: (c) => otherCaseForm(c) },
  { form: "LCA", name: "Labor condition application", filed: "lcaFilingDate", yes: "lcaCertificationDate", word: "Certified" },
  { form: "I-129", name: "H-1B petition", filed: "h1bFilingDate", yes: "h1bApprovalDate", no: "h1bDenialDate", receipt: "h1bReceiptNumber" },
  { form: "ETA 9142", name: "Temporary labor certification", filed: "h2ApplicationDate", yes: "h2CertificationDate", no: "h2DenialDate", word: "Certified" },
  { form: "I-129", name: "Temporary worker petition", filed: "h2PetitionFilingDate", yes: "h2PetitionApprovalDate", no: "h2PetitionDenialDate", receipt: "h2ReceiptNumber", formOf: (c) => (c.caseType === "cw1" ? "I-129CW" : "I-129") },
];

const day = (v: unknown): string | null => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);

/** The days a case holds for one form: its filing, and the decision that stands by `today`. */
export function formDays(f: FormRow, c: Record<string, unknown>, today: string): { filed: string | null; approved: string | null; denied: string | null } {
  const yes = day(typeof f.yes === "string" ? c[f.yes] : f.yes(c));
  const no = f.no ? day(c[f.no]) : null;
  const approved = yes && yes <= today ? yes : null;
  return { filed: day(c[f.filed]), approved, denied: !approved && no && no <= today && (!f.step || denialStands(c as never, f.step)) ? no : null };
}
