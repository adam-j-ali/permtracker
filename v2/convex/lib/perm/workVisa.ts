/**
 * A tracked case's kind and the H-1B and H-2 fields (the case manager's side, Phase 3 of the two sides plan). A case
 * saved before the kinds is a green card case. The fields' dates follow the rules in calculators/h1b.ts and h2.ts.
 *
 * The Privacy Policy's Case Data list names the H-1B and H-2 data (Dec 9 2026). If WORK_VISA_CASES_OPEN is ever off,
 * every save that sends one (or a kind other than the green card) is refused; policy-covers-switches.test.ts holds the
 * switch to the line while it's on.
 */

import { EMPLOYMENT_ONLY_FIELDS, FAMILY_ONLY_FIELDS, GREEN_CARD_TEXT_FIELDS } from "./greenCard";

export const CASE_TYPES = ["green-card", "h1b", "h2a", "h2b", "cw1"] as const;
export type CaseType = (typeof CASE_TYPES)[number];

export const CASE_TYPE_LABELS: Record<CaseType, string> = {
  "green-card": "Green card",
  h1b: "H-1B",
  h2a: "H-2A",
  h2b: "H-2B",
  cw1: "CW-1",
};

/** Whether a value names one of the kinds. */
export function isCaseType(value: unknown): value is CaseType {
  return typeof value === "string" && (CASE_TYPES as readonly string[]).includes(value);
}

/** The kind a stored case is: the green card unless it says otherwise. */
export function caseTypeOf(c: { caseType?: CaseType | null }): CaseType {
  return c.caseType ?? "green-card";
}

/**
 * Whether a case is at a stage: a green card case by its stage; an H-1B or H-2 case only when the stage is "closed",
 * since it has no PERM stage of its own (its row keeps the first one, which would read as waiting on a wage).
 */
export function matchesStage(c: { caseStatus: string; caseType?: CaseType | null }, status: string): boolean {
  return c.caseStatus === status && (status === "closed" || caseTypeOf(c) === "green-card");
}

/** Whether a case may keep the H-1B and H-2 fields and kinds: on since Dec 9 2026, with the Privacy Policy's line. */
export const WORK_VISA_CASES_OPEN = true;

export const WORK_VISA_DATE_FIELDS = [
  "lcaFilingDate",
  "lcaCertificationDate",
  "lcaStartDate",
  "lcaEndDate",
  "h1bFilingDate",
  "h1bApprovalDate",
  "h1bDenialDate",
  "h1bStartDate",
  "h1bEndDate",
  "h1bFirstStatusDate",
  "h1bExtensionFilingDate",
  "h1bJobEndedDate",
  "h2DateOfNeed",
  "h2EndDate",
  "h2JobOrderDate",
  "h2ApplicationDate",
  "h2DeficiencyDate",
  "h2DeficiencyResponseDate",
  "h2DenialDate",
  "h2ReviewRequestDate",
  "h2RecruitmentReportDue",
  "h2CertificationDate",
  "h2PetitionFilingDate",
  "h2PetitionApprovalDate",
  "h2FirstStatusDate",
  "h2JobEndedDate",
] as const;

export type WorkVisaDateField = (typeof WORK_VISA_DATE_FIELDS)[number];

export const WORK_VISA_NUMBER_FIELDS = ["lcaCaseNumber", "h1bReceiptNumber", "h2CaseNumber", "h2ReceiptNumber"] as const;
export type WorkVisaNumberField = (typeof WORK_VISA_NUMBER_FIELDS)[number];

export const WORK_VISA_TEXT_FIELDS = [...WORK_VISA_DATE_FIELDS, ...WORK_VISA_NUMBER_FIELDS] as const;
export type WorkVisaTextField = (typeof WORK_VISA_TEXT_FIELDS)[number];

/** The day USCIS denied the H-1B petition, while that stands: an approval on or after it is the later decision. */
export function h1bDeniedOn(c: { h1bDenialDate?: unknown; h1bApprovalDate?: unknown }): string | null {
  const denied = typeof c.h1bDenialDate === "string" && c.h1bDenialDate ? c.h1bDenialDate : null;
  const approved = typeof c.h1bApprovalDate === "string" && c.h1bApprovalDate ? c.h1bApprovalDate : null;
  return denied && (!approved || denied > approved) ? denied : null;
}

/** An H-1B case's own fields: the LCA's and the petition's, and the six years. */
export const H1B_FIELDS: readonly string[] = [
  ...WORK_VISA_TEXT_FIELDS.filter((f) => f.startsWith("lca") || f.startsWith("h1b")),
  "h1bRecapturedDays",
];
/** An H-2A, H-2B or CW-1 case's own fields (lib/cw1Cases.ts holds the CW-1's switch). */
export const H2_FIELDS: readonly string[] = WORK_VISA_TEXT_FIELDS.filter((f) => f.startsWith("h2"));

/**
 * The fields a case of this kind can't carry, cleared when a new case's kind is picked: a green card case holds none
 * of the H-1B or H-2 fields, and an H-1B or H-2 case holds no green card field and none of the other kind's.
 */
export function fieldsOutsideKind(kind: CaseType): readonly string[] {
  if (kind === "green-card") return [...H1B_FIELDS, ...H2_FIELDS];
  const greenCard = [...EMPLOYMENT_ONLY_FIELDS, ...FAMILY_ONLY_FIELDS, ...GREEN_CARD_TEXT_FIELDS, "greenCardPath"];
  return [...greenCard, ...(kind === "h1b" ? H2_FIELDS : H1B_FIELDS)];
}

/** What each field is called wherever a person reads it. */
export const WORK_VISA_FIELD_LABELS: Record<WorkVisaTextField | "h1bRecapturedDays", string> = {
  lcaFilingDate: "LCA filed",
  lcaCertificationDate: "LCA certified",
  lcaStartDate: "LCA start",
  lcaEndDate: "LCA end",
  h1bFilingDate: "H-1B petition filed",
  h1bApprovalDate: "H-1B petition approved",
  h1bDenialDate: "H-1B petition denied",
  h1bStartDate: "H-1B start",
  h1bEndDate: "H-1B end",
  h1bFirstStatusDate: "First day in H-1B or L status",
  h1bExtensionFilingDate: "H-1B extension filed",
  h1bJobEndedDate: "Last day at the H-1B job",
  h2DateOfNeed: "Date of need",
  h2EndDate: "End of the season",
  h2JobOrderDate: "Job order submitted",
  h2ApplicationDate: "Labor certification filed",
  h2DeficiencyDate: "Notice of deficiency",
  h2DeficiencyResponseDate: "Deficiency answered",
  h2DenialDate: "Labor certification denied or cut",
  h2ReviewRequestDate: "Appeal sent",
  h2RecruitmentReportDue: "Recruitment report due",
  h2CertificationDate: "Labor certification certified",
  h2PetitionFilingDate: "H-2 petition filed",
  h2PetitionApprovalDate: "H-2 petition approved",
  h2FirstStatusDate: "First day in H-2 status",
  h2JobEndedDate: "Last day at the H-2 job",
  lcaCaseNumber: "LCA case number",
  h1bReceiptNumber: "H-1B petition receipt number",
  h2CaseNumber: "Labor certification case number",
  h2ReceiptNumber: "H-2 petition receipt number",
  h1bRecapturedDays: "Days recaptured abroad",
};

/** A field's name on a case of this kind: a CW-1 case keeps its petition and time in the H-2 fields, under its own name. */
export function workVisaFieldLabel(field: keyof typeof WORK_VISA_FIELD_LABELS, kind?: CaseType | null): string {
  const label = WORK_VISA_FIELD_LABELS[field];
  return kind === "cw1" ? label.replace("H-2", CASE_TYPE_LABELS.cw1) : label;
}

/** The words a refusal uses for each field. */
const HELD_WORDS: Record<WorkVisaTextField | "h1bRecapturedDays", string> = {
  lcaFilingDate: "the day the LCA was filed",
  lcaCertificationDate: "the day the LCA was certified",
  lcaStartDate: "the LCA's start date",
  lcaEndDate: "the LCA's end date",
  h1bFilingDate: "the day the H-1B petition was filed",
  h1bApprovalDate: "the day the H-1B petition was approved",
  h1bDenialDate: "the day the H-1B petition was denied",
  h1bStartDate: "the H-1B start date",
  h1bEndDate: "the H-1B end date",
  h1bFirstStatusDate: "the first day in H-1B or L status",
  h1bExtensionFilingDate: "the day the H-1B extension was filed",
  h1bJobEndedDate: "the last day at the H-1B job",
  h2DateOfNeed: "the date of need",
  h2EndDate: "the season's end",
  h2JobOrderDate: "the day the job order went in",
  h2ApplicationDate: "the day the labor certification was filed",
  h2DeficiencyDate: "the day of DOL's notice of deficiency",
  h2DeficiencyResponseDate: "the day you answered DOL's notice of deficiency",
  h2DenialDate: "the day DOL denied the labor certification or granted only part of it",
  h2ReviewRequestDate: "the day the appeal went in",
  h2RecruitmentReportDue: "the recruitment report's due day",
  h2CertificationDate: "the day the labor certification was certified",
  h2PetitionFilingDate: "the day the H-2 petition was filed",
  h2PetitionApprovalDate: "the day the H-2 petition was approved",
  h2FirstStatusDate: "the first day in H-2 status",
  h2JobEndedDate: "the last day at the H-2 job",
  lcaCaseNumber: "the LCA's case number",
  h1bReceiptNumber: "the H-1B petition's receipt number",
  h2CaseNumber: "the labor certification's case number",
  h2ReceiptNumber: "the H-2 petition's receipt number",
  h1bRecapturedDays: "the days recaptured abroad",
};

export type WorkVisaSent = Partial<Record<WorkVisaTextField, string | null | undefined>> & {
  h1bRecapturedDays?: number | null;
  caseType?: CaseType | null;
};

/**
 * Which fields a save sends while the switch is off, in words. A clear (null or empty) or an absent field is always
 * taken, so a save that leaves them alone never fails on them.
 */
export function workVisaHeld(sent: WorkVisaSent, open: boolean = WORK_VISA_CASES_OPEN): string[] {
  if (open) return [];
  const held: string[] = WORK_VISA_TEXT_FIELDS.filter((f) => !!sent[f]).map((f) => HELD_WORDS[f]);
  if (sent.h1bRecapturedDays !== undefined && sent.h1bRecapturedDays !== null) held.push(HELD_WORDS.h1bRecapturedDays);
  return held;
}

/** Why a save can't keep an H-1B or H-2 field or kind yet, or null. */
export function workVisaRefused(sent: WorkVisaSent, open: boolean = WORK_VISA_CASES_OPEN): string | null {
  if (!open && sent.caseType && sent.caseType !== "green-card") return `A case can't be an ${CASE_TYPE_LABELS[sent.caseType]} case yet.`;
  const held = workVisaHeld(sent, open);
  return held.length > 0 ? `A case can't keep ${held.join(", ")} yet.` : null;
}

export type WorkVisaStored = Partial<Record<WorkVisaTextField, string>> & { h1bRecapturedDays?: number; caseType?: CaseType };

/**
 * The H-1B and H-2 fields a case holds, as a new case stores them and the case form starts from them: empty text is no
 * value, and the kind only when one was given.
 */
export function pickWorkVisaFields(args: WorkVisaSent): WorkVisaStored {
  const out: WorkVisaStored = {};
  for (const f of WORK_VISA_TEXT_FIELDS) {
    const value = args[f];
    if (value) out[f] = value;
  }
  if (typeof args.h1bRecapturedDays === "number") out.h1bRecapturedDays = args.h1bRecapturedDays;
  if (args.caseType) out.caseType = args.caseType;
  return out;
}

/**
 * What an H-1B or H-2 case's dates are drawn from, as the deadline rules and the calendars read it: its kind and the
 * fields that hold a value. A green card case gives nothing, so what its own rules read stays as it was.
 */
export function workVisaFieldsOf(c: WorkVisaSent): WorkVisaStored {
  return caseTypeOf({ caseType: c.caseType }) === "green-card" ? {} : pickWorkVisaFields(c);
}
