import { describe, expect, it } from "vitest";
import type { Doc } from "../../../_generated/dataModel";
import { calendarCaseRow, calendarSyncCase } from "../../caseDates";
import { extractCalendarEvents, getDefaultCalendarPreferences } from "../../calendarEventExtractor";
import { emailsDeadlineReminder, type UserNotificationPrefs } from "../../notificationHelpers";
import { auditAnswerDue, auditAnswerProblems } from "./auditAnswer";
import { buildDeadlineInput } from "./buildDeadlineInput";
import { extractActiveDeadlines, extractReminderDeadlines } from "./extractActiveDeadlines";

const audited = { caseStatus: "eta9089" as const, eta9089FilingDate: "2026-06-01", eta9089AuditDate: "2026-12-10" };
const due = (over: Record<string, unknown> = {}, today = "2026-12-22") =>
  extractActiveDeadlines(buildDeadlineInput({ ...audited, ...over }), today).filter((d) => d.type === "audit_answer_due");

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
    expect(JSON.stringify(extractCalendarEvents(calendarSyncCase(doc), getDefaultCalendarPreferences(), "2026-12-22"))).toContain("audit_answer_due");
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
