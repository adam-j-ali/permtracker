/**
 * Two parts of a PERM case the employer goes through with DOL, kept as days: a wage determination it asks DOL to look at
 * again, and supervised recruitment on a filed ETA 9089.
 *
 * Closed until the Privacy Policy names them. The switch is the Convex env var DOL_REVIEW_STEPS_OPEN, set with
 * `npx convex env set DOL_REVIEW_STEPS_OPEN on`; anything but "on" is off. While off, every save refuses a new value
 * (convex/cases.ts), nothing reminds about one or sends it to a calendar (switchedDeadlines.ts), and the pages ask
 * myRoad.dolReviewStepsOpen before offering them.
 *
 * Personal-only (perm/greenCard.ts PERSONAL_ONLY_FIELDS): never read by the assistant, a firm's client view or a public
 * figure. What each day counts toward is perm/deadlines/dolReviewDeadlines.ts.
 *
 * @module
 */
import { isValidISODate } from "./dateValidation";

/**
 * The three looks a wage determination can get, in the order DOL's FLAG takes them (its announcement of November 1 2019):
 * a redetermination, then the Center Director, then the Board of Alien Labor Certification Appeals (BALCA). Each ends in
 * one of the words DOL's own status uses.
 */
export const PWD_REVIEW_STEPS = [
  {
    key: "redetermination",
    name: "Redetermination",
    asked: "pwdRedeterminationAskedDate",
    answered: "pwdRedeterminationAnsweredDate",
    outcome: "pwdRedeterminationOutcome",
    outcomes: ["affirmed", "modified"],
  },
  {
    key: "director",
    name: "Center Director review",
    asked: "pwdDirectorAskedDate",
    answered: "pwdDirectorAnsweredDate",
    outcome: "pwdDirectorOutcome",
    outcomes: ["affirmed", "modified"],
  },
  {
    key: "balca",
    name: "BALCA review",
    asked: "pwdBalcaAskedDate",
    answered: "pwdBalcaAnsweredDate",
    outcome: "pwdBalcaOutcome",
    outcomes: ["affirmed", "overturned", "dismissed"],
  },
] as const;
export type PwdReviewStep = (typeof PWD_REVIEW_STEPS)[number];

export const PWD_REVIEW_OUTCOME_LABELS: Record<PwdReviewStep["outcomes"][number], string> = {
  affirmed: "DOL kept the wage",
  modified: "DOL changed the wage",
  overturned: "BALCA reversed the decision",
  dismissed: "BALCA dismissed the appeal",
};

export const PWD_REVIEW_FIELDS = [
  "pwdRedeterminationAskedDate",
  "pwdRedeterminationAnsweredDate",
  "pwdRedeterminationOutcome",
  "pwdDirectorAskedDate",
  "pwdDirectorAnsweredDate",
  "pwdDirectorOutcome",
  "pwdBalcaAskedDate",
  "pwdBalcaAnsweredDate",
  "pwdBalcaOutcome",
] as const;

/** Supervised recruitment's two requests, each with DOL's day, the day its letter names, and the day it was answered. */
export const SUPERVISED_FIELDS = [
  "supervisedNoticeDate",
  "supervisedAdDueDate",
  "supervisedAdSentDate",
  "supervisedReportAskedDate",
  "supervisedReportDueDate",
  "supervisedReportSentDate",
] as const;
export type SupervisedField = (typeof SUPERVISED_FIELDS)[number];

export const SUPERVISED_LABELS: Record<SupervisedField, string> = {
  supervisedNoticeDate: "Supervised recruitment notice",
  supervisedAdDueDate: "Draft ad due",
  supervisedAdSentDate: "Draft ad sent",
  supervisedReportAskedDate: "Recruitment report asked for",
  supervisedReportDueDate: "Recruitment report due",
  supervisedReportSentDate: "Recruitment report sent",
};

export const DOL_REVIEW_FIELDS = [...PWD_REVIEW_FIELDS, ...SUPERVISED_FIELDS] as const;
export type DolReviewField = (typeof DOL_REVIEW_FIELDS)[number];
/** The days among them, which is all a deadline or a calendar is drawn from. */
export type DolReviewDayField = Exclude<DolReviewField, `${string}Outcome`>;
export const DOL_REVIEW_DAY_FIELDS = DOL_REVIEW_FIELDS.filter((f): f is DolReviewDayField => f.endsWith("Date"));
export type DolReviewFacts = Partial<Record<DolReviewField, string | null | undefined>>;

export const DOL_REVIEW_CLOSED = "A wage review and supervised recruitment can't be kept on a case yet.";
export const DOL_REVIEW_KIND = "Only a case with a PERM holds a wage review or supervised recruitment.";

/** Whether this deployment keeps them: only "on" opens it. Read from its env var, server side. */
export function dolReviewStepsOpen(): boolean {
  return process.env.DOL_REVIEW_STEPS_OPEN === "on";
}

/** Why a save can't keep what it sends, or null. A clear, an absent field and what the case already holds are taken. */
export function dolReviewRefused(sent: DolReviewFacts, open: boolean, hasPerm: boolean, kept: DolReviewFacts = {}): string | null {
  if (!DOL_REVIEW_FIELDS.some((f) => !!sent[f] && sent[f] !== kept[f])) return null;
  return !open ? DOL_REVIEW_CLOSED : hasPerm ? null : DOL_REVIEW_KIND;
}

/** The ones a case holds, and nothing else, so a case without them reads as it did. */
export function dolReviewFieldsOf(c: DolReviewFacts): Partial<Record<DolReviewField, string>> {
  return Object.fromEntries(DOL_REVIEW_FIELDS.flatMap((f) => (c[f] ? [[f, c[f]]] : []))) as Partial<Record<DolReviewField, string>>;
}

/** The days it holds, the same way. */
export function dolReviewDaysOf(c: Partial<Record<DolReviewDayField, string | null>>): Partial<Record<DolReviewDayField, string>> {
  return Object.fromEntries(DOL_REVIEW_DAY_FIELDS.flatMap((f) => (c[f] ? [[f, c[f]]] : []))) as Partial<Record<DolReviewDayField, string>>;
}

export interface DolReviewProblem {
  field: DolReviewField;
  message: string;
}

/**
 * What's wrong with them as a save leaves them: a day that isn't one, a day ahead where the thing already happened, or
 * an order that can't be. The determination's own day is never compared: a firm that types the changed wage's day over
 * the first one has a request older than it.
 */
export function dolReviewProblems(c: DolReviewFacts, today: string): DolReviewProblem[] {
  const out: DolReviewProblem[] = [];
  const bad = (field: DolReviewField, message: string) => out.push({ field, message });
  /** Whether the day can be compared: it's there, it's real, and unless it's a due day it has come. */
  const usable = (field: DolReviewField, dueDay = false): string | null => {
    const day = c[field];
    if (!day) return null;
    if (!isValidISODate(day)) bad(field, "This needs a real day (YYYY-MM-DD)");
    else if (!dueDay && day > today) bad(field, "This day hasn't come yet");
    else return day;
    return null;
  };

  let lastAnswer: string | null = null;
  for (const step of PWD_REVIEW_STEPS) {
    const asked = usable(step.asked);
    const answered = usable(step.answered);
    if (asked && lastAnswer && asked < lastAnswer) bad(step.asked, "It can't be asked for before DOL's last answer");
    if (asked && answered && answered < asked) bad(step.answered, "DOL can't answer before it was asked");
    const outcome = c[step.outcome];
    if (outcome && !(step.outcomes as readonly string[]).includes(outcome)) bad(step.outcome, "Pick the answer from the list");
    else if (outcome && !c[step.answered]) bad(step.answered, "Add the day DOL answered too");
    if (answered) lastAnswer = answered;
  }

  for (const [from, due, sent] of [
    ["supervisedNoticeDate", "supervisedAdDueDate", "supervisedAdSentDate"],
    ["supervisedReportAskedDate", "supervisedReportDueDate", "supervisedReportSentDate"],
  ] as const) {
    const start = usable(from);
    const last = usable(due, true);
    const done = usable(sent);
    if (start && last && last <= start) bad(due, "It's due after the day on DOL's letter");
    if (start && done && done < start) bad(sent, "It can't be sent before the day on DOL's letter");
  }
  return out;
}
