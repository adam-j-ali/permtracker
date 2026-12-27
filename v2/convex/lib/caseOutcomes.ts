/**
 * How a case came out where a day alone doesn't say: what USCIS's asylum office decided, the date on the Notice to
 * Appear, and what an immigration judge ordered. The judge's day is asylumCourt.ts's `asylumJudgeDecisionDate`, which any
 * case in court may keep once this opens.
 *
 * Closed until the Privacy Policy names them: the switch is the Convex env var CASE_OUTCOMES_OPEN, set with
 * `npx convex env set CASE_OUTCOMES_OPEN on`; anything but "on" is off. While off, every save refuses a new one
 * (convex/cases.ts) and the pages, which ask myRoad.caseOutcomesOpen, offer none.
 *
 * Personal-only (PERSONAL_ONLY_FIELDS, perm/greenCard.ts): never read by the assistant, a firm's client view, a calendar or
 * a public figure.
 *
 * THE RULE on a missed hearing is INA 240(b)(5)(C) (8 U.S.C. 1229a(b)(5)(C), read December 23 2026): an order entered in
 * absentia may be rescinded only "(i) upon a motion to reopen filed within 180 days after the date of the order of removal
 * if the alien demonstrates that the failure to appear was because of exceptional circumstances", or "(ii) upon a motion to
 * reopen filed at any time" for no notice, or custody with no fault of theirs; filing "shall stay the removal of the alien
 * pending disposition of the motion by the immigration judge".
 */
import { isValidISODate } from "./dateValidation";
import { dayFromNumber, dayNumber } from "./time";

/** What an asylum office does with an I-589: USCIS's own three answers (a referral sends the case to a judge). */
export const OFFICE_OUTCOMES = [
  { value: "granted", label: "Granted" },
  { value: "referred", label: "Referred to an immigration judge" },
  { value: "denied", label: "Denied" },
] as const;
export type OfficeOutcome = (typeof OFFICE_OUTCOMES)[number]["value"];

/** What a judge orders, as EOIR's figures group the ends of a case, with asylum and a missed hearing apart. */
export const JUDGE_OUTCOMES = [
  { value: "asylum", label: "Asylum granted" },
  { value: "withholding", label: "Withholding of removal or CAT protection granted" },
  { value: "relief", label: "Other relief granted" },
  { value: "terminated", label: "Case terminated or dismissed" },
  { value: "voluntary", label: "Voluntary departure" },
  { value: "removal", label: "Ordered removed" },
  { value: "absentia", label: "Ordered removed after a missed hearing (in absentia)" },
] as const;
export type JudgeOutcome = (typeof JUDGE_OUTCOMES)[number]["value"];

export const CASE_OUTCOME_FIELDS = ["asylumOfficeOutcome", "noticeToAppearDate", "judgeOutcome"] as const;
export type CaseOutcomeField = (typeof CASE_OUTCOME_FIELDS)[number];

export const CASE_OUTCOME_LABELS: Record<CaseOutcomeField, string> = {
  asylumOfficeOutcome: "What the asylum office decided",
  noticeToAppearDate: "Date on the Notice to Appear",
  judgeOutcome: "What the judge decided",
};

export const CASE_OUTCOMES_CLOSED = "How a case was decided, and the date on a Notice to Appear, can't be kept yet.";
const OFFICE_KIND = "Only an asylum case holds an asylum office's decision.";

/** Whether this deployment keeps them: only "on" opens it. Read from its env var, server side. */
export function caseOutcomesOpen(): boolean {
  return process.env.CASE_OUTCOMES_OPEN === "on";
}

/** What the rules below read; a road's case (road/caseRoadView.ts) and a saved case both hold it. */
export type CaseOutcomeFacts = Partial<Record<CaseOutcomeField, string | null | undefined>> & {
  asylumDecisionDate?: string | null;
  asylumJudgeDecisionDate?: string | null;
  asylumRemandDate?: string | null;
};

const label = (list: readonly { value: string; label: string }[], value: unknown): string | null => list.find((o) => o.value === value)?.label ?? null;
export const officeOutcomeLabel = (value: unknown): string | null => label(OFFICE_OUTCOMES, value);
export const judgeOutcomeLabel = (value: unknown): string | null => label(JUDGE_OUTCOMES, value);

/** Why a save can't keep what it sends, or null. A clear, an absent field and what the case already holds are taken. */
export function caseOutcomesRefused(sent: CaseOutcomeFacts, open: boolean, asylum: boolean, kept: CaseOutcomeFacts = {}): string | null {
  const added = CASE_OUTCOME_FIELDS.filter((f) => !!sent[f] && sent[f] !== kept[f]);
  if (added.length === 0) return null;
  if (!open) return CASE_OUTCOMES_CLOSED;
  return added.includes("asylumOfficeOutcome") && !asylum ? OFFICE_KIND : null;
}

/** What's wrong with them as a save leaves them: the field to say it at, and the sentence. */
export function caseOutcomeProblems(c: CaseOutcomeFacts, today: string): { field: string; message: string }[] {
  const out: { field: string; message: string }[] = [];
  if (c.asylumOfficeOutcome && !officeOutcomeLabel(c.asylumOfficeOutcome)) out.push({ field: "asylum_office_outcome", message: "Pick what the asylum office decided from the list" });
  if (c.judgeOutcome && !judgeOutcomeLabel(c.judgeOutcome)) out.push({ field: "judge_outcome", message: "Pick what the judge decided from the list" });
  if (c.judgeOutcome && !c.asylumJudgeDecisionDate) out.push({ field: "asylum_judge_decision_date", message: "Add the day the judge decided the case too" });
  const nta = c.noticeToAppearDate;
  if (nta) {
    if (!isValidISODate(nta)) out.push({ field: "notice_to_appear_date", message: "This needs a real day (YYYY-MM-DD)" });
    else if (nta > today) out.push({ field: "notice_to_appear_date", message: "This day hasn't come yet" });
    else if (c.asylumJudgeDecisionDate && nta > c.asylumJudgeDecisionDate) out.push({ field: "notice_to_appear_date", message: "The Notice to Appear can't come after the judge's decision" });
  }
  return out;
}

/** The three when a new case holds them, and nothing else. */
export function caseOutcomesOf(c: CaseOutcomeFacts): Partial<Record<CaseOutcomeField, string>> {
  const out: Partial<Record<CaseOutcomeField, string>> = {};
  for (const f of CASE_OUTCOME_FIELDS) if (c[f]) out[f] = c[f];
  return out;
}

/** The judge's order as it stands: none before a decision, or once a higher court sent the case back. */
export function standingJudgeOutcome(c: CaseOutcomeFacts): JudgeOutcome | null {
  const decided = c.asylumJudgeDecisionDate;
  if (!decided || (c.asylumRemandDate && c.asylumRemandDate >= decided)) return null;
  return judgeOutcomeLabel(c.judgeOutcome) ? (c.judgeOutcome as JudgeOutcome) : null;
}

/** What each order means for the asylum claim. Other relief and a termination decide no asylum claim, so neither is here. */
const ASYLUM_BY_JUDGE: Partial<Record<JudgeOutcome, "granted" | "denied">> = {
  asylum: "granted",
  withholding: "denied",
  voluntary: "denied",
  removal: "denied",
  absentia: "denied",
};

/**
 * Where an asylum claim stands: a judge's standing order first, then the asylum office's. "decided" is a decision day
 * with no word of which way it went, as every case kept it before; a referral leaves the claim open, with a judge.
 */
export function asylumStanding(c: CaseOutcomeFacts): "granted" | "denied" | "decided" | "open" {
  const judge = standingJudgeOutcome(c);
  if (judge && ASYLUM_BY_JUDGE[judge]) return ASYLUM_BY_JUDGE[judge];
  if (c.asylumOfficeOutcome === "granted" || c.asylumOfficeOutcome === "denied") return c.asylumOfficeOutcome;
  if (c.asylumOfficeOutcome === "referred") return "open";
  return c.asylumDecisionDate ? "decided" : "open";
}

/**
 * The day the claim was decided, by whoever decided it: the judge once a standing order did, else the asylum office. Null
 * while it's open (the office's day is then its referral's), and where the case doesn't hold the day.
 */
export function claimDecidedOn(c: CaseOutcomeFacts): string | null {
  if (asylumStanding(c) === "open") return null;
  const judge = standingJudgeOutcome(c);
  return (judge && ASYLUM_BY_JUDGE[judge] ? c.asylumJudgeDecisionDate : c.asylumDecisionDate) ?? null;
}

/** The case is in immigration court by what it holds: its court, a hearing, or a judge's decision. */
export function heldInCourt(c: object): boolean {
  const { immigrationCourt, courtHearings, asylumJudgeDecisionDate } = c as { immigrationCourt?: unknown; courtHearings?: unknown; asylumJudgeDecisionDate?: unknown };
  return !!immigrationCourt || !!asylumJudgeDecisionDate || (Array.isArray(courtHearings) && courtHearings.length > 0);
}

/**
 * Who counts the annual asylum fee on a filed, undecided claim: USCIS, or the court once the case is with a judge. Null
 * when there's no such claim, and where a judge's decision stands.
 */
export function annualFeeBy(c: object): "uscis" | "court" | null {
  const f = c as CaseOutcomeFacts & { i589FilingDate?: string | null };
  if (!f.i589FilingDate || asylumStanding(f) !== "open") return null;
  if (f.asylumJudgeDecisionDate && !(f.asylumRemandDate && f.asylumRemandDate >= f.asylumJudgeDecisionDate)) return null;
  return heldInCourt(f) || f.asylumOfficeOutcome === "referred" || f.noticeToAppearDate ? "court" : "uscis";
}

/** Filed, undecided and still with the asylum office: whoever has the claim is who its annual fee is paid to. */
export const atAsylumOffice = (c: object): boolean => annualFeeBy(c) === "uscis";

/**
 * What an undecided asylum claim waits for next: a judge's decision once it's in court, else the interview until its
 * day has passed, then the asylum office's decision. Null once it's decided, and where a judge's order is saved with
 * no word of what it did for the claim.
 */
export function asylumClaimNext(c: CaseOutcomeFacts & { asylumInterviewDate?: string | null }, today: string): string | null {
  if (asylumStanding(c) !== "open") return null;
  if (c.asylumJudgeDecisionDate && !(c.asylumRemandDate && c.asylumRemandDate >= c.asylumJudgeDecisionDate)) return null;
  if (heldInCourt(c) || c.asylumOfficeOutcome === "referred" || c.noticeToAppearDate) return "Immigration judge's decision";
  return c.asylumInterviewDate && c.asylumInterviewDate < today ? "Asylum decision" : "Asylum interview";
}

/** Days after an order entered in absentia that a motion to reopen for exceptional circumstances may be filed. */
export const ABSENTIA_REOPEN_DAYS = 180;

/** The last of those days for a case whose standing order was entered in absentia, or null. */
export function absentiaReopenBy(c: CaseOutcomeFacts): string | null {
  const on = c.asylumJudgeDecisionDate;
  return standingJudgeOutcome(c) === "absentia" && on && isValidISODate(on) ? dayFromNumber(dayNumber(on) + ABSENTIA_REOPEN_DAYS) : null;
}
