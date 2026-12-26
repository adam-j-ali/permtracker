/** The weekly email on a Monday with deadline reminders due: they come first, once, on both sides' emails. */
import { render } from "react-email";
import { describe, expect, it } from "vitest";

import { WeeklyDigest } from "../WeeklyDigest";
import { digestSubject, type DigestContent, type DigestDeadline } from "@convex/lib/digestHelpers";
import type { DeadlineDigestItem } from "@convex/lib/reminderDigest";
import type { Id } from "@convex/_generated/dataModel";

const item = (i: number, deadlineType: string, deadlineDate: string, daysUntil: number, urgency: DigestDeadline["urgency"], note?: string): DeadlineDigestItem => ({
  caseId: `case${i}` as Id<"cases">, employerName: `Employer ${i}`, beneficiaryIdentifier: `Worker ${i}`, deadlineType, deadlineDate, daysUntil, urgency, ...(note ? { note } : {}),
});
const due = item(1, "I-129 RFE response due", "2026-12-21", 7, "urgent");
const far = item(2, "I-94 ends", "2027-01-13", 30, "later", "Check it against your own record.");
const other = item(3, "PWD expires", "2026-12-18", 4, "urgent");
const content: DigestContent = {
  userName: "Jordan", userEmail: "jordan@example.com", weekStartDate: "2026-12-14", weekEndDate: "2026-12-20",
  stats: { totalActiveCases: 3, overdueCount: 0, urgentCount: 2, unreadNotificationCount: 0 },
  overdueDeadlines: [], next7DaysDeadlines: [other, due], next14DaysDeadlines: [], recentCaseUpdates: [], recentCaseUpdateTotal: 0, isEmpty: false,
};
const roads = [{ title: "Your green card", step: "Now: I-140", moves: ["DOL certified your PERM on Dec 10."], href: "/cases/case1" }];
const count = (html: string, words: string) => html.split(words).length - 1;

describe("the weekly email with today's reminders", () => {
  it("lists them first with their notes, then the week's other deadlines, each once, and still counts them all", async () => {
    const html = await render(WeeklyDigest({ digestContent: content, reminders: [due, far] }));
    expect(html).toContain("Your reminders today (2)");
    expect(html).toContain("Check it against your own record.");
    expect(html).toContain("Also this week (1)");
    expect(count(html.replace(/<[^>]*>/g, ""), "I-129 RFE response due")).toBe(1);
    expect(html.indexOf("I-94 ends")).toBeLessThan(html.indexOf("Active cases"));
    // The week's own line follows the reminders, over the part it's about.
    expect(count(html, "2 deadlines fall this week.")).toBe(1);
    expect(html.indexOf("2 deadlines fall this week.")).toBeGreaterThan(html.indexOf("I-94 ends"));
  });

  it("does the same before the roads of someone waiting, with no empty deadlines heading", async () => {
    const only = { ...content, next7DaysDeadlines: [due], roads };
    const html = await render(WeeklyDigest({ digestContent: only, reminders: [due] }));
    expect(html.indexOf("Your reminders today (1)")).toBeLessThan(html.indexOf(roads[0]!.title));
    expect(html).not.toContain("Your deadlines");
    expect(digestSubject(only, [due])).toBe("1 PERM deadline needs your attention, and your journey this week");
  });

  it("is the same email as before with none", async () => {
    expect(await render(WeeklyDigest({ digestContent: content, reminders: [] }))).toBe(await render(WeeklyDigest({ digestContent: content })));
    expect(digestSubject(content)).toBe("Weekly case summary: 2 deadlines this week");
  });
});
