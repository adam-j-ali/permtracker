import { describe, expect, it } from "vitest";
import type { Doc } from "../../../_generated/dataModel";
import { calendarCaseRow, calendarSyncCase } from "../../caseDates";
import { emailsDeadlineReminder, type UserNotificationPrefs } from "../../notificationHelpers";
import { buildDeadlineInput } from "./buildDeadlineInput";
import { extractActiveDeadlines, extractReminderDeadlines } from "./extractActiveDeadlines";
import { pwdRfiProblems } from "./pwdRfi";

const TODAY = "2026-12-22";
const waiting = { caseStatus: "pwd" as const, pwdFilingDate: "2026-09-01", pwdRfiReceivedDate: "2026-12-18", pwdRfiDueDate: "2026-12-28" };
const due = (over: Record<string, unknown> = {}) =>
  extractActiveDeadlines(buildDeadlineInput({ ...waiting, ...over }), TODAY).filter((d) => d.type === "pwd_rfi_due");

describe("a wage request's RFI", () => {
  it("is due on the day its notice prints", () => {
    expect(due()).toMatchObject([{ date: "2026-12-28", daysUntil: 6, timezoneRule: "dol" }]);
  });

  it("never gets a due day worked out for it", () => {
    expect(due({ pwdRfiDueDate: undefined })).toEqual([]);
  });

  it("ends once answered, once the wage is issued, and with the case", () => {
    expect(due({ pwdRfiSubmittedDate: "2026-12-20" })).toEqual([]);
    expect(due({ pwdDeterminationDate: "2026-12-21" })).toEqual([]);
    expect(due({ caseStatus: "closed" })).toEqual([]);
    expect(due({ caseBasis: "family" })).toEqual([]);
    expect(due({ ebCategory: "EB-1A" })).toEqual([]);
  });

  it("reaches the reminders and both calendars, by the RFI switch", () => {
    const doc = { _id: "c1", employerName: "Example", ...waiting } as unknown as Doc<"cases">;
    expect(extractReminderDeadlines(doc).map((d) => d.type)).toContain("pwd_rfi_due");
    expect(calendarCaseRow(doc)).toMatchObject({ pwdRfiDueDate: "2026-12-28" });
    expect(calendarSyncCase(doc)).toMatchObject({ pwdRfiDueDate: "2026-12-28" });
    const prefs = { emailNotificationsEnabled: true, emailDeadlineReminders: true, emailDeadlineReminderRfi: false } as unknown as UserNotificationPrefs;
    expect(emailsDeadlineReminder("pwd_rfi_due", prefs)).toBe(false);
    expect(emailsDeadlineReminder("pwd_rfi_due", { ...prefs, emailDeadlineReminderRfi: true } as UserNotificationPrefs)).toBe(true);
  });

  it("refuses days in an order that can't be", () => {
    expect(pwdRfiProblems(waiting, TODAY)).toEqual([]);
    expect(pwdRfiProblems({ ...waiting, pwdRfiDueDate: "2026-12-17" }, TODAY).map((p) => p.field)).toEqual(["pwdRfiDueDate"]);
    expect(pwdRfiProblems({ ...waiting, pwdRfiSubmittedDate: "2026-12-17" }, TODAY).map((p) => p.field)).toEqual(["pwdRfiSubmittedDate"]);
    expect(pwdRfiProblems({ ...waiting, pwdRfiReceivedDate: "2026-12-23" }, TODAY).map((p) => p.field)).toEqual(["pwdRfiReceivedDate"]);
  });
});
