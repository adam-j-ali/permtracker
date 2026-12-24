/**
 * A court hearing's reminder rides the deadline reminder's path (the notification, the daily email, the push), in
 * its own words: a hearing isn't a PERM deadline. It follows the email switch and "Deadline reminders", and it goes
 * to the account alone, never to a case's second reminder recipient.
 */
import { describe, expect, it } from "vitest";

import { deadlineDigestWords, digestItemWords } from "./deadlineDigestWords";
import { formatDeadlineType as digestLabel } from "./digestHelpers";
import {
  buildUserNotificationPrefs,
  deadlineTitle,
  formatDeadlineType,
  generateNotificationMessage,
  reminderNotificationType,
  shouldSendEmail,
} from "./notificationHelpers";
import { copiesByCase } from "./reminderRecipients";
import { reminderToDigestItem } from "./reminderDigest";
import { HEARING_REMINDER_LABEL } from "./courtHearings";
import type { Id } from "../_generated/dataModel";

describe("a hearing's reminder, in words", () => {
  it("is titled by how far off the hearing is", () => {
    expect(deadlineTitle("court_hearing", 7)).toBe("Immigration court hearing is in 7 days");
    expect(deadlineTitle("court_hearing", 1)).toBe("Immigration court hearing is tomorrow");
    expect(deadlineTitle("court_hearing", 0)).toBe("Immigration court hearing is today");
  });

  it("says the day in its message", () => {
    const msg = (days: number) =>
      generateNotificationMessage("deadline_reminder", {
        deadlineType: "court_hearing",
        daysUntilDeadline: days,
        caseLabel: "your case",
        deadlineDate: "2027-01-17",
      });
    expect(msg(7)).toBe("Immigration court hearing for your case is on January 17, 2027.");
    expect(msg(0)).toBe("Immigration court hearing for your case is today (January 17, 2027).");
  });

  it("is a deadline reminder, named the same in the email's row", () => {
    expect(reminderNotificationType("court_hearing")).toBe("deadline_reminder");
    expect(formatDeadlineType("court_hearing")).toBe(HEARING_REMINDER_LABEL);
    expect(digestLabel("court_hearing")).toBe("Immigration court hearing");
  });
});

describe("whether a hearing's reminder is emailed", () => {
  const prefs = buildUserNotificationPrefs({
    emailNotificationsEnabled: true,
    emailDeadlineReminders: true,
    emailDeadlineReminderPwd: false,
    emailDeadlineReminderRecruitment: false,
    emailDeadlineReminderEta9089: false,
    emailDeadlineReminderI140: false,
    emailDeadlineReminderRfi: false,
  });

  it("follows the email switch, Deadline reminders and its own switch, never another deadline's", () => {
    expect(shouldSendEmail("deadline_reminder", "urgent", prefs, "court_hearing")).toBe(true);
    const off = buildUserNotificationPrefs({ emailNotificationsEnabled: true, emailDeadlineReminders: true, emailDeadlineReminderCourt: false });
    expect(shouldSendEmail("deadline_reminder", "urgent", off, "court_hearing")).toBe(false);
    expect(shouldSendEmail("deadline_reminder", "urgent", off, "pwd_expiration")).toBe(true);
    expect(shouldSendEmail("deadline_reminder", "urgent", { ...prefs, emailDeadlineReminders: false }, "court_hearing")).toBe(false);
    expect(shouldSendEmail("deadline_reminder", "urgent", { ...prefs, emailNotificationsEnabled: false }, "court_hearing")).toBe(false);
  });

  it("leaves the asylum interview to a switch of its own, which keeps the court's choice until it's set", () => {
    const emailed = (own: { emailDeadlineReminderCourt?: boolean; emailDeadlineReminderAsylum?: boolean }) => {
      const p = buildUserNotificationPrefs({ emailNotificationsEnabled: true, emailDeadlineReminders: true, ...own });
      return ["court_hearing", "asylum_interview"].map((kind) => shouldSendEmail("deadline_reminder", "urgent", p, kind));
    };
    expect(emailed({})).toEqual([true, true]);
    expect(emailed({ emailDeadlineReminderCourt: false })).toEqual([false, false]);
    expect(emailed({ emailDeadlineReminderCourt: false, emailDeadlineReminderAsylum: true })).toEqual([false, true]);
    expect(emailed({ emailDeadlineReminderAsylum: false })).toEqual([true, false]);
  });

  it("never goes to a case's second reminder recipient", () => {
    const copies = copiesByCase([
      { caseId: "c1", deadlineType: "court_hearing", deadlineDate: "2027-01-17", daysUntilDeadline: 7, userPrefs: prefs },
      { caseId: "c2", deadlineType: "court_hearing", deadlineDate: "2027-01-17", daysUntilDeadline: 7, userPrefs: prefs },
      {
        caseId: "c2",
        deadlineType: "pwd_expiration",
        deadlineDate: "2027-01-17",
        daysUntilDeadline: 7,
        userPrefs: { ...prefs, emailDeadlineReminderPwd: true },
      },
    ]);
    expect(copies.has("c1")).toBe(false);
    expect(copies.get("c2")!.map((i) => i.deadlineType)).toEqual(["PWD expiration"]);
  });
});

describe("the daily email's words with hearings in it", () => {
  it("says a hearing is coming up when the email holds hearings alone", () => {
    expect(deadlineDigestWords(1, 0, 1)).toEqual({
      subject: "An immigration court hearing is coming up",
      headline: "An immigration court hearing is coming up",
      preview: "A reminder of your immigration court hearing",
    });
    expect(deadlineDigestWords(2, 0, 2).subject).toBe("2 immigration court hearings are coming up");
  });

  it("calls them case dates beside a PERM deadline, and keeps the PERM words without one", () => {
    expect(deadlineDigestWords(2, 0, 1).subject).toBe("2 case dates need your attention");
    expect(deadlineDigestWords(3, 1, 1).headline).toBe("3 case dates need attention, 1 overdue");
    expect(deadlineDigestWords(2, 0, 0).subject).toBe("2 PERM deadlines need your attention");
  });

  it("counts the hearings from the email's rows", () => {
    const row = (deadlineType: string, daysUntil: number) =>
      reminderToDigestItem({
        userId: "u1" as Id<"users">,
        to: "a@example.com",
        userName: "A",
        caseId: "c1" as Id<"cases">,
        employerName: "Acme",
        beneficiaryIdentifier: "",
        deadlineType,
        deadlineDate: "2027-01-17",
        daysUntil,
      });
    expect(digestItemWords([row("court_hearing", 7)]).subject).toBe("An immigration court hearing is coming up");
    expect(digestItemWords([row("court_hearing", 7), row("pwd_expiration", 7)]).subject).toBe("2 case dates need your attention");
  });
});
