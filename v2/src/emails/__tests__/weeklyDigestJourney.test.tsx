/**
 * The Monday email for someone waiting on their own green card: it leads with their roads (the step each is on, the
 * week's moves, a link to its page) and a button to their journey, never the case manager's tiles, and shows deadlines
 * only when the person has some. The case manager's email is held byte for byte by weeklyDigestManagerUnchanged.
 */
import { render } from "react-email";
import { describe, expect, it } from "vitest";

import { WeeklyDigest } from "../WeeklyDigest";
import type { DigestContent, DigestDeadline, DigestRoad } from "@convex/lib/digestHelpers";
import type { Id } from "@convex/_generated/dataModel";

const mine: DigestRoad = {
  title: "Your green card",
  step: "Now: I-485",
  moves: ["I-485 filed on Wednesday, December 9.", "Biometrics on Friday, December 11."],
  href: "/cases/c1",
};
const spouse: DigestRoad = { title: "Your spouse's green card", step: "Now: I-485", moves: [], href: "/cases/c2" };

const overdue: DigestDeadline = {
  caseId: "c1" as Id<"cases">,
  employerName: "",
  beneficiaryIdentifier: "",
  deadlineType: "RFE response due",
  deadlineDate: "2026-12-11",
  daysUntil: -3,
  urgency: "overdue",
};

const digest = (roads: DigestRoad[], deadlines: DigestDeadline[] = []): DigestContent => ({
  userName: "Priya",
  userEmail: "priya@example.com",
  weekStartDate: "2026-12-14",
  weekEndDate: "2026-12-20",
  stats: { totalActiveCases: 2, overdueCount: deadlines.length, urgentCount: 0, unreadNotificationCount: 3 },
  overdueDeadlines: deadlines,
  next7DaysDeadlines: [],
  next14DaysDeadlines: [],
  recentCaseUpdates: [
    { caseId: "c1" as Id<"cases">, employerName: "", beneficiaryIdentifier: "", caseStatus: "i485", updatedAt: 1, changeDescription: "i485" },
  ],
  recentCaseUpdateTotal: 1,
  isEmpty: false,
  emptyMessage: "",
  roads,
});

const UNSUBSCRIBE = "https://permtracker.app/api/unsubscribe?t=EXAMPLE";
const text = async (c: DigestContent) =>
  (await render(WeeklyDigest({ digestContent: c, unsubscribeUrl: UNSUBSCRIBE }), { plainText: true })).replace(/\s+/g, " ");
const html = (c: DigestContent) => render(WeeklyDigest({ digestContent: c, unsubscribeUrl: UNSUBSCRIBE }));

describe("the weekly email for someone waiting on their own green card", () => {
  it("leads with each road: its name, the step it's on, the week's moves and its page", async () => {
    const t = await text(digest([mine, spouse]));
    const order = ["Hi Priya,", "Here's what moved this week.", "Your green card", "Now: I-485", "I-485 filed on Wednesday, December 9.", "Biometrics on Friday, December 11.", "Your spouse's green card", "Open your journey"];
    const at = order.map((s) => t.indexOf(s));
    expect(at.every((i) => i >= 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    const h = await html(digest([mine, spouse]));
    expect(h).toContain('href="https://permtracker.app/cases/c1"');
    expect(h).toContain('href="https://permtracker.app/cases/c2"');
  });

  it("says under a road what DOL did this week with its employer's cases, after the road's own moves", async () => {
    const line = "Acme Corp: DOL certified 44 of its cases, Friday, December 11.";
    const t = await text(digest([{ ...mine, employer: [line] }, spouse]));
    const own = t.indexOf("I-485 filed on Wednesday, December 9.");
    const at = t.indexOf(line);
    expect(own).toBeGreaterThanOrEqual(0);
    expect(at).toBeGreaterThan(own);
    expect(at).toBeLessThan(t.indexOf("Your spouse's green card"));
    expect(await text(digest([mine, spouse]))).not.toContain("Acme Corp");
  });

  it("opens the journey from its button", async () => {
    const h = await html(digest([mine]));
    expect(h).toMatch(/href="https:\/\/permtracker\.app\/dashboard"[^>]*>Open your journey</);
  });

  it("drops the case manager's tiles, activity list and case list button", async () => {
    const t = await text(digest([mine]));
    for (const managerWords of ["Active cases", "Unread alerts", "Recent activity", "View all cases", "All clear"]) {
      expect(t).not.toContain(managerWords);
    }
  });

  it("shows deadlines only when the person has some, after the roads", async () => {
    expect(await text(digest([mine]))).not.toMatch(/Your deadlines|Overdue/);
    const t = await text(digest([mine], [overdue]));
    expect(t).toContain("Your deadlines");
    expect(t).toContain("Overdue (1)");
    expect(t.indexOf("Your green card")).toBeLessThan(t.indexOf("Your deadlines"));
  });

  it("says nothing about a quiet week: each road shows where it stands, and no line says nothing moved", async () => {
    const t = await text(digest([{ ...mine, moves: [] }]));
    expect(t).toContain("Your green card");
    expect(t).toContain("Now: I-485");
    expect(t).not.toMatch(/nothing new|no change|nothing moved|all clear|here's what moved/i);
  });

  it("puts no empty line under a road that didn't move, beside one that did", async () => {
    const t = await text(digest([mine, { ...mine, title: "Your spouse's green card", href: "/cases/spouse", moves: [] }]));
    expect(t).toContain("Here's what moved this week.");
    expect(t).not.toMatch(/no change|nothing new/i);
  });

  it("never heads the week's moves with the coming week's dates: each move carries its own day", async () => {
    const t = await text(digest([mine]));
    expect(t).not.toContain("Week of");
    expect(t).not.toContain("Dec 20");
  });

  it("prints no step line for a road with none", async () => {
    const t = await text(digest([{ ...mine, step: null }]));
    expect(t).toContain("Your green card");
    expect(t).not.toContain("Now:");
  });

  it("keeps the one-click way out", async () => {
    const h = await html(digest([mine]));
    expect(h).toContain(`href="${UNSUBSCRIBE}"`);
    expect(await text(digest([mine]))).toContain("Unsubscribe from weekly summaries");
  });

  it("speaks plainly: no exclamation marks and no em dashes", async () => {
    const t = await text(digest([mine, spouse], [overdue]));
    expect(t).not.toMatch(/[!—]/);
  });
});
