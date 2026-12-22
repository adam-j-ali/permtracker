/**
 * What a STEM OPT student hands their school, as days on their own case: the training plan (Form I-983), the four
 * validation reports (6, 12, 18 and 24 months after the extension starts) and the two self-evaluations (at 12 months and
 * at the end). Each day says it's done; when each is due is worked out from the extension's own days
 * (perm/deadlines/optDeadlines.ts stemReportsOf).
 *
 * Closed until the Privacy Policy names them: its OPT line names the I-765's receipt and days, the card's, the job's and
 * the unemployment days, and none of these. The switch is the Convex env var STEM_REPORTS_OPEN, set with
 * `npx convex env set STEM_REPORTS_OPEN on`; anything but "on" is off. While off, every save refuses a new one
 * (convex/cases.ts) and the pages ask myRoad.stemReportsOpen before offering them. The due days, worked out from days
 * the policy already names, show either way.
 *
 * They're personal-only (perm/greenCard.ts PERSONAL_ONLY_FIELDS): never read by the assistant, a firm's client view or a
 * public figure.
 *
 * @module
 */

/** The days, as the case keeps them, in the order they come. */
export const STEM_REPORT_FIELDS = [
  "optTrainingPlanDate",
  "optValidation6Date",
  "optValidation12Date",
  "optEvaluation12Date",
  "optValidation18Date",
  "optValidation24Date",
  "optEvaluationFinalDate",
] as const;
export type StemReportField = (typeof STEM_REPORT_FIELDS)[number];

/** What each is called wherever the person reads it. */
export const STEM_REPORT_LABELS: Record<StemReportField, string> = {
  optTrainingPlanDate: "I-983 given to your school",
  optValidation6Date: "6-month validation report",
  optValidation12Date: "12-month validation report",
  optEvaluation12Date: "12-month self-evaluation",
  optValidation18Date: "18-month validation report",
  optValidation24Date: "24-month validation report",
  optEvaluationFinalDate: "Final self-evaluation",
};

/** What a save that sends one is told while the switch is off. */
export const STEM_REPORTS_CLOSED = "The days of your STEM OPT reports can't be kept yet.";
/** What a save that sends one on another kind of case is told. */
export const STEM_REPORTS_KIND = "Only a STEM OPT case keeps the days of its reports.";

/** Whether this deployment keeps them: only "on" opens it. Read from its env var, server side. */
export function stemReportsOpen(): boolean {
  return process.env.STEM_REPORTS_OPEN === "on";
}

type Sent = Partial<Record<StemReportField, unknown>>;

/**
 * Why a save can't keep what it sends, or null: a new day while the switch is off, or on a case that isn't a STEM
 * extension (`stem` false). A clear, an absent field, or the day the case already holds (`kept`) is always taken.
 */
export function stemReportsRefused(sent: Sent, open: boolean, stem: boolean, kept: Partial<Record<StemReportField, string | undefined>> = {}): string | null {
  const fresh = STEM_REPORT_FIELDS.some((f) => typeof sent[f] === "string" && sent[f] !== "" && sent[f] !== kept[f]);
  if (!fresh) return null;
  if (!open) return STEM_REPORTS_CLOSED;
  return stem ? null : STEM_REPORTS_KIND;
}

/** The days a save holds, and nothing else. */
export function stemReportsKept(c: Partial<Record<StemReportField, string | null | undefined>>): Partial<Record<StemReportField, string>> {
  return Object.fromEntries(STEM_REPORT_FIELDS.flatMap((f) => (c[f] ? [[f, c[f]]] : []))) as Partial<Record<StemReportField, string>>;
}
