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

import { addDays, format, parseISO } from "date-fns";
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
