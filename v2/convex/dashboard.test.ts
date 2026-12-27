import { expect, test, describe } from "vitest";
import { api } from "./_generated/api";
import { WAITING_CASE_FIELDS } from "./lib/waitingCase";
import { createTestContext, createAuthenticatedContext, setupSchedulerTests, finishScheduledFunctions, advanceTime, resetRateLimit } from "../test-utils/convex";
import { fixtures, daysFromNow, daysAgo } from "../test-utils/dashboard-fixtures";

// dashboard.getDeadlines Tests (10 tests)

describe("dashboard.getDeadlines", () => {
  // Set up fake timers for scheduler tests
  setupSchedulerTests();

  test("returns empty result when not authenticated (graceful degradation)", async () => {
    const t = createTestContext();

    // Should return empty groups instead of throwing during sign-out transitions
    const result = await t.query(api.dashboard.getDeadlines, {});
    expect(result).toEqual({
      overdue: [],
      thisWeek: [],
      thisMonth: [],
      later: [],
    });
  });

  test("returns empty groups when user has no cases", async () => {
    const t = createTestContext();
    const auth = await createAuthenticatedContext(t, "User A");

    const result = await auth.query(api.dashboard.getDeadlines, {});

    expect(result).toEqual({
      overdue: [],
      thisWeek: [],
      thisMonth: [],
      later: [],
    });
  });

  test("groups PWD expiration into thisWeek when due in 5 days", async () => {
    const t = createTestContext();
    const auth = await createAuthenticatedContext(t, "User A");

    // Create case with PWD expiring in 5 days
    // Create authenticated context - userId is created internally by createAuthenticatedContext
    await auth.mutation(api.cases.create, {
      ...fixtures.pwd.pwdWorking(),
      pwdFilingDate: daysAgo(60),
      pwdDeterminationDate: daysAgo(30),
      pwdExpirationDate: daysFromNow(5),
    });
    await finishScheduledFunctions(t);

    const result = await auth.query(api.dashboard.getDeadlines, {});

    // PWD expiration should be in thisWeek; per-step deadlines (derived from
    // PWD expiration alone since ec5f52a) may appear in overdue/thisMonth/later
    expect(result.thisWeek).toContainEqual(
      expect.objectContaining({ type: "pwd_expiration", dueDate: daysFromNow(5) })
    );
  });

  test("groups RFI deadline into overdue when past due", async () => {
    const t = createTestContext();
    const auth = await createAuthenticatedContext(t, "User A");

    // Create authenticated context - userId is created internally by createAuthenticatedContext
    await auth.mutation(api.cases.create, {
      ...fixtures.eta9089.eta9089WithRFI(),
      rfiEntries: [
        {
          id: "rfi-overdue",
          receivedDate: daysAgo(32),
          responseDueDate: daysAgo(2), // Overdue by 2 days!
          createdAt: Date.now() - 32 * 24 * 60 * 60 * 1000,
        },
      ],
    });
    await finishScheduledFunctions(t);

    const result = await auth.query(api.dashboard.getDeadlines, {});

    expect(result.overdue).toHaveLength(1);
    expect(result.overdue[0]).toMatchObject({
      type: "rfi_response", // mapped from rfi_due
      dueDate: daysAgo(2),
    });
  });

  test("groups ETA 9089 expiration into thisMonth when due in 20 days", async () => {
    const t = createTestContext();
    const auth = await createAuthenticatedContext(t, "User A");

    // Create authenticated context - userId is created internally by createAuthenticatedContext
    await auth.mutation(api.cases.create, {
      ...fixtures.eta9089.eta9089Certified(),
      eta9089FilingDate: daysAgo(170), // Filing before certification
      eta9089CertificationDate: daysAgo(160),
      eta9089ExpirationDate: daysFromNow(20), // 180 days from certification
    });
    await finishScheduledFunctions(t);

    const result = await auth.query(api.dashboard.getDeadlines, {});

    expect(result.thisMonth).toHaveLength(1);
    expect(result.thisMonth[0]).toMatchObject({
      type: "eta9089_expiration",
      dueDate: daysFromNow(20),
    });
  });

  test("groups I-140 filing window into later when due in 60 days", async () => {
    const t = createTestContext();
    const auth = await createAuthenticatedContext(t, "User A");

    // Create authenticated context - userId is created internally by createAuthenticatedContext
    await auth.mutation(api.cases.create, {
      ...fixtures.eta9089.eta9089Certified(),
      eta9089CertificationDate: daysAgo(120),
      eta9089ExpirationDate: daysFromNow(60),
    });
    await finishScheduledFunctions(t);

    const result = await auth.query(api.dashboard.getDeadlines, {});

    expect(result.later).toHaveLength(1);
    expect(result.later[0]).toMatchObject({
      type: "i140_filing_window",
      dueDate: daysFromNow(60),
    });
  });

  test("excludes PWD expiration after ETA 9089 is filed (superseded)", async () => {
    const t = createTestContext();
    const auth = await createAuthenticatedContext(t, "User A");

    // Create authenticated context - userId is created internally by createAuthenticatedContext
    await auth.mutation(api.cases.create, {
      ...fixtures.eta9089.eta9089Pending(),
      pwdExpirationDate: daysFromNow(30), // Still has expiration
      eta9089FilingDate: daysAgo(10), // But ETA 9089 is filed!
    });
    await finishScheduledFunctions(t);

    const result = await auth.query(api.dashboard.getDeadlines, {});

    // PWD expiration should NOT appear (superseded)
    const allDeadlines = [
      ...result.overdue,
      ...result.thisWeek,
      ...result.thisMonth,
      ...result.later,
    ];
    expect(allDeadlines.find((d) => d.type === "pwd_expiration")).toBeUndefined();
  });

  test("excludes deadlines from closed cases", async () => {
    const t = createTestContext();
    const auth = await createAuthenticatedContext(t, "User A");

    // Create authenticated context - userId is created internally by createAuthenticatedContext
    await auth.mutation(api.cases.create, {
      ...fixtures.special.closedCase(),
      pwdExpirationDate: daysFromNow(10), // Has deadline but closed
    });
    await finishScheduledFunctions(t);

    const result = await auth.query(api.dashboard.getDeadlines, {});

    expect(result.thisWeek).toHaveLength(0);
    expect(result.thisMonth).toHaveLength(0);
    expect(result.later).toHaveLength(0);
  });

  test("excludes deadlines from deleted cases", async () => {
    const t = createTestContext();
    const auth = await createAuthenticatedContext(t, "User A");

    // Create authenticated context - userId is created internally by createAuthenticatedContext
    const caseId = await auth.mutation(api.cases.create, {
      ...fixtures.pwd.pwdExpiringSoon(),
      pwdExpirationDate: daysFromNow(3),
    });

    // Soft delete the case
    await auth.mutation(api.cases.remove, { id: caseId });
    await finishScheduledFunctions(t);

    const result = await auth.query(api.dashboard.getDeadlines, {});

    expect(result.thisWeek).toHaveLength(0);
  });

  test("isolates deadlines by user (RLS)", async () => {
    const t = createTestContext();
    const authA = await createAuthenticatedContext(t, "User A");
    const authB = await createAuthenticatedContext(t, "User B");

    // Each auth context has its own user - we use the context for isolation, not the userId directly

    // User A creates case with deadline
    await authA.mutation(api.cases.create, {
      ...fixtures.pwd.pwdExpiringSoon(),
      pwdExpirationDate: daysFromNow(5),
    });

    // User B creates case with deadline
    await authB.mutation(api.cases.create, {
      ...fixtures.pwd.pwdExpiringSoon(),
      pwdExpirationDate: daysFromNow(5),
    });
    await finishScheduledFunctions(t);

    // User A should only see their own deadline
    const resultA = await authA.query(api.dashboard.getDeadlines, {});
    expect(resultA.thisWeek).toHaveLength(1);

    // User B should only see their own deadline
    const resultB = await authB.query(api.dashboard.getDeadlines, {});
    expect(resultB.thisWeek).toHaveLength(1);
  });

  test("includes RFE deadlines when active", async () => {
    const t = createTestContext();
    const auth = await createAuthenticatedContext(t, "User A");

    // Create authenticated context - userId is created internally by createAuthenticatedContext
    await auth.mutation(api.cases.create, {
      ...fixtures.i140.i140WithRFE(),
      rfeEntries: [
        {
          id: "rfe-custom",
          receivedDate: daysAgo(5),
          responseDueDate: daysFromNow(82), // Custom due date (87 days from receipt)
          createdAt: Date.now() - 5 * 24 * 60 * 60 * 1000,
        },
      ],
    });
    await finishScheduledFunctions(t);

    const result = await auth.query(api.dashboard.getDeadlines, {});

    expect(result.later).toHaveLength(1);
    expect(result.later[0]).toMatchObject({
      type: "rfe_response", // mapped from rfe_due
      dueDate: daysFromNow(82),
    });
  });
});

// dashboard.getSummary Tests (7 tests)

describe("dashboard.getSummary", () => {
  // Set up fake timers for scheduler tests
  setupSchedulerTests();

  test("returns empty result when not authenticated (graceful degradation)", async () => {
    const t = createTestContext();

    // Should return empty counts instead of throwing during sign-out transitions
    const result = await t.query(api.dashboard.getSummary, {});
    expect(result).toEqual({
      pwd: { count: 0, subtext: "" },
      recruitment: { count: 0, subtext: "" },
      eta9089: { count: 0, subtext: "" },
      i140: { count: 0, subtext: "" },
      i130: { count: 0, subtext: "" },
      i485: { count: 0, subtext: "" },
      consular: { count: 0, subtext: "" },
      complete: { count: 0, subtext: "" },
      closed: { count: 0, subtext: "" },
      duplicates: { count: 0, subtext: "" },
      workVisa: { count: 0, subtext: "" },
    });
  });

  test("returns zero counts when user has no cases", async () => {
    const t = createTestContext();
    const auth = await createAuthenticatedContext(t, "User A");

    const result = await auth.query(api.dashboard.getSummary, {});

    // Per perm_flow.md subtext formats
    expect(result).toEqual({
      pwd: { count: 0, subtext: "0 working", progress: 0 },
      recruitment: { count: 0, subtext: "0 ready to start", progress: 0 },
      eta9089: { count: 0, subtext: "0 prep", progress: 0 },
      i140: { count: 0, subtext: "0 prep", progress: 0 },
      i130: { count: 0, subtext: "0 prep", progress: 0 },
      i485: { count: 0, subtext: "0 filed", progress: 0 },
      consular: { count: 0, subtext: "0 filed", progress: 0 },
      complete: { count: 0, subtext: "Green card received", progress: 100 },
      closed: { count: 0, subtext: "", progress: 100 },
      workVisa: { count: 0, subtext: "", progress: 0 },
      duplicates: { count: 0, subtext: "Marked as duplicate", progress: 0 },
    });
  });

  test("counts cases by status correctly", async () => {
    const t = createTestContext();
    const auth = await createAuthenticatedContext(t, "User A");

    // Create authenticated context - userId is created internally by createAuthenticatedContext

    // Create cases in different stages
    await auth.mutation(api.cases.create, fixtures.pwd.pwdWorking());
    await auth.mutation(api.cases.create, fixtures.pwd.pwdWithExpiration());
    await auth.mutation(api.cases.create, fixtures.recruitment.recruitmentActive());
    await auth.mutation(api.cases.create, fixtures.eta9089.eta9089Pending());
    await auth.mutation(api.cases.create, fixtures.eta9089.eta9089WithRFI());
    await auth.mutation(api.cases.create, fixtures.i140.i140Pending());
    await finishScheduledFunctions(t);

    const result = await auth.query(api.dashboard.getSummary, {});

    expect(result.pwd.count).toBe(2);
    expect(result.recruitment.count).toBe(1);
    expect(result.eta9089.count).toBe(2);
    expect(result.i140.count).toBe(1);
  });

  test("counts a family case's I-130 apart from the I-140", async () => {
    const t = createTestContext();
    const auth = await createAuthenticatedContext(t, "User A");
    await auth.mutation(api.cases.create, { caseBasis: "family", familyCategory: "F2A", i130FilingDate: daysAgo(40) });
    await auth.mutation(api.cases.create, { caseBasis: "family", familyCategory: "IR" });
    await finishScheduledFunctions(t);

    const result = await auth.query(api.dashboard.getSummary, {});
    expect(result.i130).toMatchObject({ count: 2, subtext: "1 prep, 1 filed" });
    expect(result.i140.count).toBe(0);
    expect(result.pwd.count).toBe(0);
  });

  test("counts a petition approved after its RFE as approved, as the case list shows it, and names the case as its page does", async () => {
    const t = createTestContext();
    const auth = await createAuthenticatedContext(t, "User A");
    const id = await auth.mutation(api.cases.create, { caseBasis: "family", familyCategory: "F2A", i130FilingDate: daysAgo(40) });
    await finishScheduledFunctions(t);
    // A stored status from before the approval, which only the next save moves.
    await t.run((ctx) =>
      ctx.db.patch(id, { ownCase: true, caseStatus: "i130", progressStatus: "rfi_rfe", i130ApprovalDate: daysAgo(5), rfeEntries: [{ id: "r1", createdAt: 1, receivedDate: daysAgo(20), responseDueDate: daysAgo(-60) }] }),
    );

    expect((await auth.query(api.dashboard.getSummary, {})).i130).toMatchObject({ count: 1, subtext: "1 approved" });
    expect((await auth.query(api.dashboard.getRecentActivity, {}))[0]).toMatchObject({ ownTitle: "Your green card through family" });
  });

  test("counts an approved I-140 in the I-140 stage; Complete is the green card received", { timeout: 30000 }, async () => {
    const t = createTestContext();
    const auth = await createAuthenticatedContext(t, "User A");

    // An approved I-140 with nothing after it: still the I-140 stage, now that complete means the card arrived.
    await auth.mutation(api.cases.create, {
      ...fixtures.i140.i140Approved(),
      caseStatus: "i140",
      progressStatus: "approved",
      i140ApprovalDate: daysAgo(10),
    });
    // The I-485 filed, and one waiting on the consulate's interview.
    await auth.mutation(api.cases.create, {
      ...fixtures.i140.i140Approved(),
      // The stage follows these dates (the fixture sets it by hand otherwise).
      progressStatusOverride: false,
      i485FilingDate: daysAgo(5),
    });
    await auth.mutation(api.cases.create, {
      ...fixtures.i140.i140Approved(),
      // The stage follows these dates (the fixture sets it by hand otherwise).
      progressStatusOverride: false,
      greenCardPath: "consular",
      consularInterviewDate: daysAgo(2),
    });
    // The card arrived.
    await auth.mutation(api.cases.create, {
      ...fixtures.i140.i140Approved(),
      // The stage follows these dates (the fixture sets it by hand otherwise).
      progressStatusOverride: false,
      i485FilingDate: daysAgo(5),
      i485ApprovalDate: daysAgo(3),
      cardReceivedDate: daysAgo(1),
    });

    // Create closed case
    await auth.mutation(api.cases.create, {
      ...fixtures.special.closedCase(),
      caseStatus: "closed",
      progressStatus: "approved",
    });
    await finishScheduledFunctions(t);

    const result = await auth.query(api.dashboard.getSummary, {});

    expect(result.i140).toMatchObject({ count: 1, subtext: "1 approved" });
    expect(result.i485).toMatchObject({ count: 1, subtext: "1 filed" });
    expect(result.consular).toMatchObject({ count: 1, subtext: "1 interview" });
    expect(result.complete.count).toBe(1); // The green card arrived
    expect(result.closed.count).toBe(1);
  });

  test("builds correct subtexts per perm_flow.md", async () => {
    const t = createTestContext();
    const auth = await createAuthenticatedContext(t, "User A");

    // Create authenticated context - userId is created internally by createAuthenticatedContext

    // PWD: 2 working, 1 filed
    await auth.mutation(api.cases.create, {
      ...fixtures.pwd.pwdWorking(),
      progressStatus: "working",
    });
    await auth.mutation(api.cases.create, {
      ...fixtures.pwd.pwdWorking(),
      progressStatus: "working",
    });
    await auth.mutation(api.cases.create, {
      ...fixtures.pwd.pwdWithExpiration(),
      progressStatus: "filed",
    });

    // Reset the caseCreate bucket between status groups so this 12-case seed
    // (>capacity 10) isn't throttled by the production per-user rate limit.
    await resetRateLimit(t, "caseCreate", auth.userId);

    // Recruitment: 1 ready to start (no step entered), 1 in progress (steps entered)
    await auth.mutation(api.cases.create, {
      ...fixtures.pwd.pwdWithExpiration(),
      caseStatus: "recruitment",
      progressStatus: "working",
    });
    await auth.mutation(api.cases.create, {
      ...fixtures.recruitment.recruitmentComplete(),
      progressStatus: "filed",
    });

    await resetRateLimit(t, "caseCreate", auth.userId);

    // ETA 9089: 1 prep (working), 1 RFI, 2 filed
    await auth.mutation(api.cases.create, {
      ...fixtures.eta9089.eta9089Pending(),
      progressStatus: "working", // "prep"
    });
    await auth.mutation(api.cases.create, {
      ...fixtures.eta9089.eta9089Pending(),
      progressStatus: "filed",
    });
    await auth.mutation(api.cases.create, {
      ...fixtures.eta9089.eta9089Pending(),
      progressStatus: "filed",
    });
    await auth.mutation(api.cases.create, {
      ...fixtures.eta9089.eta9089WithRFI(),
      progressStatus: "rfi_rfe",
    });

    // I-140: 1 prep (working), 1 RFE, 1 filed
    await auth.mutation(api.cases.create, {
      ...fixtures.i140.i140Pending(),
      progressStatus: "working", // "prep"
    });
    await auth.mutation(api.cases.create, {
      ...fixtures.i140.i140Pending(),
      progressStatus: "rfi_rfe", // "RFE"
    });
    await auth.mutation(api.cases.create, {
      ...fixtures.i140.i140Pending(),
      progressStatus: "filed",
    });
    await finishScheduledFunctions(t);

    const result = await auth.query(api.dashboard.getSummary, {});

    // PWD per perm_flow.md: "X working, Y filed"
    expect(result.pwd.subtext).toBe("2 working, 1 filed");

    // Recruitment per perm_flow.md: "X ready to start, Y in progress"
    expect(result.recruitment.subtext).toBe("1 ready to start, 1 in progress");

    // ETA 9089 per perm_flow.md: "X prep, Y RFI, Z filed"
    expect(result.eta9089.subtext).toBe("1 prep, 1 RFI, 2 filed");

    // I-140 per perm_flow.md: "X prep, Y RFE, Z filed"
    expect(result.i140.subtext).toBe("1 prep, 1 RFE, 1 filed");
  });

  // perm_flow.md, Design, Dashboard: recruitment's subtext is "ready to start if nothing there, in progress if at
  // least one filled out", and PWD's counts "anything that isn't filed" as working.
  test("counts recruitment by whether a step is entered, and every PWD case not filed as working", async () => {
    const t = createTestContext();
    const auth = await createAuthenticatedContext(t, "User A");

    // Recruitment, nothing entered yet, whatever the progress picked by hand says
    for (const progressStatus of ["working", "under_review"] as const) {
      await auth.mutation(api.cases.create, {
        ...fixtures.pwd.pwdWithExpiration(),
        caseStatus: "recruitment",
        progressStatus,
      });
    }
    // Recruitment with steps entered, still working, and done and waiting
    await auth.mutation(api.cases.create, {
      ...fixtures.recruitment.recruitmentActive(),
      progressStatus: "working",
    });
    await auth.mutation(api.cases.create, {
      ...fixtures.recruitment.recruitmentComplete(),
      progressStatus: "filed",
    });
    // A notice of filing alone is a step entered
    await auth.mutation(api.cases.create, {
      ...fixtures.pwd.pwdWithExpiration(),
      caseStatus: "recruitment",
      progressStatus: "working",
      noticeOfFilingStartDate: daysAgo(40),
      noticeOfFilingEndDate: daysAgo(5),
    });
    await resetRateLimit(t, "caseCreate", auth.userId);

    // PWD: one filed, and one at a progress the tile names nowhere else
    await auth.mutation(api.cases.create, { ...fixtures.pwd.pwdWithExpiration(), progressStatus: "filed" });
    await auth.mutation(api.cases.create, { ...fixtures.pwd.pwdWorking(), progressStatus: "rfi_rfe" });
    await finishScheduledFunctions(t);

    const result = await auth.query(api.dashboard.getSummary, {});

    expect(result.recruitment).toMatchObject({ count: 5, subtext: "2 ready to start, 3 in progress" });
    expect(result.pwd).toMatchObject({ count: 2, subtext: "1 working, 1 filed" });
  });

  test("excludes soft-deleted cases from counts", async () => {
    const t = createTestContext();
    const auth = await createAuthenticatedContext(t, "User A");

    // Create authenticated context - userId is created internally by createAuthenticatedContext

    // Create 2 PWD cases
    const case1 = await auth.mutation(api.cases.create, fixtures.pwd.pwdWorking());
    await auth.mutation(api.cases.create, fixtures.pwd.pwdWithExpiration());

    // Delete one
    await auth.mutation(api.cases.remove, { id: case1 });
    await finishScheduledFunctions(t);

    const result = await auth.query(api.dashboard.getSummary, {});

    expect(result.pwd.count).toBe(1); // Only non-deleted case
  });

  test("isolates counts by user (RLS)", async () => {
    const t = createTestContext();
    const authA = await createAuthenticatedContext(t, "User A");
    const authB = await createAuthenticatedContext(t, "User B");

    // User A creates 3 PWD cases (userId is set by auth context)
    await authA.mutation(api.cases.create, fixtures.pwd.pwdWorking());
    await authA.mutation(api.cases.create, fixtures.pwd.pwdWorking());
    await authA.mutation(api.cases.create, fixtures.pwd.pwdWorking());

    // User B creates 1 PWD case
    await authB.mutation(api.cases.create, fixtures.pwd.pwdWorking());
    await finishScheduledFunctions(t);

    // User A should see 3
    const resultA = await authA.query(api.dashboard.getSummary, {});
    expect(resultA.pwd.count).toBe(3);

    // User B should see 1
    const resultB = await authB.query(api.dashboard.getSummary, {});
    expect(resultB.pwd.count).toBe(1);
  });
});

// dashboard.getRecentActivity Tests (5 tests)

describe("dashboard.getWaitingCases", () => {
  setupSchedulerTests();

  test("is empty when not signed in", async () => {
    expect(await createTestContext().query(api.dashboard.getWaitingCases, {})).toEqual([]);
  });

  test("sends the account's own cases that wait on DOL or USCIS, and never the employer's FEIN or a note", async () => {
    const t = createTestContext();
    const auth = await createAuthenticatedContext(t, "User A");
    const other = await createAuthenticatedContext(t, "User B");
    const waiting = { ...fixtures.pwd.pwdWorking(), pwdFilingDate: daysAgo(40), employerName: "Waiting LLC", notes: [{ id: "n", content: "Call HR", createdAt: 1, status: "pending" as const }] };
    const id = await auth.mutation(api.cases.create, waiting);
    await t.run((ctx) => ctx.db.patch(id, { employerFein: "sealed" }));
    await auth.mutation(api.cases.create, { ...fixtures.pwd.pwdWorking(), employerName: "Nothing Filed LLC" });
    await other.mutation(api.cases.create, { ...waiting, employerName: "Someone Else LLC" });
    await finishScheduledFunctions(t);

    const rows = await auth.query(api.dashboard.getWaitingCases, {});
    expect(rows.map((r) => r.employerName)).toEqual(["Waiting LLC"]);
    expect(Object.keys(rows[0]!).filter((k) => !(WAITING_CASE_FIELDS as readonly string[]).includes(k)).sort()).toEqual(["_id", "atDol", "rfeEntries", "rfiEntries", "steps"]);
  });

  test("gives a spouse's I-485 the main case's category and priority date, and nothing else of that case", async () => {
    const t = createTestContext();
    const auth = await createAuthenticatedContext(t, "User A");
    const add = (employerName: string) => auth.mutation(api.cases.create, { ...fixtures.pwd.pwdWorking(), employerName });
    const [main, spouse] = [await add("Main LLC"), await add("Spouse LLC")];
    await finishScheduledFunctions(t);
    await t.run(async (ctx) => {
      await ctx.db.patch(main, { ebCategory: "EB-2", eta9089FilingDate: "2024-02-05", i140ReceiptNumber: "LIN3512345678" });
      await ctx.db.patch(spouse, { derivative: true, householdOf: main, householdRole: "spouse", i485FilingDate: daysAgo(40) });
    });
    const rows = await auth.query(api.dashboard.getWaitingCases, {});
    const row = rows.find((r) => r._id === spouse);
    expect(row).toMatchObject({ ebCategory: "EB-2", mainPriorityDate: "2024-02-05", atDol: false });
    expect(JSON.stringify(row)).not.toMatch(/Main LLC|LIN35|householdOf/);
  });

  test("leaves out a closed case, the sample and a duplicate, which wait on nothing", async () => {
    const t = createTestContext();
    const auth = await createAuthenticatedContext(t, "User A");
    const add = (n: number) => auth.mutation(api.cases.create, { ...fixtures.pwd.pwdWorking(), pwdFilingDate: daysAgo(40), employerName: `Employer ${n}` });
    const ids = [await add(1), await add(2), await add(3), await add(4)];
    await finishScheduledFunctions(t);
    await t.run(async (ctx) => {
      await ctx.db.patch(ids[0]!, { caseStatus: "closed" });
      await ctx.db.patch(ids[1]!, { isSample: true });
      await ctx.db.patch(ids[2]!, { duplicateOf: ids[3]! });
    });
    expect((await auth.query(api.dashboard.getWaitingCases, {})).map((r) => r.employerName)).toEqual(["Employer 4"]);
  });
});

describe("dashboard.getRecentActivity", () => {
  // Set up fake timers for scheduler tests
  setupSchedulerTests();

  test("returns empty array when not authenticated (graceful degradation)", async () => {
    const t = createTestContext();

    // Should return empty array instead of throwing during sign-out transitions
    const result = await t.query(api.dashboard.getRecentActivity, {});
    expect(result).toEqual([]);
  });

  test("returns empty array when user has no cases", async () => {
    const t = createTestContext();
    const auth = await createAuthenticatedContext(t, "User A");

    const result = await auth.query(api.dashboard.getRecentActivity, {});

    expect(result).toEqual([]);
  });

  test("returns last 5 updated cases", async () => {
    const t = createTestContext();
    const auth = await createAuthenticatedContext(t, "User A");

    // Create authenticated context - userId is created internally by createAuthenticatedContext

    // Create 7 cases (should only return 5 most recent)
    await auth.mutation(api.cases.create, fixtures.pwd.pwdWorking());
    await auth.mutation(api.cases.create, fixtures.pwd.pwdWithExpiration());
    const caseToUpdate = await auth.mutation(api.cases.create, {
      ...fixtures.recruitment.recruitmentActive(),
    });
    await auth.mutation(api.cases.create, fixtures.eta9089.eta9089Pending());
    await auth.mutation(api.cases.create, fixtures.i140.i140Pending());
    await auth.mutation(api.cases.create, fixtures.pwd.pwdWorking());
    await auth.mutation(api.cases.create, fixtures.pwd.pwdWorking());

    // Update caseToUpdate to make it most recent
    await auth.mutation(api.cases.update, {
      id: caseToUpdate,
      notes: [{ id: "note1", content: "Updated", createdAt: Date.now(), status: "pending" }],
    });
    await finishScheduledFunctions(t);

    const result = await auth.query(api.dashboard.getRecentActivity, {});

    expect(result).toHaveLength(5);
  });

  test("orders by updatedAt descending (most recent first)", async () => {
    const t = createTestContext();
    const auth = await createAuthenticatedContext(t, "User A");

    // Create authenticated context - userId is created internally by createAuthenticatedContext

    const firstCase = await auth.mutation(api.cases.create, {
      ...fixtures.pwd.pwdWorking(),
      beneficiaryIdentifier: "FIRST",
    });
    await finishScheduledFunctions(t);
    advanceTime(1000); // Advance time to get distinct timestamps

    await auth.mutation(api.cases.create, {
      ...fixtures.pwd.pwdWorking(),
      beneficiaryIdentifier: "SECOND",
    });
    await finishScheduledFunctions(t);
    advanceTime(1000); // Advance time to get distinct timestamps

    await auth.mutation(api.cases.create, {
      ...fixtures.pwd.pwdWorking(),
      beneficiaryIdentifier: "THIRD",
    });
    await finishScheduledFunctions(t);
    advanceTime(1000); // Advance time to get distinct timestamps

    // Update firstCase to be most recent
    await auth.mutation(api.cases.update, { id: firstCase, isFavorite: true });
    await finishScheduledFunctions(t);

    const result = await auth.query(api.dashboard.getRecentActivity, {});

    // Should be: case1 (just updated), case3, case2
    expect(result[0].beneficiaryIdentifier).toBe("FIRST");
    expect(result[1].beneficiaryIdentifier).toBe("THIRD");
    expect(result[2].beneficiaryIdentifier).toBe("SECOND");
  });

  test("says a case was added until something on it changes, and never the bare word Updated", async () => {
    const t = createTestContext();
    const auth = await createAuthenticatedContext(t, "User A");
    const id = await auth.mutation(api.cases.create, fixtures.pwd.pwdWorking());
    await finishScheduledFunctions(t);
    expect((await auth.query(api.dashboard.getRecentActivity, {}))[0]).toMatchObject({ id, action: "Added" });
    advanceTime(1000);
    await auth.mutation(api.cases.update, { id, isFavorite: true });
    await finishScheduledFunctions(t);
    expect((await auth.query(api.dashboard.getRecentActivity, {}))[0]).not.toHaveProperty("action");
  });

  test("excludes soft-deleted cases", async () => {
    const t = createTestContext();
    const auth = await createAuthenticatedContext(t, "User A");

    // Create authenticated context - userId is created internally by createAuthenticatedContext

    const case1 = await auth.mutation(api.cases.create, fixtures.pwd.pwdWorking());
    await auth.mutation(api.cases.create, fixtures.pwd.pwdWithExpiration());

    // Delete case1
    await auth.mutation(api.cases.remove, { id: case1 });
    await finishScheduledFunctions(t);

    const result = await auth.query(api.dashboard.getRecentActivity, {});

    expect(result).toHaveLength(1); // Only non-deleted case
  });

  test("isolates activity by user (RLS)", async () => {
    const t = createTestContext();
    const authA = await createAuthenticatedContext(t, "User A");
    const authB = await createAuthenticatedContext(t, "User B");

    // User A creates 2 cases (userId is set by auth context)
    await authA.mutation(api.cases.create, {
      ...fixtures.pwd.pwdWorking(),
      beneficiaryIdentifier: "USER-A-1",
    });
    await authA.mutation(api.cases.create, {
      ...fixtures.pwd.pwdWorking(),
      beneficiaryIdentifier: "USER-A-2",
    });

    // User B creates 2 cases
    await authB.mutation(api.cases.create, {
      ...fixtures.pwd.pwdWorking(),
      beneficiaryIdentifier: "USER-B-1",
    });
    await authB.mutation(api.cases.create, {
      ...fixtures.pwd.pwdWorking(),
      beneficiaryIdentifier: "USER-B-2",
    });
    await finishScheduledFunctions(t);

    // User A should only see their own activity
    const resultA = await authA.query(api.dashboard.getRecentActivity, {});
    expect(resultA).toHaveLength(2);
    expect(resultA.every((c: { beneficiaryIdentifier: string }) => c.beneficiaryIdentifier.startsWith("USER-A"))).toBe(true);

    // User B should only see their own activity
    const resultB = await authB.query(api.dashboard.getRecentActivity, {});
    expect(resultB).toHaveLength(2);
    expect(resultB.every((c: { beneficiaryIdentifier: string }) => c.beneficiaryIdentifier.startsWith("USER-B"))).toBe(true);
  });
});

describe("dashboard.getSummary, roads with no I-485", () => {
  setupSchedulerTests();

  test("counts a DACA case and an unfiled asylum case apart, and a filed asylum case under the I-485", async () => {
    const t = createTestContext();
    const auth = await createAuthenticatedContext(t, "User A");
    const make = async (caseBasis: "daca" | "asylum", patch: Record<string, unknown> = {}) => {
      const id = await auth.mutation(api.cases.create, {});
      await t.run((ctx) => ctx.db.patch(id, { caseBasis, caseStatus: "i485", ...patch }));
    };
    await make("daca");
    await make("asylum");
    await make("asylum", { i485FilingDate: daysAgo(30) });
    await finishScheduledFunctions(t);

    const result = await auth.query(api.dashboard.getSummary, {});
    expect(result.otherKinds).toMatchObject({ count: 2, subtext: expect.stringContaining("1 DACA") });
    expect(result.otherKinds?.subtext).toContain("1 Asylum");
    expect(result.i485.count).toBe(1);
    // The stage's number and the list it opens are one rule: a chip reading 1 never opens on three cases.
    const listed = await auth.query(api.cases.listFiltered, { status: "i485", pageSize: 50 });
    expect(listed.cases).toHaveLength(1);
  });
});
