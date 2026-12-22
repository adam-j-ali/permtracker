/**
 * Many cases of different kinds in one account (Dec 9 2026): a green card case at its PWD stage beside an H-1B and an
 * H-2B case. An H-1B or H-2 case has no PERM stage, so it never counts or filters as one; the dashboard counts it in its
 * own tile, the list's kind filter finds it, and its card names its kind and its own next date.
 */
import { describe, expect, it } from "vitest";
import { createAuthenticatedContext, createTestContext, finishScheduledFunctions, setupSchedulerTests } from "../../test-utils/convex";
import { api } from "../_generated/api";

setupSchedulerTests();

async function account() {
  const t = createTestContext();
  const me = await createAuthenticatedContext(t, "Owner");
  const greenCard = await me.mutation(api.cases.create, { employerName: "Acme", positionTitle: "Engineer", pwdFilingDate: "2026-11-02" });
  const h1b = await me.mutation(api.cases.create, {
    employerName: "Acme", positionTitle: "Analyst", caseType: "h1b", h1bStartDate: "2030-10-01", h1bEndDate: "2033-09-30",
  });
  const h2b = await me.mutation(api.cases.create, {
    employerName: "Shore Hotels", positionTitle: "Housekeeper", caseType: "h2b", h2DateOfNeed: "2030-04-01",
  });
  await finishScheduledFunctions(t);
  return { t, me, greenCard, h1b, h2b };
}

const ids = (r: { cases: ReadonlyArray<{ _id: string }> }) => r.cases.map((c) => c._id).sort();

describe("an account with green card, H-1B and H-2 cases", () => {
  it("counts the H-1B and H-2 cases in their own tile, never under PWD", async () => {
    const { me } = await account();
    const s = await me.query(api.dashboard.getSummary, {});
    expect(s.pwd.count).toBe(1);
    expect(s.workVisa.count).toBe(2);
    expect(s.workVisa.subtext).toBe("1 H-1B, 1 H-2");
  });

  it("filters a stage to green card cases, and finds the others by their kind", async () => {
    const { me, greenCard, h1b, h2b } = await account();
    const list = (args: Record<string, unknown>) => me.query(api.cases.listFiltered, { pageSize: 50, ...args });
    expect(ids(await list({ status: "pwd" }))).toEqual([greenCard].sort());
    expect(ids(await list({ kind: "h1b" }))).toEqual([h1b]);
    expect(ids(await list({ kind: "work-visa" }))).toEqual([h1b, h2b].sort());
    expect(ids(await list({ kind: "green-card" }))).toEqual([greenCard]);
    expect(ids(await list({}))).toEqual([greenCard, h1b, h2b].sort());
  });

  it("gives each card its kind and its own next date", async () => {
    const { me, greenCard, h1b, h2b } = await account();
    const cards = (await me.query(api.cases.listFiltered, { pageSize: 50 })).cases;
    const by = (id: string) => cards.find((c) => c._id === id)!;
    expect(by(greenCard).caseType).toBeUndefined();
    expect(by(h1b)).toMatchObject({ caseType: "h1b", nextDeadline: "2030-04-01", nextDeadlineLabel: "H-1B petition filing opens" });
    // 90 days before April 1, 2030 (20 CFR 655.15(b)): January 1, 2030.
    expect(by(h2b)).toMatchObject({ caseType: "h2b", nextDeadline: "2030-01-01", nextDeadlineLabel: "Labor certification filing opens" });
  });
});
