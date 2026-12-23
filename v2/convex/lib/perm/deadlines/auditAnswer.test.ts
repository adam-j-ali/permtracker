import { describe, expect, it } from "vitest";
import type { Doc } from "../../../_generated/dataModel";
import { calendarCaseRow, calendarSyncCase } from "../../caseDates";
import { extractCalendarEvents, getDefaultCalendarPreferences } from "../../calendarEventExtractor";
import { emailsDeadlineReminder, type UserNotificationPrefs } from "../../notificationHelpers";
import { projectCaseForCard } from "../../caseListHelpers";
import { calculateAutoStatus, shownProgress } from "../statusCalculation";
import { auditAnswerDue, auditAnswerProblems, auditAsOne, openAudit, requestsWithAuditAnswer } from "./auditAnswer";
import { buildDeadlineInput } from "./buildDeadlineInput";
import { extractActiveDeadlines, extractReminderDeadlines } from "./extractActiveDeadlines";

const audited = { caseStatus: "eta9089" as const, eta9089FilingDate: "2026-06-01", eta9089AuditDate: "2026-12-10" };
const due = (over: Record<string, unknown> = {}, today = "2026-12-22") =>
  extractActiveDeadlines(buildDeadlineInput({ ...audited, ...over }), today).filter((d) => d.type === "audit_answer_due");

/** What a case with calendar sync on puts on the calendar, "type day" each. */
const onCalendar = (doc: Doc<"cases">) =>
  extractCalendarEvents(calendarSyncCase({ ...doc, calendarSyncEnabled: true }), getDefaultCalendarPreferences(), "2026-12-22").events.map((e) => `${e.eventType} ${e.date}`);

describe("the answer to DOL's audit letter", () => {
  it("is due 30 calendar days from the letter's date, a weekend or holiday included", () => {
    expect(due()).toMatchObject([{ date: "2027-01-09", daysUntil: 18, timezoneRule: "dol", label: "Audit answer due" }]);
    expect(auditAnswerDue({ eta9089AuditDate: "2027-02-01" })).toBe("2027-03-03");
    expect(auditAnswerDue({ eta9089AuditDate: "2028-01-31" })).toBe("2028-03-01");
  });

  it("follows the day the letter or an extension names over its own count", () => {
    expect(due({ eta9089AuditDueDate: "2027-02-08" })).toMatchObject([{ date: "2027-02-08" }]);
    expect(due({ eta9089AuditDate: undefined, eta9089AuditDueDate: "2027-01-11" })).toMatchObject([{ date: "2027-01-11" }]);
  });

  it("ends once answered, decided or closed, and never shows on a case with no labor certification", () => {
    expect(due({ eta9089AuditResponseDate: "2026-12-20" })).toEqual([]);
    expect(due({ eta9089CertificationDate: "2026-12-21" })).toEqual([]);
    expect(due({ eta9089DenialDate: "2026-12-21" })).toEqual([]);
    expect(due({ caseStatus: "closed" })).toEqual([]);
    expect(due({ caseBasis: "family" })).toEqual([]);
    expect(due({ ebCategory: "EB-1A" })).toEqual([]);
    expect(due({ eta9089AuditDate: undefined })).toEqual([]);
  });

  it("stays listed once missed, but a day only counted here goes 30 days on, when no extension could still run", () => {
    expect(due({}, "2027-01-10")).toMatchObject([{ daysUntil: -1 }]);
    expect(due({}, "2027-02-08")).toMatchObject([{ daysUntil: -30 }]);
    expect(due({}, "2027-02-09")).toEqual([]);
    expect(due({ eta9089AuditDueDate: "2027-01-09" }, "2027-02-09")).toMatchObject([{ daysUntil: -31 }]);
  });

  it("reaches the reminders and both calendars, by the ETA 9089 switches", () => {
    const doc = { _id: "c1", employerName: "Example", ...audited } as unknown as Doc<"cases">;
    expect(extractReminderDeadlines(doc, "2026-12-22").map((d) => d.type)).toContain("audit_answer_due");
    expect(calendarCaseRow(doc)).toMatchObject({ eta9089AuditDate: "2026-12-10" });
    expect(calendarSyncCase(doc)).toMatchObject({ eta9089AuditDate: "2026-12-10" });
    expect(onCalendar(doc)).toContain("audit_answer_due 2027-01-09");
    const prefs = { emailNotificationsEnabled: true, emailDeadlineReminders: true, emailDeadlineReminderEta9089: false } as unknown as UserNotificationPrefs;
    expect(emailsDeadlineReminder("audit_answer_due", prefs)).toBe(false);
    expect(emailsDeadlineReminder("audit_answer_due", { ...prefs, emailDeadlineReminderEta9089: true } as UserNotificationPrefs)).toBe(true);
  });

  it("refuses days in an order that can't be", () => {
    const bad = (over: Record<string, string>) => auditAnswerProblems({ ...audited, ...over }, "2026-12-22").map((p) => p.field);
    expect(bad({})).toEqual([]);
    expect(bad({ eta9089AuditDueDate: "2026-12-10" })).toEqual(["eta9089AuditDueDate"]);
    expect(bad({ eta9089AuditResponseDate: "2026-12-09" })).toEqual(["eta9089AuditResponseDate"]);
    expect(bad({ eta9089AuditResponseDate: "2026-12-23" })).toEqual(["eta9089AuditResponseDate"]);
    expect(bad({ eta9089AuditDueDate: "2027-01-11", eta9089AuditResponseDate: "2026-12-10" })).toEqual([]);
  });
});

describe("an audit logged again as a request for information", () => {
  const rfi = (over: Record<string, unknown> = {}) => ({ id: "r1", receivedDate: "2026-12-10", responseDueDate: "2027-01-09", createdAt: 0, ...over });
  const both = (over: Record<string, unknown> = {}, entry: Record<string, unknown> = {}) => ({ ...audited, rfiEntries: [rfi(entry)], ...over });
  const all = (c: Record<string, unknown>, today = "2026-12-22") =>
    extractActiveDeadlines(buildDeadlineInput(c as never), today).map((d) => `${d.type} ${d.date}`);

  it("is one deadline, the audit's", () => {
    expect(all(both())).toEqual([`audit_answer_due ${auditAnswerDue(audited)}`]);
    expect(all(both({ eta9089AuditDueDate: "2027-02-08" }, { responseDueDate: "2027-02-08" }))).toEqual(["audit_answer_due 2027-02-08"]);
  });

  it("leaves a request due another day its own deadline, however soon after the letter it came", () => {
    // Received 3 days after the letter, due before the audit's answer.
    const second = both({}, { receivedDate: "2026-12-13", responseDueDate: "2027-01-04" });
    const two = ["audit_answer_due 2027-01-09", "rfi_due 2027-01-04"];
    expect(all(second).sort()).toEqual(two);
    // The case list and the calendar say both too.
    const doc = { _id: "c1", employerName: "Example", progressStatus: "filed", rfeEntries: [], ...second } as unknown as Doc<"cases">;
    const card = projectCaseForCard(doc as never, "2026-12-22");
    expect(card).toMatchObject({ hasActiveRfi: true, underAudit: true, nextDeadline: "2027-01-04" });
    expect(onCalendar(doc).sort()).toEqual(two);
    // Its own row keeps its own day.
    expect(requestsWithAuditAnswer(second)).toEqual(second.rfiEntries);
    // Answering it answers nothing of the audit, and the other way round.
    const answered = both({}, { receivedDate: "2026-12-13", responseDueDate: "2027-01-04", responseSubmittedDate: "2026-12-20" });
    expect(all(answered)).toEqual(["audit_answer_due 2027-01-09"]);
    expect(openAudit(answered, "2026-12-22")).toEqual({ due: "2027-01-09" });
    expect(all({ ...second, eta9089AuditResponseDate: "2026-12-20" })).toEqual(["rfi_due 2027-01-04"]);
  });

  it("is answered by an answer on either", () => {
    expect(all(both({ eta9089AuditResponseDate: "2026-12-20" }))).toEqual([]);
    expect(all(both({}, { responseSubmittedDate: "2026-12-20" }))).toEqual([]);
    const c = both({ eta9089AuditResponseDate: "2026-12-20" });
    expect(calculateAutoStatus(c as never)).toEqual({ caseStatus: "eta9089", progressStatus: "filed" });
    expect(requestsWithAuditAnswer(c)).toMatchObject([{ responseSubmittedDate: "2026-12-20" }]);
  });

  it("leaves another request its own deadline", () => {
    expect(all(both({}, { receivedDate: "2026-12-18", responseDueDate: "2027-01-17" }))).toEqual(["audit_answer_due 2027-01-09", "rfi_due 2027-01-17"]);
    expect(all({ ...audited, eta9089AuditDate: undefined, rfiEntries: [rfi()] })).toEqual(["rfi_due 2027-01-09"]);
    const plain = { ...audited, rfiEntries: [rfi({ receivedDate: "2026-12-01", responseDueDate: "2026-12-31" })] };
    expect(auditAsOne(plain)).toBe(plain);
  });

  it("reads under audit while the answer is owed, whatever progress was set, and its own progress after", () => {
    const shown = (over: Record<string, unknown> = {}, today = "2026-12-22") => shownProgress({ ...audited, progressStatus: "under_review", ...over } as never, today);
    expect(shown()).toEqual({ progressStatus: "rfi_rfe", underAudit: true });
    expect(shown({ eta9089AuditResponseDate: "2026-12-20" })).toEqual({ progressStatus: "under_review" });
    expect(shown({ eta9089CertificationDate: "2026-12-21" })).toEqual({ progressStatus: "under_review" });
    expect(shown({ eta9089DenialDate: "2026-12-21" })).toEqual({ progressStatus: "under_review" });
    expect(shown({ caseStatus: "closed" })).toEqual({ progressStatus: "under_review" });
    expect(openAudit(audited, "2027-02-08")).toEqual({ due: "2027-01-09" });
    expect(openAudit(audited, "2027-02-09")).toBeNull();
  });
});
