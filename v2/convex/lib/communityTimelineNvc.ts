/**
 * A shared timeline's National Visa Center steps (NVC_DATES), checked in State's order by the case form's own rule
 * (validateGreenCard, V-GC-05 and V-GC-09 to V-GC-14), so a case's dates that the case form keeps are never refused
 * here, nor the other way round. On a timeline, the consulate's interview is `interviewOn`.
 *
 * Its own module because the validator reads the consulate list (./consularReport.ts), which reads a floor from
 * ./communityTimeline.ts: imported there, the three would load in a circle.
 */

import {
  BIOMETRICS_OUTCOME_OPEN,
  CONSULATE_OPEN,
  HELD_STATUS_OPEN,
  PRIORITY_DATE_OPEN,
  PAPERS_OPEN,
  figureDates,
  NOID_OPEN,
  NVC_TIMELINE_OPEN,
  type FigureDate,
  isoToday,
  validateTimeline,
  type NvcDateId,
  type TimelineFields,
  type TimelineInput,
  type ValidationResult,
} from "./communityTimeline";
import { validateGreenCard, type GreenCardValidationInput } from "./perm/validators/greenCard";

/** Each step as the case form's validator names it, and back. */
type OrderedDay = NvcDateId | "interviewOn" | "consularAdminProcessingOn";
const AS_CASE: Record<OrderedDay, keyof GreenCardValidationInput> = {
  nvcReceivedOn: "nvc_received_date",
  nvcWelcomeLetterOn: "nvc_welcome_letter_date",
  nvcFeesPaidOn: "nvc_fees_paid_date",
  ds260SubmittedOn: "ds260_submitted_date",
  nvcDocumentarilyCompleteOn: "nvc_documentarily_complete_date",
  interviewOn: "consular_interview_date",
  consularAdminProcessingOn: "consular_admin_processing_date",
};
const FROM_CASE = new Map(Object.entries(AS_CASE).map(([id, field]) => [field as string, id as OrderedDay]));

/** The refusal in the timeline form's words, by the case form's rule. */
const WORDS: Record<string, string> = {
  "V-GC-05": "The interview is dated before the DS-260 went in.",
  "V-GC-09": "The NVC welcome letter is dated before the National Visa Center case was created.",
  "V-GC-10": "The NVC fees are dated before the welcome letter.",
  "V-GC-11": "The DS-260 is dated before the NVC fees were paid.",
  "V-GC-12": "Documentarily complete is dated before the fees were paid or the DS-260 went in.",
  "V-GC-14": "The interview is dated before the case was documentarily complete.",
  "V-GC-15": "The 221(g) is dated before the interview.",
};

/**
 * The first step a consular timeline dates before the one it follows, or null. Only the National Visa Center's steps,
 * the interview and a 221(g) are handed over, so every rule that can fire names one of the steps: a timeline without them is
 * never refused here.
 */
export function nvcOrderProblem(f: TimelineFields): { field: OrderedDay; message: string } | null {
  if (f.route !== "consular") return null;
  const asCase: GreenCardValidationInput = {};
  for (const [id, field] of Object.entries(AS_CASE) as [OrderedDay, keyof GreenCardValidationInput][]) {
    asCase[field] = f[id];
  }
  const first = validateGreenCard(asCase).errors[0];
  if (!first) return null;
  return { field: FROM_CASE.get(first.field) ?? "interviewOn", message: WORDS[first.ruleId] ?? `${first.message}.` };
}

/**
 * A timeline as a save takes it: validateTimeline, then the National Visa Center's steps in State's order. `nvcOpen`
 * is NVC_TIMELINE_OPEN as the caller imported it; while it's off, this is validateTimeline and nothing more.
 */
export function checkTimeline(input: TimelineInput, today: string = isoToday(), nvcOpen: boolean = NVC_TIMELINE_OPEN, biometricsOpen: boolean = BIOMETRICS_OUTCOME_OPEN, papersOpen: boolean = PAPERS_OPEN, figures: readonly FigureDate[] = figureDates(), noidOpen: boolean = NOID_OPEN, consulateOpen: boolean = CONSULATE_OPEN, heldStatusOpen: boolean = HELD_STATUS_OPEN, priorityOpen: boolean = PRIORITY_DATE_OPEN): ValidationResult {
  const checked = validateTimeline(input, today, nvcOpen, biometricsOpen, papersOpen, undefined, undefined, undefined, figures, undefined, undefined, undefined, noidOpen, consulateOpen, heldStatusOpen, priorityOpen);
  if (!checked.ok || !nvcOpen) return checked;
  const order = nvcOrderProblem(checked.value);
  return order ? { ok: false, code: "nvc-order", field: order.field, message: order.message } : checked;
}
