/**
 * The case manager's weekly summary, byte for byte as it was before the summary learned to speak to someone waiting on
 * their own green card (Dec 13 2026). The snapshots were written by the template before that change and are read by
 * the template after it, so any difference a case manager would see shows here: a word, a colour, a link, a tile, a
 * row. A digest with no `roads` is the case manager's, and it must render exactly as before, apart from one rule
 * written in since: nothing to say, say nothing. The quiet week lost its "All clear" box and the line saying nothing
 * was due, and the week of updates lost "Nothing is due in the next two weeks." and its preview of zeros ("0 overdue,
 * 0 due this week"); both snapshots were rewritten for that change alone.
 *
 * The clock is pinned: the activity rows say "Today" or "3 days ago" from the moment they render.
 */
import { render } from "react-email";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { WeeklyDigest } from "../WeeklyDigest";
import type { DigestCaseUpdate, DigestContent, DigestDeadline } from "@convex/lib/digestHelpers";
import type { Id } from "@convex/_generated/dataModel";

const NOW = Date.parse("2026-12-14T16:00:00Z");
const DAY = 24 * 60 * 60 * 1000;

const deadline = (i: number, type: string, date: string, daysUntil: number, urgency: DigestDeadline["urgency"]): DigestDeadline => ({
  caseId: `case${i}` as Id<"cases">,
  employerName: `Employer ${i}`,
  beneficiaryIdentifier: `Worker ${i}`,
  deadlineType: type,
  deadlineDate: date,
  daysUntil,
  urgency,
});

const update = (i: number, change: string, daysAgo: number): DigestCaseUpdate => ({
  caseId: `case${i}` as Id<"cases">,
  employerName: i % 2 ? `Employer ${i}` : "",
  beneficiaryIdentifier: `Worker ${i}`,
  caseStatus: "eta9089",
  updatedAt: NOW - daysAgo * DAY,
  changeDescription: change,
});

const base: Omit<DigestContent, "stats" | "isEmpty"> = {
  userName: "Jordan",
  userEmail: "jordan@example.com",
  weekStartDate: "2026-12-14",
  weekEndDate: "2026-12-20",
  overdueDeadlines: [],
  next7DaysDeadlines: [],
  next14DaysDeadlines: [],
  recentCaseUpdates: [],
  recentCaseUpdateTotal: 0,
};

const DIGESTS: Record<string, DigestContent> = {
  quiet: {
    ...base,
    stats: { totalActiveCases: 3, overdueCount: 0, urgentCount: 0, unreadNotificationCount: 0 },
    isEmpty: true,
  },
  busy: {
    ...base,
    stats: { totalActiveCases: 7, overdueCount: 1, urgentCount: 2, unreadNotificationCount: 4 },
    overdueDeadlines: [deadline(1, "PWD expires", "2026-12-11", -3, "overdue")],
    next7DaysDeadlines: [
      deadline(2, "ETA 9089 filing window closes", "2026-12-15", 1, "urgent"),
      deadline(3, "RFI response due", "2026-12-18", 4, "urgent"),
    ],
    next14DaysDeadlines: [deadline(4, "I-140 filing deadline", "2026-12-24", 10, "upcoming")],
    recentCaseUpdates: [update(5, "ETA 9089 stage: Filed", 0), update(6, "I-140 stage: Approved", 1), update(7, "Recruitment stage", 3)],
    recentCaseUpdateTotal: 3,
    isEmpty: false,
  },
  "many-updates": {
    ...base,
    stats: { totalActiveCases: 30, overdueCount: 0, urgentCount: 0, unreadNotificationCount: 0 },
    recentCaseUpdates: Array.from({ length: 10 }, (_, i) => update(i, "PWD stage: Working on it", i % 7)),
    recentCaseUpdateTotal: 12,
    isEmpty: false,
  },
};

describe("the case manager's weekly summary is unchanged", () => {
  beforeAll(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
  });
  afterAll(() => {
    vi.useRealTimers();
  });

  for (const [name, digestContent] of Object.entries(DIGESTS)) {
    it(`renders the ${name} week exactly as before`, async () => {
      const html = await render(
        WeeklyDigest({ digestContent, unsubscribeUrl: "https://permtracker.app/api/unsubscribe?t=EXAMPLE" }),
      );
      await expect(html).toMatchFileSnapshot(`./__snapshots__/weekly-digest/managing-${name}.html`);
    });
  }
});
