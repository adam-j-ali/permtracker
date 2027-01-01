import { describe, it, expect, beforeEach, vi } from "vitest";
import {
  createTestContext,
  createAuthenticatedContext,
  setupSchedulerTests,
} from "../../test-utils/convex";
import { api } from "../_generated/api";
import { OWN_CASE_ROLE } from "../lib/audience";
import { LATER_DECISION_FIELDS } from "../lib/laterDecisions";
import { EMPLOYER_KEPT_FIELDS } from "../lib/perm/recruitment/employerKept";
import { buildDefaultProfile } from "../lib/userDefaults";

/**
 * Freeze "today" to a fixed weekday so deadline math is deterministic.
 *
 * The query handlers compute `new Date()` and extractActiveDeadlines derives
 * per-step recruitment deadlines (e.g. second_sunday_ad = lastSunday(pwd - 30)).
 * When the suite happened to run on a Sunday, the pwd+30 "far" fixture's Sunday-ad
 * deadline landed on today (daysUntil 0) and leaked into the 7-day window, making
 * the deadlineWithinDays / upcomingDeadlineCount tests flaky. setupSchedulerTests()
 * already enables fake timers; we pin the clock to a Wednesday (non-Sunday) so the
 * date-relative fixtures and the handler agree on a stable, non-edge "today".
 *
 * Must run AFTER setupSchedulerTests()'s beforeEach (which calls useFakeTimers).
 */
const FIXED_TODAY = new Date("2025-06-11T12:00:00.000Z"); // Wednesday
function setupDeterministicClock(): void {
  beforeEach(() => vi.setSystemTime(FIXED_TODAY));
}

/**
 * Type guard to check if query result has cases array
 * Handles both old format (count) and new idsOnly format (totalCount/returnedCount)
 */
type QueryResultWithCases = {
  cases: Array<Record<string, unknown>>;
  count?: number;
  totalCount?: number;
  returnedCount?: number;
};
type QueryResultCountOnly = { count: number };

function hasCases(result: QueryResultWithCases | QueryResultCountOnly): result is QueryResultWithCases {
  return 'cases' in result && Array.isArray(result.cases);
}

/**
 * Helper to safely get cases from query result
 * Throws descriptive error if cases not present (test failure)
 */
function getCases(result: QueryResultWithCases | QueryResultCountOnly): Array<Record<string, unknown>> {
  if (!hasCases(result)) {
    throw new Error('Expected result to have cases array but got count-only result');
  }
  return result.cases;
}

// TEST DATA FACTORIES

/**
 * Factory to create test case data with defaults
 */
function createCaseData(overrides: Partial<{
  employerName: string;
  beneficiaryIdentifier: string;
  positionTitle: string;
  caseStatus: "pwd" | "recruitment" | "eta9089" | "i140" | "closed";
  progressStatus: "working" | "waiting_intake" | "filed" | "approved" | "under_review" | "rfi_rfe";
  pwdExpirationDate: string;
  eta9089ExpirationDate: string;
  filingWindowCloses: string;
  recruitmentWindowCloses: string;
  rfiEntries: Array<{
    id: string;
    title?: string;
    description?: string;
    notes?: string;
    receivedDate: string;
    responseDueDate: string;
    responseSubmittedDate?: string;
    createdAt: number;
  }>;
  rfeEntries: Array<{
    id: string;
    title?: string;
    description?: string;
    notes?: string;
    receivedDate: string;
    responseDueDate: string;
    responseSubmittedDate?: string;
    createdAt: number;
  }>;
  notes: Array<{ id: string; content: string; createdAt: number; status: "pending" | "done" | "deleted" }>;
  isProfessionalOccupation: boolean;
  isFavorite: boolean;
  priorityLevel: "low" | "normal" | "high" | "urgent";
  tags: string[];
  calendarSyncEnabled: boolean;
  documents: Array<{ id: string; name: string; url: string; mimeType: string; size: number; uploadedAt: number }>;
  recruitmentApplicantsCount: number;
  additionalRecruitmentMethods: Array<{ method: string; date: string; description?: string }>;
}> = {}) {
  const now = Date.now();
  return {
    employerName: overrides.employerName ?? "Test Company Inc",
    beneficiaryIdentifier: overrides.beneficiaryIdentifier ?? "John Doe",
    positionTitle: overrides.positionTitle ?? "Software Engineer",
    caseStatus: overrides.caseStatus ?? "pwd",
    progressStatus: overrides.progressStatus ?? "working",
    pwdExpirationDate: overrides.pwdExpirationDate,
    eta9089ExpirationDate: overrides.eta9089ExpirationDate,
    filingWindowCloses: overrides.filingWindowCloses,
    recruitmentWindowCloses: overrides.recruitmentWindowCloses,
    rfiEntries: overrides.rfiEntries ?? [],
    rfeEntries: overrides.rfeEntries ?? [],
    notes: overrides.notes ?? [],
    isProfessionalOccupation: overrides.isProfessionalOccupation ?? false,
    isFavorite: overrides.isFavorite ?? false,
    priorityLevel: overrides.priorityLevel ?? "normal",
    tags: overrides.tags ?? [],
    calendarSyncEnabled: overrides.calendarSyncEnabled ?? true,
    documents: overrides.documents ?? [],
    recruitmentApplicantsCount: overrides.recruitmentApplicantsCount ?? 0,
    additionalRecruitmentMethods: overrides.additionalRecruitmentMethods ?? [],
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * Get tomorrow's date in ISO format
 */
function getTomorrow(): string {
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  return tomorrow.toISOString().split("T")[0]!;
}

/**
 * Get yesterday's date in ISO format
 */
function getYesterday(): string {
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  return yesterday.toISOString().split("T")[0]!;
}

/**
 * Get date N days from now in ISO format
 */
function getDaysFromNow(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return date.toISOString().split("T")[0]!;
}

// QUERRYCASES TESTS

describe("queryCases", () => {
  setupSchedulerTests();
  setupDeterministicClock();

  // ============================================================================
  // AUTHENTICATION TESTS
  // ============================================================================

  describe("authentication", () => {
    it("returns empty array when not authenticated", async () => {
      const t = createTestContext();

      // Call query without authentication
      const result = await t.query(api.chatCaseData.queryCases, {});

      expect(result).toEqual({ cases: [], count: 0 });
    });

    it("returns count: 0 when not authenticated with countOnly", async () => {
      const t = createTestContext();

      const result = await t.query(api.chatCaseData.queryCases, { countOnly: true });

      expect(result).toEqual({ count: 0 });
    });
  });

  // ============================================================================
  // BASIC QUERY TESTS
  // ============================================================================

  describe("basic queries", () => {
    it("returns all non-deleted cases with no filters", async () => {
      const t = createTestContext();
      const asUser = await createAuthenticatedContext(t, "Test User");

      // Create test cases directly in the database
      await asUser.run(async (ctx) => {
        await ctx.db.insert("cases", {
          ...createCaseData({ employerName: "Company A" }),
          userId: asUser.userId,
        });
        await ctx.db.insert("cases", {
          ...createCaseData({ employerName: "Company B" }),
          userId: asUser.userId,
        });
        await ctx.db.insert("cases", {
          ...createCaseData({ employerName: "Company C" }),
          userId: asUser.userId,
        });
      });

      const result = await asUser.query(api.chatCaseData.queryCases, {});

      expect(result.count).toBe(3);
      expect(getCases(result).length).toBe(3);
    });

    it("orders by when a case last changed when asked (sortBy updated)", async () => {
      const t = createTestContext();
      const asUser = await createAuthenticatedContext(t, "Test User");
      await asUser.run(async (ctx) => {
        // Created oldest to newest; the middle one changed last, so neither creation order puts it first.
        for (const [name, created, updated] of [["Old", 1_000, 3_000], ["Middle", 2_000, 9_000], ["New", 3_000, 5_000]] as const) {
          await ctx.db.insert("cases", {
            ...createCaseData({ employerName: name }),
            createdAt: created,
            updatedAt: updated,
            userId: asUser.userId,
          });
        }
      });

      const changed = await asUser.query(api.chatCaseData.queryCases, { sortBy: "updated", limit: 1 });
      expect(changed.count).toBe(3);
      expect(getCases(changed).map((c) => c.employerName)).toEqual(["Middle"]);
      const created = await asUser.query(api.chatCaseData.queryCases, { sortBy: "created" });
      expect(getCases(created).map((c) => c.employerName)).toEqual(["New", "Middle", "Old"]);
    });

    it("excludes deleted cases (deletedAt set)", async () => {
      const t = createTestContext();
      const asUser = await createAuthenticatedContext(t, "Test User");

      await asUser.run(async (ctx) => {
        await ctx.db.insert("cases", {
          ...createCaseData({ employerName: "Active Case" }),
          userId: asUser.userId,
        });
        await ctx.db.insert("cases", {
          ...createCaseData({ employerName: "Deleted Case" }),
          userId: asUser.userId,
          deletedAt: Date.now(),
        });
      });

      const result = await asUser.query(api.chatCaseData.queryCases, {});

      expect(result.count).toBe(1);
      expect(getCases(result)[0]?.employerName).toBe("Active Case");
    });

    it("respects user ownership (can't see other users' cases)", async () => {
      const t = createTestContext();
      const asUser1 = await createAuthenticatedContext(t, "User One");
      const asUser2 = await createAuthenticatedContext(t, "User Two");

      // User 1 creates a case
      await asUser1.run(async (ctx) => {
        await ctx.db.insert("cases", {
          ...createCaseData({ employerName: "User1 Company" }),
          userId: asUser1.userId,
        });
      });

      // User 2 creates a case
      await asUser2.run(async (ctx) => {
        await ctx.db.insert("cases", {
          ...createCaseData({ employerName: "User2 Company" }),
          userId: asUser2.userId,
        });
      });

      // User 1 should only see their case
      const result1 = await asUser1.query(api.chatCaseData.queryCases, {});
      expect(result1.count).toBe(1);
      expect(getCases(result1)[0]!.employerName).toBe("User1 Company");

      // User 2 should only see their case
      const result2 = await asUser2.query(api.chatCaseData.queryCases, {});
      expect(result2.count).toBe(1);
      expect(getCases(result2)[0]!.employerName).toBe("User2 Company");
    });
  });

  // ============================================================================
  // FILTER TESTS
  // ============================================================================

  describe("filters", () => {
    it("filters by caseStatus correctly", async () => {
      const t = createTestContext();
      const asUser = await createAuthenticatedContext(t, "Test User");

      await asUser.run(async (ctx) => {
        await ctx.db.insert("cases", {
          ...createCaseData({ employerName: "PWD Case", caseStatus: "pwd" }),
          userId: asUser.userId,
        });
        await ctx.db.insert("cases", {
          ...createCaseData({ employerName: "Recruitment Case", caseStatus: "recruitment" }),
          userId: asUser.userId,
        });
        await ctx.db.insert("cases", {
          ...createCaseData({ employerName: "ETA Case", caseStatus: "eta9089" }),
          userId: asUser.userId,
        });
      });

      const result = await asUser.query(api.chatCaseData.queryCases, {
        caseStatus: "recruitment",
      });

      expect(result.count).toBe(1);
      expect(getCases(result)[0]!.employerName).toBe("Recruitment Case");
    });

    it("filters by progressStatus correctly", async () => {
      const t = createTestContext();
      const asUser = await createAuthenticatedContext(t, "Test User");

      await asUser.run(async (ctx) => {
        await ctx.db.insert("cases", {
          ...createCaseData({ employerName: "Working Case", progressStatus: "working" }),
          userId: asUser.userId,
        });
        await ctx.db.insert("cases", {
          ...createCaseData({ employerName: "Filed Case", progressStatus: "filed" }),
          userId: asUser.userId,
        });
        await ctx.db.insert("cases", {
          ...createCaseData({ employerName: "Approved Case", progressStatus: "approved" }),
          userId: asUser.userId,
        });
      });

      const result = await asUser.query(api.chatCaseData.queryCases, {
        progressStatus: "filed",
      });

      expect(result.count).toBe(1);
      expect(getCases(result)[0]!.employerName).toBe("Filed Case");
    });

    it("filters by the progress a case's card shows: an open audit, and a waiting period stored as filed", async () => {
      const t = createTestContext();
      const asUser = await createAuthenticatedContext(t, "Test User");
      const audited = { ...createCaseData({ employerName: "Audited Case", caseStatus: "eta9089", progressStatus: "under_review" }), eta9089FilingDate: "2025-03-03" };

      await asUser.run(async (ctx) => {
        await ctx.db.insert("cases", { ...audited, eta9089AuditDate: "2025-06-02", userId: asUser.userId });
        await ctx.db.insert("cases", { ...audited, employerName: "Answered Case", eta9089AuditDate: "2025-06-02", eta9089AuditResponseDate: "2025-06-09", userId: asUser.userId });
        await ctx.db.insert("cases", {
          ...createCaseData({ employerName: "Waiting Case", caseStatus: "recruitment", progressStatus: "filed" }),
          sundayAdFirstDate: "2025-05-04",
          sundayAdSecondDate: "2025-05-11",
          jobOrderStartDate: "2025-04-28",
          jobOrderEndDate: "2025-05-30",
          noticeOfFilingStartDate: "2025-05-05",
          noticeOfFilingEndDate: "2025-05-19",
          pwdFilingDate: "2024-10-01",
          pwdDeterminationDate: "2025-04-01",
          pwdExpirationDate: "2025-12-31",
          userId: asUser.userId,
        });
      });
      const named = async (progressStatus: "rfi_rfe" | "under_review" | "waiting_period" | "filed") =>
        getCases(await asUser.query(api.chatCaseData.queryCases, { progressStatus })).map((c) => [c.employerName, c.progressStatus, c.underAudit]);

      expect(await named("rfi_rfe")).toEqual([["Audited Case", "rfi_rfe", true]]);
      expect(await named("under_review")).toEqual([["Answered Case", "under_review", undefined]]);
      expect(await named("waiting_period")).toEqual([["Waiting Case", "waiting_period", undefined]]);
      expect(await named("filed")).toEqual([]);
    });

    it("finds every case waiting at USCIS, whatever its form, and says what each waits on", async () => {
      const t = createTestContext();
      const asUser = await createAuthenticatedContext(t, "Test User");
      const add = (employerName: string, dates: object) =>
        asUser.run((ctx) => ctx.db.insert("cases", { ...createCaseData({ employerName }), ...dates, userId: asUser.userId }));
      const perm = { pwdFilingDate: "2024-01-05", pwdDeterminationDate: "2024-06-01", eta9089FilingDate: "2024-12-01" };
      const certified = { ...perm, eta9089CertificationDate: "2025-04-01", i140FilingDate: "2025-05-01" };
      await add("At DOL", perm);
      await add("Petition", certified);
      await add("Adjustment", { ...certified, i140ApprovalDate: "2025-06-01", i485FilingDate: "2025-06-02" });
      const waiting = async (waitingAt: "DOL" | "USCIS") =>
        (getCases(await asUser.query(api.chatCaseData.queryCases, { waitingAt })) as { employerName?: string; waitingOn?: { filing: string } }[]).map((c) => [c.employerName, c.waitingOn?.filing]).sort();
      expect(await waiting("USCIS")).toEqual([["Adjustment", "the I-485"], ["Petition", "the I-140"]]);
      expect(await waiting("DOL")).toEqual([["At DOL", "the ETA 9089"]]);
    });

    it("lists every PERM case still to file, whatever stage it's kept in, with when each can go in", async () => {
      vi.setSystemTime(new Date("2026-03-10T17:00:00Z"));
      const t = createTestContext();
      const asUser = await createAuthenticatedContext(t, "Test User");
      const steps = (last: string) => ({
        pwdFilingDate: "2025-07-01", pwdDeterminationDate: "2025-12-01", pwdExpirationDate: "2026-06-30", isProfessionalOccupation: false,
        jobOrderStartDate: "2025-12-05", jobOrderEndDate: "2026-01-05", noticeOfFilingStartDate: "2025-12-05", noticeOfFilingEndDate: "2025-12-19",
        sundayAdFirstDate: "2025-12-07", sundayAdSecondDate: last,
      });
      await asUser.run(async (ctx) => {
        const add = (employerName: string, more: object) => ctx.db.insert("cases", { ...createCaseData({ employerName }), ...more, userId: asUser.userId });
        await add("Open", { ...steps("2025-12-14"), caseStatus: "recruitment" as const, filingWindowCloses: "2026-06-03" });
        await add("Ahead", { ...steps("2026-02-22"), caseStatus: "recruitment" as const, filingWindowCloses: "2026-06-03" });
        await add("Unfinished", { pwdDeterminationDate: "2025-12-01", pwdExpirationDate: "2026-06-30", sundayAdFirstDate: "2026-03-01", caseStatus: "recruitment" as const });
        await add("Filed", { ...steps("2025-12-14"), eta9089FilingDate: "2026-02-20", caseStatus: "eta9089" as const });
      });
      const rows = getCases(await asUser.query(api.chatCaseData.queryCases, { eta9089NotFiled: true })) as { employerName?: string; canFileEta9089?: string }[];
      expect(Object.fromEntries(rows.map((c) => [c.employerName, c.canFileEta9089]))).toEqual({
        Open: "Now, through June 3, 2026.",
        Ahead: "From March 24, 2026, through June 3, 2026.",
        Unfinished: "Not yet: its recruitment doesn't have all its dates.",
      });
    });

    it("says the last USCIS update the person saved, only when the site asks and never on a filing that's their own business", async () => {
      const t = createTestContext();
      const asUser = await createAuthenticatedContext(t, "Test User");
      await asUser.run(async (ctx) => {
        const add = (employerName: string, more: object) => ctx.db.insert("cases", { ...createCaseData({ employerName }), ...more, userId: asUser.userId });
        await add("Saved", { i140ReceiptNumber: "LIN3512345678" });
        await add("Another's", { i140ReceiptNumber: "LIN3512345679" });
        await add("Own business", { i751ReceiptNumber: "LIN3512345670" });
        const other = await ctx.db.insert("users", { email: "other@example.com" });
        const read = (userId: typeof asUser.userId, receipt: string) =>
          ctx.db.insert("uscisAccountReads", { userId, receipt, updates: [{ on: "2025-05-02", code: "FTA0" }, { on: "2025-04-01" }], firstReadAt: 1 });
        await read(asUser.userId, "LIN3512345678");
        await read(other, "LIN3512345679");
        await read(asUser.userId, "LIN3512345670");
      });
      const seen = async (args: object) =>
        (getCases(await asUser.query(api.chatCaseData.queryCases, args)) as { employerName?: string; lastUscisUpdate?: { on: string; update: string } }[]).flatMap((c) => (c.lastUscisUpdate ? [[c.employerName, c.lastUscisUpdate.on, c.lastUscisUpdate.update.slice(0, 5)]] : []));
      expect(await seen({ accountUpdates: true })).toEqual([["Saved", "2025-05-02", "FTA0:"]]);
      expect(await seen({})).toEqual([]);
    });

    it("filters by hasRfi (active RFI entries)", async () => {
      const t = createTestContext();
      const asUser = await createAuthenticatedContext(t, "Test User");

      await asUser.run(async (ctx) => {
        // Case with active RFI (no responseSubmittedDate)
        await ctx.db.insert("cases", {
          ...createCaseData({
            employerName: "With Active RFI",
            rfiEntries: [{
              id: "rfi-1",
              receivedDate: getYesterday(),
              responseDueDate: getTomorrow(),
              createdAt: Date.now(),
            }],
          }),
          userId: asUser.userId,
        });
        // Case with responded RFI
        await ctx.db.insert("cases", {
          ...createCaseData({
            employerName: "With Responded RFI",
            rfiEntries: [{
              id: "rfi-2",
              receivedDate: getYesterday(),
              responseDueDate: getTomorrow(),
              responseSubmittedDate: getYesterday(),
              createdAt: Date.now(),
            }],
          }),
          userId: asUser.userId,
        });
        // Case without RFI
        await ctx.db.insert("cases", {
          ...createCaseData({ employerName: "No RFI" }),
          userId: asUser.userId,
        });
      });

      const resultWithRfi = await asUser.query(api.chatCaseData.queryCases, {
        hasRfi: true,
      });
      expect(resultWithRfi.count).toBe(1);
      expect(getCases(resultWithRfi)[0]!.employerName).toBe("With Active RFI");

      const resultWithoutRfi = await asUser.query(api.chatCaseData.queryCases, {
        hasRfi: false,
      });
      expect(resultWithoutRfi.count).toBe(2);
    });

    it("filters by hasRfe (active RFE entries)", async () => {
      const t = createTestContext();
      const asUser = await createAuthenticatedContext(t, "Test User");

      await asUser.run(async (ctx) => {
        // Case with active RFE (no responseSubmittedDate)
        await ctx.db.insert("cases", {
          ...createCaseData({
            employerName: "With Active RFE",
            rfeEntries: [{
              id: "rfe-1",
              receivedDate: getYesterday(),
              responseDueDate: getTomorrow(),
              createdAt: Date.now(),
            }],
          }),
          userId: asUser.userId,
        });
        // Case without RFE
        await ctx.db.insert("cases", {
          ...createCaseData({ employerName: "No RFE" }),
          userId: asUser.userId,
        });
      });

      const resultWithRfe = await asUser.query(api.chatCaseData.queryCases, {
        hasRfe: true,
      });
      expect(resultWithRfe.count).toBe(1);
      expect(getCases(resultWithRfe)[0]!.employerName).toBe("With Active RFE");
    });

    it("filters by hasOverdueDeadline", async () => {
      const t = createTestContext();
      const asUser = await createAuthenticatedContext(t, "Test User");

      await asUser.run(async (ctx) => {
        // Case with overdue PWD expiration
        await ctx.db.insert("cases", {
          ...createCaseData({
            employerName: "Overdue PWD",
            pwdExpirationDate: getYesterday(),
          }),
          userId: asUser.userId,
        });
        // Case with future deadline (far enough that per-step deadlines aren't overdue)
        await ctx.db.insert("cases", {
          ...createCaseData({
            employerName: "Future Deadline",
            pwdExpirationDate: getDaysFromNow(365),
          }),
          userId: asUser.userId,
        });
        // Case with no deadlines
        await ctx.db.insert("cases", {
          ...createCaseData({ employerName: "No Deadlines" }),
          userId: asUser.userId,
        });
      });

      const resultOverdue = await asUser.query(api.chatCaseData.queryCases, {
        hasOverdueDeadline: true,
      });
      expect(resultOverdue.count).toBe(1);
      expect(getCases(resultOverdue)[0]!.employerName).toBe("Overdue PWD");
    });

    it("filters by deadlineWithinDays", async () => {
      const t = createTestContext();
      const asUser = await createAuthenticatedContext(t, "Test User");

      await asUser.run(async (ctx) => {
        // Case with deadline in 3 days
        await ctx.db.insert("cases", {
          ...createCaseData({
            employerName: "Deadline Soon",
            pwdExpirationDate: getDaysFromNow(3),
          }),
          userId: asUser.userId,
        });
        // Case with deadline in 30 days
        await ctx.db.insert("cases", {
          ...createCaseData({
            employerName: "Deadline Far",
            pwdExpirationDate: getDaysFromNow(30),
          }),
          userId: asUser.userId,
        });
      });

      const result = await asUser.query(api.chatCaseData.queryCases, {
        deadlineWithinDays: 7,
      });
      expect(result.count).toBe(1);
      expect(getCases(result)[0]!.employerName).toBe("Deadline Soon");
    });

    it("hands over what's due and when, soonest first, and an overdue case leads the list", async () => {
      const t = createTestContext();
      const asUser = await createAuthenticatedContext(t, "Test User");
      const rfi = (due: string) => [{ id: "r1", receivedDate: "2025-05-20", responseDueDate: due, createdAt: 0 }];
      await asUser.run(async (ctx) => {
        for (const c of [
          createCaseData({ employerName: "No Deadlines" }),
          createCaseData({ employerName: "Answer Soon", caseStatus: "eta9089", rfiEntries: rfi("2025-06-16"), pwdExpirationDate: "2025-12-31" }),
          createCaseData({ employerName: "Answer Late", caseStatus: "eta9089", rfiEntries: rfi("2025-06-09") }),
        ]) await ctx.db.insert("cases", { ...c, userId: asUser.userId });
      });
      // Asked for one field, the deadlines still come: the field asked for is rarely the one that's due.
      const urgent = getCases(await asUser.query(api.chatCaseData.queryCases, { sortBy: "deadline", fields: ["employerName"] }));
      expect(urgent.map((c) => c.employerName)).toEqual(["Answer Late", "Answer Soon", "No Deadlines"]);
      expect(urgent[0]!.deadlines).toEqual([{ what: "RFI response due", date: "2025-06-09", weekday: "Monday", daysLeft: -2 }]);
      expect(urgent[2]!.deadlines).toEqual([]);
      // Asked for one, "what's due next" still carries the late case and the next one ahead.
      const next = getCases(await asUser.query(api.chatCaseData.queryCases, { sortBy: "deadline", limit: 1, fields: ["employerName"] }));
      expect(next.map((c) => c.employerName)).toEqual(["Answer Late", "Answer Soon"]);
      // This week's list names this week's day alone.
      const week = getCases(await asUser.query(api.chatCaseData.queryCases, { deadlineWithinDays: 7 }));
      expect(week.map((c) => c.deadlines)).toEqual([[{ what: "RFI response due", date: "2025-06-16", weekday: "Monday", daysLeft: 5 }]]);
    });

    it("drops the wage determination's expiry from the deadlines once recruitment began inside it", async () => {
      const t = createTestContext();
      const asUser = await createAuthenticatedContext(t, "Test User");
      const pwd = { ...createCaseData({ caseStatus: "recruitment", pwdExpirationDate: "2025-06-30" }), pwdDeterminationDate: "2025-04-01", userId: asUser.userId };
      await asUser.run(async (ctx) => {
        await ctx.db.insert("cases", { ...pwd, employerName: "Not Begun" });
        await ctx.db.insert("cases", { ...pwd, employerName: "Begun", jobOrderStartDate: "2025-06-02" });
      });
      const rows = getCases(await asUser.query(api.chatCaseData.queryCases, {}));
      const due = (name: string) => (rows.find((c) => c.employerName === name)!.deadlines as { what: string }[]).map((d) => d.what);
      expect(due("Not Begun")).toContain("PWD expiration");
      expect(due("Begun")).not.toContain("PWD expiration");
    });

    it("never counts an H-1B case as one waiting on a prevailing wage, and hands over its own dates", async () => {
      const t = createTestContext();
      const asUser = await createAuthenticatedContext(t, "Test User");
      await asUser.run(async (ctx) => {
        await ctx.db.insert("cases", { ...createCaseData({ employerName: "Waiting On A Wage" }), userId: asUser.userId });
        await ctx.db.insert("cases", { ...createCaseData({ employerName: "Visa Holder" }), caseType: "h1b", h1bApprovalDate: "2022-09-01", h1bStartDate: "2022-10-01", h1bEndDate: "2025-09-30", userId: asUser.userId });
      });
      for (const args of [{ caseStatus: "pwd" }, { progressStatus: "working" }] as const) {
        expect(getCases(await asUser.query(api.chatCaseData.queryCases, args)).map((c) => c.employerName)).toEqual(["Waiting On A Wage"]);
      }
      const [visa] = getCases(await asUser.query(api.chatCaseData.queryCases, { caseType: "h1b" }));
      expect(visa).toMatchObject({ employerName: "Visa Holder", caseType: "h1b" });
      expect(visa).not.toHaveProperty("caseStatus");
      expect((visa!.deadlines as { what: string }[]).map((d) => d.what)).toContain("H-1B stay ends");
    });

    it("a case of the person's own kind never has its kind named by a deadline", async () => {
      const t = createTestContext();
      const asUser = await createAuthenticatedContext(t, "Test User");
      await asUser.run(async (ctx) => {
        await ctx.db.insert("cases", {
          ...createCaseData(),
          caseBasis: "tps",
          rfeEntries: [
            { id: "a", form: "I-765", receivedDate: "2025-05-20", responseDueDate: "2025-06-16", createdAt: 0 },
            { id: "b", form: "I-821", receivedDate: "2025-05-20", responseDueDate: "2025-06-17", createdAt: 0 },
          ],
          passportExpirationDate: "2025-06-18",
          userId: asUser.userId,
        });
      });
      const [row] = getCases(await asUser.query(api.chatCaseData.queryCases, {}));
      expect((row!.deadlines as { what: string }[]).map((d) => d.what)).toEqual(["RFE response due"]);
      expect(JSON.stringify(row)).not.toMatch(/tps|I-765|I-821|assport|2025-06-1[78]/);
    });

    it("filters by searchText (across employer, position, beneficiary, notes)", async () => {
      const t = createTestContext();
      const asUser = await createAuthenticatedContext(t, "Test User");

      await asUser.run(async (ctx) => {
        await ctx.db.insert("cases", {
          ...createCaseData({
            employerName: "TechCorp Industries",
            positionTitle: "Backend Developer",
            beneficiaryIdentifier: "Jane Smith",
          }),
          userId: asUser.userId,
        });
        await ctx.db.insert("cases", {
          ...createCaseData({
            employerName: "Other Company",
            positionTitle: "Software Engineer",
            beneficiaryIdentifier: "John Doe",
            notes: [{ id: "n1", content: "Need TechCorp documents", createdAt: Date.now(), status: "pending" }],
          }),
          userId: asUser.userId,
        });
        await ctx.db.insert("cases", {
          ...createCaseData({
            employerName: "Unrelated Inc",
            positionTitle: "Manager",
            beneficiaryIdentifier: "Bob Wilson",
          }),
          userId: asUser.userId,
        });
      });

      // Search by employer
      const resultEmployer = await asUser.query(api.chatCaseData.queryCases, {
        searchText: "TechCorp",
      });
      expect(resultEmployer.count).toBe(2); // Found in employer name and notes

      // Search by beneficiary
      const resultBeneficiary = await asUser.query(api.chatCaseData.queryCases, {
        searchText: "Jane",
      });
      expect(resultBeneficiary.count).toBe(1);
      expect(getCases(resultBeneficiary)[0]!.beneficiaryIdentifier).toBe("Jane Smith");

      // Search by position
      const resultPosition = await asUser.query(api.chatCaseData.queryCases, {
        searchText: "Backend",
      });
      expect(resultPosition.count).toBe(1);
    });

    it("search ignores punctuation, finds case numbers without dashes, and needs every word", async () => {
      const t = createTestContext();
      const asUser = await createAuthenticatedContext(t, "Test User");
      await asUser.run(async (ctx) => {
        await ctx.db.insert("cases", {
          ...createCaseData({ employerName: "Brightline, INC.", positionTitle: "Senior DevOps Engineer" }),
          eta9089CaseNumber: "G-100-26282-123456",
          internalCaseNumber: "NV-0042",
          userId: asUser.userId,
        });
        await ctx.db.insert("cases", {
          ...createCaseData({ employerName: "Brightline Labs", positionTitle: "Data Analyst" }),
          userId: asUser.userId,
        });
        await ctx.db.insert("cases", {
          ...createCaseData({ employerName: "Other", positionTitle: "Engineer" }),
          notes: [{ id: "n9", content: "Brightline devops follow-up", createdAt: Date.now(), status: "deleted" }],
          userId: asUser.userId,
        });
      });
      const count = async (searchText: string) =>
        (await asUser.query(api.chatCaseData.queryCases, { searchText, countOnly: true })).count;

      expect(await count("brightline inc")).toBe(1);
      expect(await count("Brightline")).toBe(2);
      expect(await count("G-100-26282-123456")).toBe(1);
      expect(await count("G10026282123456")).toBe(1);
      expect(await count("26282 123456")).toBe(1);
      expect(await count("nv 0042")).toBe(1);
      expect(await count("brightline devops")).toBe(1);
      expect(await count("brightline marketing")).toBe(0);
    });

    it("never hands the employer's FEIN to the assistant", async () => {
      const t = createTestContext();
      const asUser = await createAuthenticatedContext(t, "Test User");
      await asUser.run(async (ctx) => {
        await ctx.db.insert("cases", {
          ...createCaseData({ employerName: "Fein Co" }),
          employerFein: "enc:secret",
          userId: asUser.userId,
        });
      });
      const all = await asUser.query(api.chatCaseData.queryCases, { returnAllFields: true });
      expect(getCases(all)[0]).not.toHaveProperty("employerFein");
      const asked = await asUser.query(api.chatCaseData.queryCases, { fields: ["employerFein", "employerName"] });
      expect(getCases(asked)[0]).not.toHaveProperty("employerFein");
    });

    it("tells who applied to the firm's assistant and never to the person whose job it was, whose days read as last days", async () => {
      for (const [jobTitle, told] of [["Immigration Attorney", true], [OWN_CASE_ROLE, false]] as const) {
        const t = createTestContext();
        const as = await createAuthenticatedContext(t, "Test User");
        await as.run(async (ctx) => {
          await ctx.db.insert("userProfiles", { ...buildDefaultProfile(as.userId), jobTitle });
          await ctx.db.insert("cases", { ...createCaseData({ pwdExpirationDate: getDaysFromNow(20) }), pwdDeterminationDate: getDaysFromNow(-100), recruitmentNotes: "Two applied", recruitmentSummaryCustom: "None was qualified", userId: as.userId });
        });
        const [all] = getCases(await as.query(api.chatCaseData.queryCases, { returnAllFields: true }));
        const [asked] = getCases(await as.query(api.chatCaseData.queryCases, { fields: [...EMPLOYER_KEPT_FIELDS] }));
        for (const c of [all, asked]) for (const field of EMPLOYER_KEPT_FIELDS) expect(field in c!).toBe(told);
        expect(JSON.stringify(all!.deadlines).includes("Last day the wage determination is valid")).toBe(!told);
      }
    });

    it("never hands an immigration court or its hearings to the assistant", async () => {
      const t = createTestContext();
      const asUser = await createAuthenticatedContext(t, "Test User");
      await asUser.run(async (ctx) => {
        await ctx.db.insert("cases", {
          ...createCaseData({ employerName: "Court Co" }),
          immigrationCourt: "miami-florida",
          courtHearings: [{ id: "hearing-1765000000000-a1", date: "2027-02-01", kind: "master" }],
          userId: asUser.userId,
        });
      });
      const all = getCases(await asUser.query(api.chatCaseData.queryCases, { returnAllFields: true }))[0];
      expect(all).toHaveProperty("employerName", "Court Co");
      expect(all).not.toHaveProperty("immigrationCourt");
      expect(all).not.toHaveProperty("courtHearings");
      const asked = getCases(
        await asUser.query(api.chatCaseData.queryCases, { fields: ["immigrationCourt", "courtHearings", "employerName"] }),
      )[0];
      expect(asked).not.toHaveProperty("immigrationCourt");
      expect(asked).not.toHaveProperty("courtHearings");
    });

    it("never hands an asylum case's details, the field office, the NVC case number or the citizenship to the assistant", async () => {
      const t = createTestContext();
      const asUser = await createAuthenticatedContext(t, "Test User");
      const PRIVATE = [
        "i589FilingDate",
        "i589ReceiptNumber",
        "asylumOffice",
        "asylumInterviewDate",
        "asylumDecisionDate",
        "asylumJudgeDecisionDate",
        "asylumRemandDate",
        "asylumOfficeOutcome",
        "noticeToAppearDate",
        "judgeOutcome",
        "visaRefusalDate",
        "visaRefusalGround",
        "petitionKind",
        "pwdRedeterminationAnsweredDate",
        "pwdRedeterminationOutcome",
        "supervisedNoticeDate",
        "i730ReceiptNumber",
        "i730FilingDate",
        "i730ApprovalDate",
        "i730DenialDate",
        "asylumBiometricsDate",
        "i130InterviewDate",
        "i907ReceiptNumber",
        "courtHearings",
        "i485FieldOffice",
        "nvcCaseNumber",
        "citizenshipCountry",
        "premiumStartDate",
      ];
      await asUser.run(async (ctx) => {
        await ctx.db.insert("cases", {
          ...createCaseData({ employerName: "Road" }),
          caseBasis: "asylum",
          i589FilingDate: "2026-03-01",
          i589ReceiptNumber: "ZLA0000000000",
          asylumOffice: "newark",
          asylumInterviewDate: "2026-12-16",
          asylumDecisionDate: "2026-12-20",
          asylumJudgeDecisionDate: "2026-12-21",
          asylumRemandDate: "2026-12-22",
          asylumOfficeOutcome: "referred",
          noticeToAppearDate: "2026-12-20",
          judgeOutcome: "removal",
          visaRefusalDate: "2026-12-19",
          visaRefusalGround: "criminal",
          petitionKind: "eb4-juvenile",
          pwdRedeterminationAnsweredDate: "2026-12-10",
          pwdRedeterminationOutcome: "affirmed",
          supervisedNoticeDate: "2026-12-11",
          i730ReceiptNumber: "IOE0000000078",
          i730FilingDate: "2026-12-16",
          i730ApprovalDate: "2026-12-17",
          i730DenialDate: "2026-12-18",
          asylumBiometricsDate: "2026-12-19",
          i130InterviewDate: "2026-12-20",
          i907ReceiptNumber: "IOE0000000079",
          courtHearings: [{ id: "hearing-1-a", date: "2026-12-19", kind: "master", adjournment: "8A-venue" }],
          i485FieldOffice: "NYC",
          nvcCaseNumber: "MBA2026123456",
          citizenshipCountry: "IR",
          premiumStartDate: "2026-11-23",
          // The receipt check repeats the receipt under its field's name.
          receiptChecks: { i589ReceiptNumber: { receipt: "ZLA0000000000", checkedAt: 1, form: "I-589", status: "Case Was Received" } },
          rfeEntries: [{ id: "r1", form: "I-765", title: "ZLA request", receivedDate: "2026-12-01", responseDueDate: "2027-02-23", createdAt: 1 }],
          userId: asUser.userId,
        });
      });
      const all = getCases(await asUser.query(api.chatCaseData.queryCases, { returnAllFields: true }))[0];
      expect(all).toHaveProperty("employerName", "Road");
      for (const f of [...PRIVATE, "caseBasis"]) expect(all).not.toHaveProperty(f);
      expect(JSON.stringify(all)).not.toContain("ZLA");
      const asked = getCases(await asUser.query(api.chatCaseData.queryCases, { fields: [...PRIVATE, "receiptChecks", "rfeEntries", "caseBasis", "employerName"] }))[0];
      expect(JSON.stringify(asked)).not.toContain("ZLA");
      for (const f of [...PRIVATE, "caseBasis"]) expect(asked).not.toHaveProperty(f);
      // A request for evidence keeps its dates and loses the form and the words, which name the kind.
      for (const read of [all, asked]) {
        expect((read as { rfeEntries: unknown[] }).rfeEntries).toEqual([{ id: "r1", receivedDate: "2026-12-01", responseDueDate: "2027-02-23", createdAt: 1 }]);
      }
    });

    it("multiple filters combine correctly", async () => {
      const t = createTestContext();
      const asUser = await createAuthenticatedContext(t, "Test User");

      await asUser.run(async (ctx) => {
        // Matches both filters
        await ctx.db.insert("cases", {
          ...createCaseData({
            employerName: "Target Company",
            caseStatus: "recruitment",
            progressStatus: "working",
          }),
          userId: asUser.userId,
        });
        // Matches caseStatus only
        await ctx.db.insert("cases", {
          ...createCaseData({
            employerName: "Other Recruitment",
            caseStatus: "recruitment",
            progressStatus: "filed",
          }),
          userId: asUser.userId,
        });
        // Matches progressStatus only
        await ctx.db.insert("cases", {
          ...createCaseData({
            employerName: "Working PWD",
            caseStatus: "pwd",
            progressStatus: "working",
          }),
          userId: asUser.userId,
        });
      });

      const result = await asUser.query(api.chatCaseData.queryCases, {
        caseStatus: "recruitment",
        progressStatus: "working",
      });

      expect(result.count).toBe(1);
      expect(getCases(result)[0]!.employerName).toBe("Target Company");
    });
  });

  // ============================================================================
  // AGGREGATION TESTS
  // ============================================================================

  describe("aggregation", () => {
    it("countOnly mode returns only count", async () => {
      const t = createTestContext();
      const asUser = await createAuthenticatedContext(t, "Test User");

      await asUser.run(async (ctx) => {
        await ctx.db.insert("cases", {
          ...createCaseData({ employerName: "Company A" }),
          userId: asUser.userId,
        });
        await ctx.db.insert("cases", {
          ...createCaseData({ employerName: "Company B" }),
          userId: asUser.userId,
        });
      });

      const result = await asUser.query(api.chatCaseData.queryCases, {
        countOnly: true,
      });

      expect(result.count).toBe(2);
      expect(result).not.toHaveProperty("cases");
    });

    it("limit parameter works", async () => {
      const t = createTestContext();
      const asUser = await createAuthenticatedContext(t, "Test User");

      await asUser.run(async (ctx) => {
        for (let i = 0; i < 10; i++) {
          await ctx.db.insert("cases", {
            ...createCaseData({ employerName: `Company ${i}` }),
            userId: asUser.userId,
          });
        }
      });

      const result = await asUser.query(api.chatCaseData.queryCases, {
        limit: 5,
      });

      expect(getCases(result).length).toBe(5);
      expect(result.count).toBe(10); // Total count includes all matching
    });
  });

  // ============================================================================
  // PROJECTION TESTS
  // ============================================================================

  describe("projection", () => {
    it("fields projection works correctly", async () => {
      const t = createTestContext();
      const asUser = await createAuthenticatedContext(t, "Test User");

      await asUser.run(async (ctx) => {
        await ctx.db.insert("cases", {
          ...createCaseData({
            employerName: "Test Company",
            caseStatus: "recruitment",
            progressStatus: "working",
          }),
          userId: asUser.userId,
        });
      });

      const result = await asUser.query(api.chatCaseData.queryCases, {
        fields: ["employerName", "caseStatus", "i485FilingDate", "i485FieldOffice", "caseBasis", ...LATER_DECISION_FIELDS],
      });

      // An empty field is named. One held back on some cases never is, on any: "not saved" here would tell an asylum
      // case apart from this one.
      expect((getCases(result)[0] as { notSavedYet?: string[] }).notSavedYet).toEqual(["i485FilingDate"]);

      expect(getCases(result)[0]!).toHaveProperty("_id");
      expect(getCases(result)[0]!).toHaveProperty("employerName");
      expect(getCases(result)[0]!).toHaveProperty("caseStatus");
      expect(getCases(result)[0]!).not.toHaveProperty("progressStatus");
      expect(getCases(result)[0]!).not.toHaveProperty("positionTitle");
    });

    it("names a filing whose day isn't saved, whichever fields were asked for, and never its number", async () => {
      const t = createTestContext();
      const asUser = await createAuthenticatedContext(t, "Test User");
      await asUser.run(async (ctx) => {
        await ctx.db.insert("cases", { ...createCaseData({ employerName: "Test Company", caseStatus: "i140", progressStatus: "filed" }), i140ReceiptNumber: "IOE0000000011", userId: asUser.userId });
      });
      for (const fields of [undefined, ["i140FilingDate"]]) {
        const [row] = getCases(await asUser.query(api.chatCaseData.queryCases, fields ? { fields } : {}));
        expect((row as Record<string, unknown>).filedWithoutDay).toContain("I-140");
        expect(JSON.stringify(row)).not.toContain("IOE0000000011");
      }
    });

    it("says why an ETA 9089 can't be filed, so the answer never calls the case ready", async () => {
      const t = createTestContext();
      const asUser = await createAuthenticatedContext(t, "Test User");
      const steps = {
        jobOrderStartDate: "2025-03-03",
        jobOrderEndDate: "2025-04-04",
        sundayAdFirstDate: "2025-03-09",
        sundayAdSecondDate: "2025-03-16",
        noticeOfFilingStartDate: "2025-03-03",
        noticeOfFilingEndDate: "2025-03-17",
      };
      await asUser.run(async (ctx) => {
        const add = (employerName: string, extra: object) =>
          ctx.db.insert("cases", { ...createCaseData({ employerName, caseStatus: "eta9089", progressStatus: "working" }), ...steps, ...extra, userId: asUser.userId });
        await add("Begun late", { pwdDeterminationDate: "2024-09-10", pwdExpirationDate: "2025-01-31" });
        await add("Begun in time", { pwdDeterminationDate: "2025-02-10", pwdExpirationDate: "2025-06-10" });
        await add("Closed", { pwdDeterminationDate: "2024-09-10", pwdExpirationDate: "2025-01-31", caseStatus: "closed" });
      });
      const rows = getCases(await asUser.query(api.chatCaseData.queryCases, { fields: ["employerName"] })) as unknown as Array<{ employerName: string; cantFileEta9089?: string }>;
      expect(Object.fromEntries(rows.map((r) => [r.employerName, r.cantFileEta9089]))).toEqual({
        "Begun late":
          "The wage determination expired Jan 31, 2025, before recruitment began on Mar 3, 2025, so the ETA 9089 can't be filed on that determination. The case needs a new wage determination, and new recruitment unless the ETA 9089 is filed by Aug 30, 2025.",
        "Begun in time": undefined,
        Closed: undefined,
      });
    });

    it("returnAllFields returns all fields", async () => {
      const t = createTestContext();
      const asUser = await createAuthenticatedContext(t, "Test User");

      await asUser.run(async (ctx) => {
        await ctx.db.insert("cases", {
          ...createCaseData({
            employerName: "Test Company",
            caseStatus: "recruitment",
          }),
          userId: asUser.userId,
        });
      });

      const result = await asUser.query(api.chatCaseData.queryCases, {
        returnAllFields: true,
      });

      const caseDoc = getCases(result)[0]!;
      expect(caseDoc).toHaveProperty("_id");
      expect(caseDoc).toHaveProperty("employerName");
      expect(caseDoc).toHaveProperty("caseStatus");
      expect(caseDoc).toHaveProperty("progressStatus");
      expect(caseDoc).toHaveProperty("positionTitle");
      expect(caseDoc).toHaveProperty("createdAt");
      // Should NOT include userId (private field)
      expect(caseDoc).not.toHaveProperty("userId");
    });
  });
});
