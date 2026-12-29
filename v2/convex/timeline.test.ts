import { describe, it, expect } from "vitest";
import { createTestContext, createAuthenticatedContext, setupSchedulerTests, finishScheduledFunctions } from "../test-utils/convex";
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";

type T = ReturnType<typeof createTestContext>;
type User = Awaited<ReturnType<typeof createAuthenticatedContext>>;

async function newCase(t: T, user: User, name: string, more: Record<string, unknown> = {}): Promise<Id<"cases">> {
  const id = await user.mutation(api.cases.create, {
    employerName: name,
    beneficiaryIdentifier: "Person",
    positionTitle: "Engineer",
    ...more,
  });
  await finishScheduledFunctions(t);
  return id;
}

const closedCase = { caseStatus: "closed", progressStatusOverride: true } as const;

async function shown(user: User): Promise<string[]> {
  const cases = await user.query(api.timeline.getCasesForTimeline, {});
  return cases.map((c) => c.employerName).sort();
}

describe("Timeline settings", () => {
  setupSchedulerTests();

  it("returns the default range for a new account and the saved one after", async () => {
    const t = createTestContext();
    const user = await createAuthenticatedContext(t, "User 1");
    expect(await user.query(api.timeline.getPreferences, {})).toEqual({ timeRange: 12 });
    await user.mutation(api.timeline.updatePreferences, { timeRange: 6 });
    await user.mutation(api.timeline.updatePreferences, { timeRange: 24 });
    expect((await user.query(api.timeline.getPreferences, {})).timeRange).toBe(24);
  });

  it("returns the defaults and no cases when signed out", async () => {
    const t = createTestContext();
    expect(await t.query(api.timeline.getPreferences, {})).toEqual({ timeRange: 12 });
    expect(await t.query(api.timeline.getCasesForTimeline, {})).toEqual([]);
  });
});

describe("A case off the PERM and family roads: its own dates", () => {
  setupSchedulerTests();
  const FAR = "2031-03-02";

  it("sends each kind's own days, an earlier kind's left out, and none for a PERM case", async () => {
    const t = createTestContext();
    const user = await createAuthenticatedContext(t, "User 1");
    const put = async (name: string, more: Record<string, unknown>) => {
      const id = await newCase(t, user, name);
      await t.run((ctx) => ctx.db.patch(id, more));
    };
    await put("PERM", { eta9089FilingDate: "2026-05-04" });
    await put("DACA", { caseBasis: "daca", i821dFilingDate: "2026-03-02", dacaExpirationDate: FAR, eta9089FilingDate: "2024-05-04" });
    await put("TPS", { caseBasis: "tps", i821FilingDate: "2026-03-03" });
    await put("Asylum", { caseBasis: "asylum", i589FilingDate: "2026-03-04", i485FilingDate: "2026-09-04" });
    await put("H-1B", { caseType: "h1b", h1bFilingDate: "2026-04-01", h1bDenialDate: "2026-06-01", h1bStartDate: "2026-10-01" });
    const rows = await user.query(api.timeline.getCasesForTimeline, {});
    const own = (name: string) => rows.find((c) => c.employerName === name)!.ownDates?.map((d) => `${d.date} ${d.label}`);
    expect(own("PERM")).toBeUndefined();
    expect(own("DACA")).toEqual(expect.arrayContaining(["2026-03-02 I-821D filed", expect.stringContaining(FAR)]));
    expect(own("DACA")!.join()).not.toContain("PERM");
    expect(own("TPS")).toContain("2026-03-03 I-821 filed");
    expect(own("Asylum")).toEqual(expect.arrayContaining(["2026-03-04 I-589 filed", "2026-09-04 I-485 filed"]));
    // The stay a denied petition asked for is no date in status.
    expect(own("H-1B")).toEqual(["2026-04-01 H-1B petition filed", "2026-06-01 H-1B petition denied"]);
  });
});

describe("A client's case with no employer", () => {
  setupSchedulerTests();

  it("carries the client's name and its road's dates to the timeline and the calendar", async () => {
    const t = createTestContext();
    const user = await createAuthenticatedContext(t, "User 1");
    const put = async (who: string, more: Record<string, unknown>) => {
      const id = await newCase(t, user, "Acme", { beneficiaryIdentifier: who });
      await t.run((ctx) => ctx.db.patch(id, { employerName: "", ...more }));
    };
    await put("Client A", { caseBasis: "o1", o1FilingDate: "2030-06-01", o1ValidUntilDate: "2031-04-30" });
    // Python: date(2031, 2, 20) - timedelta(90) == date(2030, 11, 22).
    await put("Client B", { caseBasis: "i751", conditionalCardEndDate: "2031-02-20" });
    const rows = await user.query(api.timeline.getCasesForTimeline, {});
    const row = (who: string) => rows.find((c) => c.beneficiaryIdentifier === who)!;
    expect(row("Client A").ownDates!.map((d) => d.date)).toEqual(["2030-06-01", "2031-04-30"]);
    expect(row("Client B").ownDates!.map((d) => d.date)).toEqual(["2030-11-22", "2031-02-20"]);
    const calendar = await user.query(api.calendar.getCalendarEvents, {});
    const shownOn = (who: string) => calendar.find((c) => c.beneficiaryIdentifier === who)!;
    expect(shownOn("Client A").ownDates).toContainEqual(expect.objectContaining({ field: "o1ValidUntilDate", date: "2031-04-30" }));
    expect(shownOn("Client B")).toMatchObject({ conditionalCardEndDate: "2031-02-20" });
  });
});

describe("Which cases the timeline shows: each case's own switch", () => {
  setupSchedulerTests();

  it("shows every open case and no closed one until a switch is set", async () => {
    const t = createTestContext();
    const user = await createAuthenticatedContext(t, "User 1");
    await newCase(t, user, "Open");
    await newCase(t, user, "Closed", closedCase);
    expect(await shown(user)).toEqual(["Open"]);
  });

  it("reads the form's switch and the menu's as one: off in the form, the menu puts it back", async () => {
    const t = createTestContext();
    const user = await createAuthenticatedContext(t, "User 1");
    const id = await newCase(t, user, "Open", { showOnTimeline: false });
    expect(await shown(user)).toEqual([]);
    await user.mutation(api.timeline.addCaseToTimeline, { caseId: id });
    expect(await shown(user)).toEqual(["Open"]);
    expect((await user.query(api.cases.get, { id }))?.showOnTimeline).toBeUndefined();
  });

  it("takes the only open case off and shows nothing, never every case", async () => {
    const t = createTestContext();
    const user = await createAuthenticatedContext(t, "User 1");
    const id = await newCase(t, user, "Open");
    await newCase(t, user, "Closed", closedCase);
    await user.mutation(api.timeline.removeCaseFromTimeline, { caseId: id });
    expect(await shown(user)).toEqual([]);
  });

  it("puts a closed case on without taking the open ones off", async () => {
    const t = createTestContext();
    const user = await createAuthenticatedContext(t, "User 1");
    await newCase(t, user, "Open");
    const closed = await newCase(t, user, "Closed", closedCase);
    await user.mutation(api.timeline.addCaseToTimeline, { caseId: closed });
    expect(await shown(user)).toEqual(["Closed", "Open"]);
  });

  it("shows a case added after a pick", async () => {
    const t = createTestContext();
    const user = await createAuthenticatedContext(t, "User 1");
    const a = await newCase(t, user, "A");
    await newCase(t, user, "B");
    await user.mutation(api.timeline.updatePreferences, { selectedCaseIds: [a] });
    expect(await shown(user)).toEqual(["A"]);
    await newCase(t, user, "C");
    expect(await shown(user)).toEqual(["A", "C"]);
  });

  it("shows exactly the cases picked, none for an empty pick, and every open one again for null", async () => {
    const t = createTestContext();
    const user = await createAuthenticatedContext(t, "User 1");
    await newCase(t, user, "A");
    const b = await newCase(t, user, "B");
    const c = await newCase(t, user, "C", closedCase);
    await user.mutation(api.timeline.updatePreferences, { selectedCaseIds: [b, c] });
    expect(await shown(user)).toEqual(["B", "C"]);
    await user.mutation(api.timeline.updatePreferences, { selectedCaseIds: [] });
    expect(await shown(user)).toEqual([]);
    await user.mutation(api.timeline.updatePreferences, { selectedCaseIds: null });
    expect(await shown(user)).toEqual(["A", "B"]);
  });

  it("keeps an unset switch unset when the form sends it back unchanged, so the case leaves once it closes", async () => {
    const t = createTestContext();
    const user = await createAuthenticatedContext(t, "User 1");
    const id = await newCase(t, user, "Open");
    await user.mutation(api.cases.update, { id, showOnTimeline: true, notes: [] });
    await finishScheduledFunctions(t);
    expect((await user.query(api.cases.get, { id }))?.showOnTimeline).toBeUndefined();
    await user.mutation(api.cases.update, { id, ...closedCase });
    await finishScheduledFunctions(t);
    expect(await shown(user)).toEqual([]);
  });

  it("refuses another account's case and a deleted one", async () => {
    const t = createTestContext();
    const owner = await createAuthenticatedContext(t, "Owner");
    const other = await createAuthenticatedContext(t, "Other");
    const id = await newCase(t, owner, "Owner Corp");
    await expect(other.mutation(api.timeline.addCaseToTimeline, { caseId: id })).rejects.toThrow("Case not found");
    await expect(other.mutation(api.timeline.removeCaseFromTimeline, { caseId: id })).rejects.toThrow("Case not found");
    expect(await shown(owner)).toEqual(["Owner Corp"]);
    expect(await shown(other)).toEqual([]);
    await owner.mutation(api.cases.remove, { id });
    await finishScheduledFunctions(t);
    await expect(owner.mutation(api.timeline.addCaseToTimeline, { caseId: id })).rejects.toThrow("Case not found");
    expect(await shown(owner)).toEqual([]);
  });

  it("returns each case with its timeline dates", async () => {
    const t = createTestContext();
    const user = await createAuthenticatedContext(t, "User 1");
    await newCase(t, user, "Test Corp", {
      caseStatus: "recruitment",
      progressStatusOverride: true,
      progressStatus: "working",
      pwdFilingDate: "2024-01-15",
      pwdDeterminationDate: "2024-02-15",
      pwdExpirationDate: "2025-06-30",
      sundayAdFirstDate: "2024-03-03",
      sundayAdSecondDate: "2024-03-10",
      jobOrderStartDate: "2024-03-01",
      jobOrderEndDate: "2024-03-31",
    });
    const [c] = await user.query(api.timeline.getCasesForTimeline, {});
    expect(c).toMatchObject({
      employerName: "Test Corp",
      positionTitle: "Engineer",
      caseStatus: "recruitment",
      progressStatus: "working",
      pwdFilingDate: "2024-01-15",
      pwdDeterminationDate: "2024-02-15",
      pwdExpirationDate: "2025-06-30",
      sundayAdFirstDate: "2024-03-03",
      sundayAdSecondDate: "2024-03-10",
      jobOrderStartDate: "2024-03-01",
      jobOrderEndDate: "2024-03-31",
      rfiEntries: [],
      rfeEntries: [],
    });
  });
});
