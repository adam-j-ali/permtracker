/**
 * Whose recruitment is emailed about: everyone's, except that a person who said the case is their own waits for
 * OWN_RECRUITMENT_REMINDERS_OPEN, in the daily reminders and the Monday email alike. Everything else about their case is
 * reminded either way. Once it's on, each of their days says their employer does the step, and nobody else's changes.
 */
import { afterEach, expect, it, vi } from "vitest";
import { createAuthenticatedContext, createTestContext, finishScheduledFunctions, setupSchedulerTests } from "../../test-utils/convex";
import { api, internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { OWN_CASE_ROLE } from "../lib/audience";
import { generateNotificationTitle } from "../lib/notificationHelpers";
import { buildDefaultProfile } from "../lib/userDefaults";

setupSchedulerTests();
afterEach(() => vi.unstubAllEnvs());

/** Noon in Washington on Wednesday Dec 9 2026, and the default reminder day a week later. */
const NOW = new Date("2026-12-09T17:00:00Z");
const IN_A_WEEK = "2026-12-16";
const WAGE = { pwdDeterminationDate: "2026-06-01", pwdExpirationDate: "2027-05-31" };
const CASES = {
  // Every step done: the last day to file is a week off.
  done: {
    ...WAGE, caseStatus: "recruitment", sundayAdFirstDate: "2026-07-05", sundayAdSecondDate: "2026-07-12",
    jobOrderStartDate: "2026-07-01", jobOrderEndDate: "2026-07-31", noticeOfFilingStartDate: "2026-07-01", noticeOfFilingEndDate: "2026-07-20",
    filingWindowOpens: "2026-08-30", filingWindowCloses: IN_A_WEEK,
  },
  // One step begun: the recruitment window closes in a week.
  begun: { ...WAGE, caseStatus: "recruitment", jobOrderStartDate: "2026-09-01", recruitmentWindowCloses: IN_A_WEEK },
  // No recruitment day at all: the wage determination itself ends in a week.
  wage: { caseStatus: "pwd", pwdDeterminationDate: "2026-06-01", pwdExpirationDate: IN_A_WEEK },
} as const;

async function remindedAs(jobTitle: string | undefined) {
  vi.setSystemTime(NOW);
  const t = createTestContext();
  const me = await createAuthenticatedContext(t, "Owner");
  const userId = me.userId as Id<"users">;
  const email = "owner@example.com";
  await t.run(async (ctx) => {
    await ctx.db.patch(userId, { email });
    await ctx.db.insert("authAccounts", { userId, provider: "password", providerAccountId: email, emailVerified: email });
    await ctx.db.insert("userProfiles", { ...buildDefaultProfile(userId), jobTitle });
  });
  for (const days of Object.values(CASES)) {
    const id = await me.mutation(api.cases.create, { employerName: "Employer", positionTitle: "Engineer" });
    await finishScheduledFunctions(t);
    await t.run((ctx) => ctx.db.patch(id, { ...days, progressStatus: "working" }));
  }
  return async () => {
    const daily = await t.query(internal.scheduledJobs.getCasesNeedingReminders, {});
    const monday = await t.query(internal.scheduledJobs.getDeadlinesForDigest, { userId });
    return {
      daily: daily.map((r) => r.deadlineType).sort(),
      monday: monday.map((d) => d.deadlineType).sort(),
      ownWords: [...new Set([...daily, ...monday].map((r) => r.ownWords === true))],
      titles: daily.map((r) => generateNotificationTitle("deadline_reminder", r)),
    };
  };
}

it("holds recruitment reminders only for someone waiting on their own case, until the switch is on, and nothing else of theirs", async () => {
  const manager = await (await remindedAs("Immigration Attorney"))();
  for (const named of [manager.daily, manager.monday]) {
    expect(named).toEqual(expect.arrayContaining(["filing_window_closes", "recruitment_window_closes", "pwd_expiration"]));
  }
  // No role given, or "Other": it may be the one who has to act, so nothing is held.
  for (const role of [undefined, "Other"]) expect(await (await remindedAs(role))()).toEqual(manager);

  const waiting = await remindedAs(OWN_CASE_ROLE);
  expect(await waiting()).toMatchObject({ daily: ["pwd_expiration"], monday: ["pwd_expiration"], ownWords: [false] });
  vi.stubEnv("OWN_RECRUITMENT_REMINDERS_OPEN", "on");
  const { ownWords, titles, ...days } = await waiting();
  expect(days).toEqual({ daily: manager.daily, monday: manager.monday });
  expect(ownWords).toEqual([true]);
  for (const title of titles) expect(title).toMatch(/^7 days left for your employer to /);
  // A law firm's account keeps its own words with the switch on.
  expect(await (await remindedAs("Immigration Attorney"))()).toEqual(manager);
});
