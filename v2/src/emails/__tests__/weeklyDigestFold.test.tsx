// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { render } from "react-email";

import type { DigestContent } from "@convex/lib/digestHelpers";
import type { DigestData } from "@convex/lib/newsletterCompose";
import { NOTIFICATION_SETTINGS_PATH } from "@convex/lib/mailKinds";
import { WeeklyDigest } from "../WeeklyDigest";

/**
 * One Monday email per person: an account holder who takes the weekly bulletin digest gets the week's issue after
 * their cases. Their cases first, then the news, then the week's figures; a bulletin already reported says nothing;
 * the way out is Settings, never a token page.
 */

const manager: DigestContent = {
  userName: "Jordan",
  userEmail: "jordan@example.com",
  weekStartDate: "2026-12-14",
  weekEndDate: "2026-12-20",
  stats: { totalActiveCases: 2, overdueCount: 0, urgentCount: 1, unreadNotificationCount: 0 },
  overdueDeadlines: [],
  next7DaysDeadlines: [
    { caseId: "c1" as never, employerName: "Acme Corp", beneficiaryIdentifier: "A. Person", deadlineType: "PWD expiration", deadlineDate: "2026-12-18", daysUntil: 4, urgency: "urgent" },
  ],
  next14DaysDeadlines: [],
  recentCaseUpdates: [],
  isEmpty: false,
  emptyMessage: "",
};

const waiting: DigestContent = {
  ...manager,
  next7DaysDeadlines: [],
  isEmpty: true,
  roads: [{ title: "Your green card", step: "Now: I-140", moves: [], href: "/cases/c2" }],
};

const week: DigestData = {
  weekOf: "2026-12-14",
  dolAsOf: "2026-12-01",
  frontierMonth: "2025-12",
  averageDays: 471,
  pendingCases: 96210,
  bulletinMonth: "2027-01",
  bulletinMoves: { advanced: 6, held: 22, retrogressed: 2, total: 30 },
  bulletinRepeat: false,
  notices: [{ title: "A proposed rule", url: "https://www.federalregister.gov/d/2026-99999", publicationDate: "2026-12-10", type: "Proposed rule" }],
  ruleMoves: [],
  watchedCase: { caseNumber: "G-100-26001-000001", status: "CERTIFIED", url: "https://permtracker.app/perm-case-status?case=G-100-26001-000001" },
};

const text = async (content: DigestContent, w?: DigestData) =>
  render(WeeklyDigest({ digestContent: content, ...(w ? { week: w } : {}) }), { plainText: true });

describe("the Monday summary with the week's digest folded in", () => {
  it("puts the case manager's deadlines first, then the watched case, the news and the figures", async () => {
    // Act
    const out = await text(manager, week);
    // Assert: order on the page
    const at = (s: string) => out.indexOf(s);
    expect(at("PWD expiration")).toBeGreaterThan(-1);
    expect(at("The week in PERM and the visa bulletin")).toBeGreaterThan(at("PWD expiration"));
    expect(at("G-100-26001-000001")).toBeGreaterThan(at("The week in PERM and the visa bulletin"));
    expect(at("A proposed rule")).toBeGreaterThan(at("G-100-26001-000001"));
    expect(at("DOL's analysts are deciding cases filed in")).toBeGreaterThan(at("A proposed rule"));
    expect(at("The January 2027 visa bulletin")).toBeGreaterThan(at("DOL's analysts are deciding cases filed in"));
  });

  it("follows the waiting side's road the same way", async () => {
    const out = await text(waiting, week);
    expect(out.indexOf("Now: I-140")).toBeLessThan(out.indexOf("The week in PERM and the visa bulletin"));
    expect(out).toContain("DOL's analysts are deciding cases filed in");
  });

  it("says nothing about a bulletin the digest already reported", async () => {
    const out = await text(manager, { ...week, bulletinRepeat: true });
    expect(out).not.toContain("The January 2027 visa bulletin");
    expect(out).not.toContain("Same bulletin as last week");
    expect(out).not.toContain("Nothing has moved");
  });

  it("is account mail: its way out is Settings, never the token page", async () => {
    const html = await render(WeeklyDigest({ digestContent: manager, week }));
    expect(html).toContain("You can stop it in");
    expect(html).toContain(`https://permtracker.app${NOTIFICATION_SETTINGS_PATH}`.split("&").join("&amp;"));
    expect(html).not.toContain("/prefs?token=");
  });

  it("leaves the summary exactly as it was for someone who doesn't take the digest", async () => {
    const without = await render(WeeklyDigest({ digestContent: manager }));
    expect(without).not.toContain("The week in PERM and the visa bulletin");
  });
});
