/**
 * The first reminder run after READY_TO_FILE_REMINDER_OPEN goes on, over cases saved long before it: a window that has
 * already opened is never mailed about, however long ago, and one still ahead is named only on its own reminder days.
 */
import { afterEach, expect, it, vi } from "vitest";
import { createAuthenticatedContext, createTestContext, finishScheduledFunctions, setupSchedulerTests } from "../../test-utils/convex";
import { api, internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";

setupSchedulerTests();
afterEach(() => vi.unstubAllEnvs());

/** Noon in Washington on Wednesday Dec 9 2026. */
const NOW = new Date("2026-12-09T17:00:00Z");
/** Opened months, a week and a day ago; opens today; in 1, 2, 7, 29 and 30 days. The default reminder days hold 1, 7 and 30. */
const OPENS = ["2026-09-01", "2026-12-02", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11", "2026-12-16", "2027-01-07", "2027-01-08"];

it("mails nothing late on its first day, and only the reminder days of windows ahead", async () => {
  vi.setSystemTime(NOW);
  const t = createTestContext();
  const me = await createAuthenticatedContext(t, "Owner");
  const email = "owner@example.com";
  await t.run(async (ctx) => {
    await ctx.db.patch(me.userId, { email });
    await ctx.db.insert("authAccounts", { userId: me.userId, provider: "password", providerAccountId: email, emailVerified: email });
  });
  const ids: Id<"cases">[] = [];
  for (const [i] of OPENS.entries()) ids.push(await me.mutation(api.cases.create, { employerName: `Employer ${i}`, positionTitle: "Engineer" }));
  await finishScheduledFunctions(t);
  await t.run(async (ctx) => {
    for (const [i, filingWindowOpens] of OPENS.entries()) {
      await ctx.db.patch(ids[i]!, {
        caseStatus: "recruitment", progressStatus: "working",
        pwdDeterminationDate: "2026-06-01", pwdExpirationDate: "2027-06-30",
        sundayAdFirstDate: "2026-07-05", sundayAdSecondDate: "2026-07-12", jobOrderStartDate: "2026-07-01", jobOrderEndDate: "2026-07-31",
        noticeOfFilingStartDate: "2026-07-01", noticeOfFilingEndDate: "2026-07-20",
        filingWindowOpens, filingWindowCloses: "2027-03-01",
      });
    }
  });
  const ready = async () =>
    (await t.query(internal.scheduledJobs.getCasesNeedingReminders, {}))
      .filter((r) => r.deadlineType === "filing_window_opens")
      .map((r) => r.deadlineDate)
      .sort();
  const summary = async () =>
    (await t.query(internal.scheduledJobs.getDeadlinesForDigest, { userId: me.userId as Id<"users"> }))
      .filter((d) => d.deadlineType === "filing_window_opens")
      .map((d) => d.deadlineDate)
      .sort();
  expect([await ready(), await summary()]).toEqual([[], []]);
  vi.stubEnv("READY_TO_FILE_REMINDER_OPEN", "on");
  expect(await ready()).toEqual(["2026-12-09", "2026-12-10", "2026-12-16", "2027-01-08"]);
  expect(await summary()).toEqual(["2026-12-09", "2026-12-10", "2026-12-11", "2026-12-16"]);
});
