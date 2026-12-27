/**
 * Which DOL filing comes after which, for the alert that says a person's next step may have been filed: a PERM job's
 * wage request to its PERM, an H-2B or CW-1 wage request to its application, and an H-2A job order to its application.
 * One table, read by every channel (convex/lib/pipelineMatch.ts picks, convex/lib/pipelineMatchReads.ts reads,
 * convex/lib/matchWords.ts words it) and by the forms that offer the alert.
 *
 * Two ways a next filing is found:
 * - `named`: DOL's SeasonalJobs feed (`seasonal_postings`) prints the earlier number on the application it accepted.
 *   That settles it, and beats any title.
 * - `byTitle`: the same employer and job title, filed since. A possibility, worded as one.
 *
 * Measured Dec 24 2026, each on a random sample of the live record:
 * - H-2B: of 242 issued requests from Aug and Sep 2025, 174 had one to three title matches, and the feed named the
 *   request for 181. Against those, the title rule held the right application 142 times and only wrong ones once.
 * - H-2A: the feed names the job order on every application, and 88% of the job orders submitted June to November 2026
 *   had one, half within a week. One employer files one title many times, so a title says nothing here. An application
 *   can go in before DOL approves the order, so the look starts at the order's filing: of 6,750 orders seen Oct 6 to
 *   Dec 27 2026, 153 were approved a middle 4 days after their application showed in the feed, and 126 hadn't been.
 * - CW-1: of 191 issued requests, 57 had exactly one match and 16 more than three. No record names the request.
 * - An H-1B wage request (P-200 to P-203) is left out on purpose: of the 59 labor condition applications the title rule
 *   picked that DOL's file holds, none used the request it was matched to.
 *
 * @module
 */
import { SEASONAL_MATCHES_OPEN } from "./alertChannels";
import { isProgramApproval, programOf } from "./flagCaseNumber";
import { longDate } from "../../convex/lib/months";

export type StepId = "perm" | "h2b" | "cw1" | "h2a";

export interface StepAfter {
  id: StepId;
  /** The earlier filing, as a sentence names it: "wage request". */
  first: string;
  /** What DOL does to it that starts the look: "DOL issues the wage". Null when the look starts at its filing. */
  done: string | null;
  /** How the next filing is tied to it, ending a sentence: "after your wage was issued". */
  tie: string;
  /** The next filing, with its article and without: "a PERM case", "PERM case". */
  next: string;
  nextNoun: string;
  /** The same, as a document: "a PERM application", "PERM application". */
  application: string;
  applicationNoun: string;
  /** The form's button: "Watch for the PERM". */
  watchLabel: string;
  /** The next filing's number prefix on `seasonal_case_status`; null for a PERM, which has a table of its own. */
  prefix: "H-400" | "C-500" | "H-300" | null;
  /** The feed's column that prints the earlier number, or null when none does. */
  named: "pwd_number" | "job_order_number" | null;
  byTitle: boolean;
  /** How long a follow looks, in days from DOL's act (or the filing, before one); null for a PERM's wage, which has its own rule (calculatePWDExpiration). */
  windowDays: number | null;
}

/** 20 CFR 655.10(h) and 655.410(g): a wage determination is good for no more than 365 days from the day it's issued. */
const LONGEST_WAGE_DAYS = 365;
/** Nine in ten job orders had their application accepted within 15 days of being submitted; this leaves room to spare. */
const JOB_ORDER_DAYS = 90;

const STEPS: readonly { from: RegExp; step: StepAfter }[] = [
  {
    from: /^P-100-/,
    step: {
      id: "perm",
      first: "wage request",
      done: "DOL issues the wage",
      tie: "after your wage was issued",
      next: "a PERM case",
      nextNoun: "PERM case",
      application: "a PERM application",
      applicationNoun: "PERM application",
      watchLabel: "Watch for the PERM",
      prefix: null,
      named: null,
      byTitle: true,
      windowDays: null,
    },
  },
  {
    from: /^P-400-/,
    step: {
      id: "h2b",
      first: "wage request",
      done: "DOL issues the wage",
      tie: "after your wage was issued",
      next: "an H-2B application",
      nextNoun: "H-2B application",
      application: "an H-2B application",
      applicationNoun: "H-2B application",
      watchLabel: "Watch for the application",
      prefix: "H-400",
      named: "pwd_number",
      byTitle: true,
      windowDays: LONGEST_WAGE_DAYS,
    },
  },
  {
    from: /^P-500-/,
    step: {
      id: "cw1",
      first: "wage request",
      done: "DOL issues the wage",
      tie: "after your wage was issued",
      next: "a CW-1 application",
      nextNoun: "CW-1 application",
      application: "a CW-1 application",
      applicationNoun: "CW-1 application",
      watchLabel: "Watch for the application",
      prefix: "C-500",
      named: null,
      byTitle: true,
      windowDays: LONGEST_WAGE_DAYS,
    },
  },
  {
    from: /^JO-A-300-/,
    step: {
      id: "h2a",
      first: "job order",
      done: null,
      tie: "on your job order",
      next: "an H-2A application",
      nextNoun: "H-2A application",
      application: "an H-2A application",
      applicationNoun: "H-2A application",
      watchLabel: "Watch for the application",
      prefix: "H-300",
      named: "job_order_number",
      byTitle: false,
      windowDays: JOB_ORDER_DAYS,
    },
  },
];

/** What follows this filing, whether or not its alert is switched on: for wording a match already found. */
export function stepOf(caseNumber: string): StepAfter | null {
  const n = caseNumber.trim().toUpperCase();
  return STEPS.find((s) => s.from.test(n))?.step ?? null;
}

/** What follows this filing that we tell people about, or null. Only the PERM until SEASONAL_MATCHES_OPEN. */
export function stepAfter(caseNumber: string): StepAfter | null {
  const step = stepOf(caseNumber);
  return step && (step.id === "perm" || SEASONAL_MATCHES_OPEN) ? step : null;
}

/** How long a follow looks, as a form says it: until a PERM's wage expires, or for the step's own days. */
export function lookFor(step: StepAfter, expires: string | null): string {
  if (step.windowDays === LONGEST_WAGE_DAYS) return "for up to a year";
  if (step.windowDays !== null) return `for ${step.windowDays} days`;
  return expires ? `until the wage expires on ${longDate(expires) ?? expires}` : "until the wage expires";
}

/** "once DOL issues the wage, ": when the look starts, inside a sentence; "" when it starts at the filing. */
export const onceActed = (step: StepAfter): string => (step.done ? `once ${step.done}, ` : "");

/** DOL has finished with the earlier filing and the next one may follow: a wage issued, or a job order approved. */
export function awaitsNextStep(caseNumber: string, status: string): boolean {
  const step = stepAfter(caseNumber);
  if (!step) return false;
  if (step.id === "h2a") return status.trim().toUpperCase() === "APPROVED";
  return isProgramApproval(programOf(caseNumber), status);
}

/** Whether the next filing is looked for now: once DOL has finished with this one, or from its filing (`done` null). */
export const looksForNext = (caseNumber: string, status: string): boolean =>
  stepAfter(caseNumber)?.done === null || awaitsNextStep(caseNumber, status);
