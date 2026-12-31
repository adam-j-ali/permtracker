/**
 * Which facts on a saved case count in the public figures, for every kind of case ("Your Cases in the Public Figures" in
 * the Privacy Policy): the day of each step and whether it was approved, the category, premium processing, a request for
 * evidence and its answer, the country of birth, the priority date, and the office, center or consulate.
 *
 * Only a field named here leaves for the merge (convex/caseFigures.ts, scripts/build_reported_cases.py app_record). What
 * never counts: a name, an employer, a law firm, a job, a case number, receipt number or A-number, why a visa was refused,
 * what an immigration judge decided, a note or a document. `NEVER_COUNTED` lists the fields that say one of those, and a
 * test fails when either list and the cases table disagree.
 *
 * An account that signed up under the policy naming these facts agreed there. One from before is asked once, and they
 * count only after its yes: `countsFacts`.
 */
import { PUBLIC_FIGURES_VERSION } from "./policyConsent";
import { casePriorityDate } from "./perm/calculators/priorityDate";
import { caseBasisOf, chargeabilityOf, i140CategoryFor, isEbCategory, needsLaborCertification, type CaseBasis } from "./perm/greenCard";
import { namedRfeForm, requestNoticeOf } from "./perm/rfeForms";
import { savedFactUseFor, type SavedFactAccount } from "./savedFactUses";

/** On once the Privacy Policy names these facts on the live site. */
export function factsOpen(): boolean {
  return process.env.PUBLIC_FIGURES_OPEN === "on";
}

/**
 * Whether the dates an account already counted, before the policy named every fact, go on counting until it answers the
 * one question. On once the live policy says so ("If you already count your cases, the dates you agreed to keep
 * counting"); its country, office and the rest still wait for a yes, and a no stops everything.
 */
export function earlierDatesCount(): boolean {
  return process.env.EARLIER_DATES_OPEN === "on";
}

interface Holder {
  user: { signupPolicyVersion?: string } | null | undefined;
  profile: { countCaseDates?: boolean; countCaseFactsVersion?: string } | null | undefined;
}

/** Whether this account agreed to the policy that names these facts: at sign-up, or by its own yes since. */
export function agreedToFacts({ user, profile }: Holder): boolean {
  const newest = [user?.signupPolicyVersion ?? "", profile?.countCaseFactsVersion ?? ""].sort()[1]!;
  return newest >= PUBLIC_FIGURES_VERSION;
}

/** Whether this account's facts count: the switch on, and the policy agreed to. */
export function countsFacts(h: Holder): boolean {
  return factsOpen() && h.profile?.countCaseDates === true && agreedToFacts(h);
}

/** Whether the one question may still be put: never after a no, whichever wording it was given to. */
export function asksFacts(h: Holder): boolean {
  return factsOpen() && h.profile?.countCaseDates !== false && !agreedToFacts(h);
}

/**
 * The days a PERM's audit was answered and a reconsideration or an appeal was asked for and answered. A later line of the
 * policy than the rest: an account from before it is asked by itself, inside the case (savedFactUses.ts `permReviews`), and
 * they count only after its yes.
 */
export const PERM_REVIEW_FIELDS = ["eta9089AuditResponseDate", "eta9089ReconsiderationDate", "eta9089ReconsiderationDeniedDate", "eta9089BalcaRequestDate"] as const;

/**
 * The day an appeal was answered, apart from the rest: another line of the policy ("Case Data") keeps the day the appeals
 * board decided out of the public figures, and names this exception (policy-covers-switches.test.ts).
 */
export const BALCA_ANSWER_COUNTED = true as boolean;

/** Whether this account's audit, reconsideration and appeal days count: its cases do, and it agreed to these by name. */
export function countsPermReviews(h: Holder & { user: SavedFactAccount | null | undefined }): boolean {
  return countsFacts(h) && savedFactUseFor(h.user, "permReviews");
}

/** Whether the updates saved from this account's USCIS account count: its cases do, and it agreed to these by name. */
export function countsAccountUpdates(h: Holder & { user: SavedFactAccount | null | undefined }): boolean {
  return countsFacts(h) && savedFactUseFor(h.user, "accountUpdates");
}

const PERM = ["pwdFilingDate", "pwdDeterminationDate", "eta9089FilingDate", "eta9089AuditDate", "eta9089CertificationDate", "eta9089DenialDate"] as const;
const WAGE_REVIEWS = [
  "pwdRedeterminationAskedDate", "pwdRedeterminationAnsweredDate", "pwdDirectorAskedDate", "pwdDirectorAnsweredDate",
  "pwdBalcaAskedDate", "pwdBalcaAnsweredDate",
] as const;
/** An H-1B's own days: a saved H-1B case is an employment case with none of the green card's. */
const H1B = ["lcaCertificationDate", "h1bFilingDate", "h1bApprovalDate", "h1bDenialDate", "premiumStartDate"] as const;
const I140 = ["i140FilingDate", "i140ApprovalDate", "i140DenialDate", "i140PremiumProcessing", "i140I907ReceivedDate", "i140ServiceCenter"] as const;
const I130 = ["familyCategory", "i130FilingDate", "i130ReceiptDate", "i130InterviewDate", "i130ApprovalDate", "i130DenialDate"] as const;
const PERMITS = ["eadApprovalDate", "apApprovalDate"] as const;
const I485 = ["i485FilingDate", "i485ReceiptDate", "i485BiometricsDate", "i485InterviewDate", "i485TransferDate", "i485ApprovalDate", "i485DenialDate", "i485FieldOffice", "cardReceivedDate"] as const;
const CONSULATE = [
  "nvcReceivedDate", "nvcWelcomeLetterDate", "nvcFeesPaidDate", "ds260SubmittedDate", "nvcDocumentarilyCompleteDate",
  "consularInterviewLetterDate", "consularInterviewDate", "consularAdminProcessingDate", "consularPost", "visaIssuedDate", "usEntryDate",
] as const;
const PERMIT_OF_STATUS = ["eadFilingDate", "eadApprovalDate", "eadReceivedDate"] as const;

/**
 * The fields each kind of case sends, by the cases table's own names. An asylum case's interview and decision go to the
 * asylum totals alone (caseFigures.ts countedAsylumCases); only its work permit and an I-730 for a relative are timed with everyone's.
 */
export const COUNTED_FIELDS = {
  employment: [...PERM, ...WAGE_REVIEWS, ...H1B, ...I140, ...PERMITS, ...I485, ...CONSULATE],
  family: [...I130, ...PERMITS, ...I485, ...CONSULATE],
  asylum: [...PERMIT_OF_STATUS, "i730FilingDate", "i730ApprovalDate", "i730DenialDate"],
  tps: ["i821FilingDate", "i821BiometricsDate", "i821ApprovalDate", "i821DenialDate", ...PERMIT_OF_STATUS],
  daca: ["dacaRequestType", "i821dFilingDate", "i821dBiometricsDate", "i821dApprovalDate", "i821dDenialDate"],
  n400: ["n400FilingDate", "n400BiometricsDate", "n400InterviewDate", "n400ApprovalDate", "n400DenialDate", "n400OathDate"],
  o1: ["o1FilingDate", "o1Premium", "o1ApprovalDate", "o1DenialDate"],
  opt: ["optCategory", "premiumStartDate", "optFilingDate", "optApprovalDate", "optDenialDate", "optCardReceivedDate"],
  i751: ["i751FilingDate", "i751BiometricsDate", "i751InterviewDate", "i751ApprovalDate", "i751DenialDate"],
  other: ["otherForm", "otherClass", "otherFilingDate", "otherBiometricsDate", "otherRfeDate", "otherInterviewDate", "otherApprovalDate", "otherDenialDate"],
  h4: ["h4StatusOnly", "h4FilingDate", "h4ApprovalDate", "h4DenialDate", "i539FilingDate", "i539ApprovalDate", "i539DenialDate"],
  k1: ["k1FilingDate", "k1ApprovalDate", "k1DenialDate", "k1NvcReceivedDate", "k1InterviewDate", "k1VisaIssuedDate", "k1EntryDate"],
} as const satisfies Record<CaseBasis, readonly string[]>;

/** The asylum totals' own fields: never merged with a dated report (lib/asylumTimeline.ts). */
export const ASYLUM_COUNTED_FIELDS = ["i589FilingDate", "asylumBiometricsDate", "asylumInterviewDate", "asylumDecisionDate", "asylumOffice", "asylumOfficeOutcome"] as const;

/** Fields the policy says never count, whatever the switch: they name someone or something, or say why. */
export const NEVER_COUNTED = [
  "employerName", "employerFein", "beneficiaryIdentifier", "positionTitle", "socCode", "socTitle", "caseNumber", "internalCaseNumber",
  "pwdCaseNumber", "eta9089CaseNumber", "i140ReceiptNumber", "i130ReceiptNumber", "i485ReceiptNumber", "i485jReceiptNumber",
  "eadReceiptNumber", "apReceiptNumber", "i589ReceiptNumber", "i730ReceiptNumber", "i907ReceiptNumber", "i821ReceiptNumber",
  "i821dReceiptNumber", "n400ReceiptNumber", "o1ReceiptNumber", "optReceiptNumber", "i751ReceiptNumber", "h4ReceiptNumber",
  "otherReceiptNumber", "k1ReceiptNumber", "i539ReceiptNumber", "nvcCaseNumber", "receiptChecks", "visaRefusalDate", "visaRefusalGround", "petitionKind", "judgeOutcome",
  "asylumJudgeDecisionDate", "asylumRemandDate", "immigrationCourt", "courtHearings", "noticeToAppearDate", "citizenshipCountry",
  "passportExpirationDate", "i94ExpirationDate", "visaStampExpirationDate", "notes", "documents", "roadName", "tags",
  "offeredWageAmount", "pwdWageAmount",
] as const;

/** A request for evidence as it counts: which form, the day it was issued and the day it was answered. Never its words. */
export interface CountedRequest {
  form: string;
  issued: string;
  answered?: string;
}

type Saved = { [field: string]: unknown };
const day = (v: unknown): string | undefined => (typeof v === "string" && v !== "" ? v : undefined);

function requestsOf(c: Saved): CountedRequest[] {
  const entries = (c.rfeEntries ?? []) as { form?: string; notice?: string; receivedDate?: string; responseSubmittedDate?: string }[];
  return entries.flatMap((e) => {
    const form = namedRfeForm(e);
    const issued = day(e.receivedDate);
    // A notice of intent to deny or revoke isn't a request for evidence, and one that names no form can't be timed.
    if (!form || !issued || requestNoticeOf(e)) return [];
    const answered = day(e.responseSubmittedDate);
    return [{ form, issued, ...(answered ? { answered } : {}) }];
  });
}

const NONE: ReadonlySet<string> = new Set();

/**
 * Dates kept from before an employment case's category changed. A category with no labor certification counts in no PERM
 * figure, and an EB-4 or EB-5 petition is the I-360 or the I-526, never an I-140.
 */
function notItsOwn(c: Saved): ReadonlySet<string> {
  const perm = needsLaborCertification(c as Parameters<typeof needsLaborCertification>[0]);
  const i140 = !isEbCategory(c.ebCategory) || i140CategoryFor(c.ebCategory) !== undefined;
  return new Set([...(perm ? [] : [...PERM, ...WAGE_REVIEWS]), ...(i140 ? [] : I140)]);
}

/**
 * One saved case as the merge takes it: its kind and the counted facts it holds, or null when it holds none. A derivative
 * case's petition is the main applicant's, so its priority date, read from there, is left to the main case. `permReviews`:
 * the account agreed to the audit, reconsideration and appeal days too (`countsPermReviews`).
 */
export function countedFacts(c: Saved, permReviews = false, balcaAnswer: boolean = BALCA_ANSWER_COUNTED): Record<string, unknown> | null {
  const basis = caseBasisOf(c as Parameters<typeof caseBasisOf>[0]);
  const out: Record<string, unknown> = {};
  const left = basis === "employment" ? notItsOwn(c) : NONE;
  // Only where the case's own PERM counts, and never on a derivative's: that PERM is the main applicant's.
  const reviewed = basis === "employment" && permReviews && !c.derivative && !left.has("eta9089FilingDate");
  const reviews = reviewed ? [...PERM_REVIEW_FIELDS, ...(balcaAnswer ? ["eta9089BalcaDecisionDate"] : [])] : [];
  for (const f of [...COUNTED_FIELDS[basis], ...reviews]) {
    if (!left.has(f) && c[f] !== undefined && c[f] !== null && c[f] !== "") out[f] = c[f];
  }
  const road = basis === "employment" || basis === "family";
  if (road) {
    const priority = casePriorityDate(c as Parameters<typeof casePriorityDate>[0]);
    if (priority && priority.from !== "main") out.priorityDate = priority.date;
    const country = chargeabilityOf(c as Parameters<typeof chargeabilityOf>[0]);
    if (country) out.country = country;
    if (basis === "employment") {
      const category = day(c.ebCategory) ?? day(c.i140Category);
      if (category) out.category = category;
      const asked = left.has("eta9089FilingDate") ? undefined : ((c.rfiEntries ?? []) as { receivedDate?: string; responseSubmittedDate?: string }[]).find((e) => day(e.receivedDate));
      if (asked) out.rfi = { issued: asked.receivedDate!, ...(day(asked.responseSubmittedDate) ? { answered: asked.responseSubmittedDate! } : {}) };
    }
  }
  const requests = requestsOf(c);
  if (requests.length > 0) out.requests = requests;
  return Object.keys(out).length > 0 ? { basis, ...out } : null;
}
