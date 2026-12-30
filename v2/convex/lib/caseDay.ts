/**
 * The day's email of case changes (convex/caseDayEmail.ts): what each waiting change says, and the order they're told
 * in. Pure.
 */
import { progressTint, shownStatus } from "../../src/lib/emailHeadlines";
import { programOf } from "../../src/lib/flagCaseNumber";
import { caseStatusTint, type CaseStatusTint } from "../../src/lib/statusTone";
import { denialReviewDueBy } from "./alertNextSteps";
import { isPrivateCase } from "./calendarNames";
import { caseInSentence } from "./caseLabel";
import { FIRM_DAY_EMAIL_ON } from "./firmDayEmailSwitch";
import { longDate } from "./months";
import { openAudit } from "./perm/deadlines/auditAnswer";
import { dolRequestsLeft, requestsLeft } from "./perm/openRequests";
import { requestDueLabel } from "./perm/rfeForms";
import { isIntentNotice, isMissedAppointment } from "./uscisWatch";

/** The changes one email lists; the rest are counted. */
export const CASE_DAY_ROWS_SHOWN = 25;

/** Whether this account's case updates wait for the day's email. */
export const onceADay = (profile: { emailStatusUpdatesDaily?: boolean } | null | undefined): boolean =>
  FIRM_DAY_EMAIL_ON && profile?.emailStatusUpdatesDaily === true;

/** A change as it waits for the email. */
export interface DayChange {
  previousStatus: string;
  newStatus: string;
  changeType: "stage" | "progress";
  final: boolean;
  /** The day USCIS's notice gives for the answer, when the account reading held one. */
  answerBy?: string;
  /** The number the change is on (DOL's), which says the program. */
  caseNumber?: string;
}

export interface CaseDayRow {
  name: string;
  status: string;
  /** What it was, or null when nothing moved (a silent update). */
  from: string | null;
  tint: CaseStatusTint;
  /** What has to be answered and by when, for a change that asks for an answer. */
  answer: string | null;
}

interface CaseForDay {
  [key: string]: unknown;
  employerName?: string;
  beneficiaryIdentifier?: string;
  positionTitle?: string;
  eta9089DenialDate?: string;
  caseBasis?: string;
  otherForm?: string;
  courtHearings?: readonly unknown[];
  pwdRfiDueDate?: string;
  pwdRfiSubmittedDate?: string;
  rfiEntries?: Entry[];
  rfeEntries?: (Entry & { form?: string; notice?: string })[];
}

interface Entry {
  receivedDate?: string;
  responseDueDate?: string;
  responseSubmittedDate?: string;
}

/** The open request whose answer is due first. One whose day has passed is an older request, never the new one. */
const waiting = <T extends Entry>(entries: T[], today: string): T | undefined =>
  entries
    .filter((e) => !e.responseSubmittedDate && e.responseDueDate && e.responseDueDate >= today)
    .sort((a, b) => a.responseDueDate!.localeCompare(b.responseDueDate!))[0];

/**
 * What the reader has to do by a day, for a change that asks for it. A day the case holds is named; otherwise the line
 * says where the day is, never one counted from the day we saw the change, which can follow the letter's.
 */
export function answerLine(c: CaseForDay, change: DayChange, today: string): string | null {
  const status = change.newStatus.trim().toUpperCase();
  const perm = change.caseNumber ? programOf(change.caseNumber) === "perm" : false;

  if (status === "RFI ISSUED") {
    const due = perm
      ? waiting(dolRequestsLeft(c, c.rfiEntries ?? []), today)?.responseDueDate
      : waiting([{ responseDueDate: c.pwdRfiDueDate, responseSubmittedDate: c.pwdRfiSubmittedDate }], today)?.responseDueDate;
    if (due) return `Answer DOL’s request by ${longDate(due)}.`;
    return perm ? "DOL’s letter gives the day to answer by, usually 30 days out." : "DOL’s notice gives the day to answer by.";
  }
  if (change.changeType === "stage" && status.includes("AUDIT")) {
    const audit = openAudit(c, today);
    return audit ? `The audit answer is due ${longDate(audit.due)}.` : "Answer by the day on DOL’s audit letter.";
  }
  if (/\bDENIED\b/.test(status) && change.changeType === "stage") {
    if (status !== "DENIED" || !perm) return "The denial letter gives the last day to ask for a review.";
    const due = denialReviewDueBy(c.eta9089DenialDate);
    return due
      ? `The last day to ask DOL to reconsider or appeal is ${longDate(due)}.`
      : "Ask DOL to reconsider or appeal within 30 days of the date on the denial letter.";
  }
  if (isMissedAppointment(change.newStatus)) return "USCIS counts 10 calendar days from the missed date to ask for a new one.";
  if (isIntentNotice(change.newStatus) || /REQUEST FOR (ADDITIONAL |INITIAL )?EVIDENCE|\bRFE\b/.test(status)) {
    if (change.answerBy) return `USCIS must receive your answer by ${longDate(change.answerBy)}.`;
    const rfe = waiting(requestsLeft(c, c.rfeEntries ?? []), today);
    return rfe
      ? `${requestDueLabel(rfe.notice, rfe.form)} ${longDate(rfe.responseDueDate!)}.`
      : "USCIS’s notice gives the day it must receive your answer.";
  }
  if (/\bDENIED\b/.test(status)) return "USCIS’s decision notice gives the deadline to appeal or reopen.";
  return null;
}

/** One change as the email lists it. An asylum, TPS or DACA case, or one with a court date, is never named. */
export function caseDayRow(c: CaseForDay, change: DayChange, today: string): CaseDayRow {
  const moved = change.previousStatus !== change.newStatus && change.previousStatus !== "" && change.previousStatus !== "N/A";
  return {
    name: isPrivateCase(c) ? "A private case" : caseInSentence(c, "A case"),
    status: shownStatus(change.newStatus),
    from: moved ? shownStatus(change.previousStatus) : null,
    tint: change.changeType === "stage" ? caseStatusTint(change.newStatus) : progressTint(change.newStatus),
    answer: answerLine(c, change, today),
  };
}

/**
 * One change for each thing that moved: a case that moved twice since the last email is told once, by where it is now
 * and where it was before the first move. An answer the first move asked for may no longer be wanted after the second.
 */
export function lastMoves<T extends { moved: string; at: number; change: DayChange }>(changes: readonly T[]): T[] {
  const byThing = new Map<string, T>();
  for (const c of [...changes].sort((a, b) => a.at - b.at)) {
    const first = byThing.get(c.moved);
    const from = first?.change.previousStatus;
    // Moved and moved back: the newest move is what's left to tell.
    const kept = from !== undefined && from !== c.change.newStatus;
    byThing.set(c.moved, kept ? { ...c, change: { ...c.change, previousStatus: from } } : c);
  }
  return [...byThing.values()];
}

/** Decisions first, then the newest. */
export function byDecisionThenNewest<T extends { final: boolean; at: number }>(changes: readonly T[]): T[] {
  return [...changes].sort((a, b) => Number(b.final) - Number(a.final) || b.at - a.at);
}

export function caseDaySubject(total: number): string {
  return total === 1 ? "1 change on your cases" : `${total} changes on your cases`;
}
