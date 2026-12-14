import { render } from "react-email";
import { describe, expect, it } from "vitest";

import { WeeklyDigest } from "../WeeklyDigest";
import type { DigestContent, DigestCaseUpdate } from "@convex/lib/digestHelpers";
import type { Id } from "@convex/_generated/dataModel";

/**
 * The "+N more" line counts every update this week, not the list the server
 * already cut to 10: 30 updates used to read as "+5 more" (Sep 29 2026 audit).
 */
const update = (i: number): DigestCaseUpdate => ({
  caseId: `case${i}` as Id<"cases">,
  employerName: `Employer ${i}`,
  beneficiaryIdentifier: `B${i}`,
  caseStatus: "pwd",
  updatedAt: 1_790_000_000_000 - i,
  changeDescription: "Status changed",
});

const content = (total: number | undefined): DigestContent => ({
  userName: "Test",
  userEmail: "t@example.com",
  weekStartDate: "2026-09-28",
  weekEndDate: "2026-10-04",
  stats: { totalActiveCases: 30, overdueCount: 0, urgentCount: 0, unreadNotificationCount: 0 },
  overdueDeadlines: [],
  next7DaysDeadlines: [],
  next14DaysDeadlines: [],
  recentCaseUpdates: Array.from({ length: 10 }, (_, i) => update(i)),
  recentCaseUpdateTotal: total,
  isEmpty: false,
});

describe("weekly digest: more updates", () => {
  it("counts from the week's total, and links where the rest are", async () => {
    const html = await render(WeeklyDigest({ digestContent: content(30) }));
    expect(html).toContain("25 more updates this week");
    expect(html).toContain("https://permtracker.app/cases");
  });

  it("falls back to the list's own length for a digest built before the total existed", async () => {
    const html = await render(WeeklyDigest({ digestContent: content(undefined) }));
    expect(html).toContain("5 more updates this week");
  });
});

/** Nothing to say, say nothing: a quiet week shows where things stand and never says that it's quiet. */
describe("weekly digest: a quiet week", () => {
  const quiet: DigestContent = {
    ...content(0),
    stats: { totalActiveCases: 3, overdueCount: 0, urgentCount: 0, unreadNotificationCount: 0 },
    recentCaseUpdates: [],
    isEmpty: true,
  };
  const text = async (c: DigestContent) => (await render(WeeklyDigest({ digestContent: c }), { plainText: true })).replace(/\s+/g, " ");
  const EMPTY_WORDS = /all clear|nothing is due|nothing due|no urgent|on track|nothing new|no change/i;

  it("has no box or line saying it was quiet, and keeps the tiles and the way to the cases", async () => {
    const t = await text(quiet);
    expect(t).not.toMatch(EMPTY_WORDS);
    expect(t).toContain("Active cases");
    expect(t).toContain("View all cases");
  });

  it("previews where the cases stand, never \"all clear\"", async () => {
    const html = await render(WeeklyDigest({ digestContent: quiet }));
    expect(html).toContain("Where your cases stand this week.");
    expect(html).not.toMatch(/all clear/i);
  });

  it("puts no \"nothing is due\" line above the tiles, and no preview of zeros, in a week of updates with no deadline", async () => {
    const t = await text(content(10));
    expect(t).toContain("Recent activity");
    expect(t).not.toMatch(EMPTY_WORDS);
    const html = await render(WeeklyDigest({ digestContent: content(10) }));
    expect(html).not.toContain("0 overdue, 0 due this week");
    expect(html).toContain("Where your cases stand this week.");
  });
});
