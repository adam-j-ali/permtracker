/**
 * The employer's answer to DOL's audit letter on a filed ETA 9089.
 *
 * 20 CFR 656.20(a)(2) has the letter name the day, 30 days from its own date, and 656.20(c) lets the Certifying Officer
 * give one extension of up to 30 days more. So the day a person types from the letter or an extension is the one that
 * counts, and without one it's the letter's date + 30 calendar days. Nothing in the rule moves a day that falls on a
 * weekend or a holiday. A case with no answer in time is denied, with no BALCA review (656.20(a)(3)).
 *
 * @module
 */

import { addDays, differenceInCalendarDays, format, parseISO } from "date-fns";
import { AUDIT_ANSWER_DAYS, AUDIT_EXTENSION_MAX_DAYS } from "../constants";

/** The two days kept beside the letter's own (eta9089AuditDate). */
export const AUDIT_ANSWER_FIELDS = ["eta9089AuditDueDate", "eta9089AuditResponseDate"] as const;
export type AuditAnswerField = (typeof AUDIT_ANSWER_FIELDS)[number];
export type AuditFacts = Partial<Record<"eta9089AuditDate" | AuditAnswerField, string | null | undefined>>;

export const AUDIT_ANSWER_LABELS: Record<AuditAnswerField, string> = {
  eta9089AuditDueDate: "Audit answer due",
  eta9089AuditResponseDate: "Audit answered",
};

/** Each of the case's audit days it holds, and nothing else, so a case without them reads as it did. */
export function auditFieldsOf(c: AuditFacts): Partial<Record<keyof AuditFacts, string>> {
  return Object.fromEntries((["eta9089AuditDate", ...AUDIT_ANSWER_FIELDS] as const).flatMap((f) => (c[f] ? [[f, c[f]]] : [])));
}

/** The letter's date + 30 calendar days. */
export function auditLetterDue(letter: string): string {
  return format(addDays(parseISO(letter), AUDIT_ANSWER_DAYS), "yyyy-MM-dd");
}

/** The last day to answer: the one typed, else counted from the letter. Undefined with neither. */
export function auditAnswerDue(c: AuditFacts): string | undefined {
  return c.eta9089AuditDueDate || (c.eta9089AuditDate ? auditLetterDue(c.eta9089AuditDate) : undefined);
}

/**
 * Whether a missed day has stopped being worth listing. A day only counted here may belong to a case answered long ago
 * whose answer was never recorded, so it goes once no extension could still be running. A day someone typed stays.
 */
export function auditAnswerLapsed(c: AuditFacts, daysUntil: number): boolean {
  return !c.eta9089AuditDueDate && daysUntil < -AUDIT_EXTENSION_MAX_DAYS;
}

/** What a case under an audit reads, on its progress chip and wherever its progress is written. */
export const UNDER_AUDIT = "Under audit";

interface RequestDays {
  receivedDate?: string;
  responseDueDate?: string;
  responseSubmittedDate?: string;
}
type AuditCase = AuditFacts & { rfiEntries?: readonly RequestDays[] | null };

/** How long after its own date the letter may be entered as received and still be that letter. */
const LETTER_ARRIVES_WITHIN_DAYS = 7;

/** Whether a request logged on the ETA 9089 is the audit letter itself: due the same day, or received as it arrived. */
function isAuditLetter(c: AuditFacts, e: RequestDays): boolean {
  const due = auditAnswerDue(c);
  if (!due) return false;
  if (e.responseDueDate === due) return true;
  const letter = c.eta9089AuditDate;
  if (!letter || !e.receivedDate) return false;
  return e.receivedDate >= letter && e.receivedDate <= format(addDays(parseISO(letter), LETTER_ARRIVES_WITHIN_DAYS), "yyyy-MM-dd");
}

/**
 * The case with its audit said once. A letter entered as the audit's and logged again as a request for information is
 * one letter with one answer: the request leaves the list, and an answer on either answers both. The day typed for the
 * audit counts; without one, the earlier of the two, so nobody is told the later. Other requests are untouched.
 */
export function auditAsOne<T extends AuditCase>(c: T): T {
  const due = auditAnswerDue(c);
  const same = due ? (c.rfiEntries ?? []).filter((e) => isAuditLetter(c, e)) : [];
  if (!due || same.length === 0) return c;
  const answered = c.eta9089AuditResponseDate || same.map((e) => e.responseSubmittedDate).find(Boolean);
  const earliest = same.map((e) => e.responseDueDate).filter((d): d is string => !!d).sort()[0];
  return {
    ...c,
    ...(answered ? { eta9089AuditResponseDate: answered } : {}),
    ...(!c.eta9089AuditDueDate && earliest && earliest < due ? { eta9089AuditDueDate: earliest } : {}),
    rfiEntries: (c.rfiEntries ?? []).filter((e) => !same.includes(e)),
  };
}

/** The logged requests as a list shows them: the one that is the audit letter carries the audit's day and its answer. */
export function requestsWithAuditDay<E extends RequestDays>(c: AuditFacts & { rfiEntries?: readonly E[] | null }): E[] {
  const one = auditAsOne(c);
  return (c.rfiEntries ?? []).map((e) =>
    isAuditLetter(c, e)
      ? { ...e, responseDueDate: auditAnswerDue(one), ...(one.eta9089AuditResponseDate ? { responseSubmittedDate: one.eta9089AuditResponseDate } : {}) }
      : e,
  );
}

/** The audit still waiting for its answer, with its last day: null once it's answered, DOL decided, or the day lapsed. */
export function openAudit(c: AuditCase & { eta9089CertificationDate?: string | null; eta9089DenialDate?: string | null }, today: string): { due: string } | null {
  const one = auditAsOne(c);
  const due = auditAnswerDue(one);
  if (!due || one.eta9089AuditResponseDate || c.eta9089CertificationDate || c.eta9089DenialDate) return null;
  return auditAnswerLapsed(one, differenceInCalendarDays(parseISO(due), parseISO(today))) ? null : { due };
}

export interface AuditAnswerProblem {
  ruleId: string;
  field: AuditAnswerField;
  message: string;
}

/** What's wrong with the days as a save leaves them: an order that can't be, or an answer dated ahead. */
export function auditAnswerProblems(c: AuditFacts, today: string): AuditAnswerProblem[] {
  const out: AuditAnswerProblem[] = [];
  const { eta9089AuditDate: letter, eta9089AuditDueDate: due, eta9089AuditResponseDate: answered } = c;
  if (letter && due && due <= letter) out.push({ ruleId: "V-AUD-01", field: "eta9089AuditDueDate", message: "The answer is due after the audit letter's date." });
  if (answered && answered > today) out.push({ ruleId: "V-AUD-02", field: "eta9089AuditResponseDate", message: "The day it was answered can't be ahead of today." });
  else if (letter && answered && answered < letter) out.push({ ruleId: "V-AUD-02", field: "eta9089AuditResponseDate", message: "It can't be answered before the audit letter's date." });
  return out;
}
