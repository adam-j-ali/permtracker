import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createTestContext } from "../../test-utils/convex";
import { api } from "../_generated/api";
import { POLICY_CONSENT_VERSION } from "../lib/policyConsent";
import { buildDefaultProfile } from "../lib/userDefaults";

// requireAdmin() reads ADMIN_EMAIL from process.env at call time. Pin it so
// the admin-path test asserts the real authorization flow instead of silently
// no-opping where ADMIN_EMAIL is unset (e.g. CI).
const TEST_ADMIN_EMAIL = "admin@signals-test.com";

describe("adminSignals.getSignals", () => {
  beforeEach(() => {
    vi.stubEnv("ADMIN_EMAIL", TEST_ADMIN_EMAIL);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("refuses everyone who is not the admin", async () => {
    const t = createTestContext();
    const userId = await t.run(async (ctx) =>
      ctx.db.insert("users", { email: "stranger@example.com" }),
    );
    const auth = t.withIdentity({
      subject: userId,
      email: "stranger@example.com",
    });
    await expect(auth.query(api.adminSignals.getSignals, {})).rejects.toThrow(
      /Admin access required/,
    );
    const paginationOpts = { numItems: 10, cursor: null };
    await expect(auth.query(api.adminSignals.getCaseAdditions, { paginationOpts })).rejects.toThrow(/Admin access required/);
    await expect(auth.query(api.adminSignals.getSignups, { paginationOpts })).rejects.toThrow(/Admin access required/);
    await expect(auth.query(api.adminSignals.getSubscriptions, { list: "caseAlerts", paginationOpts })).rejects.toThrow(/Admin access required/);
  });

  it("counts the accounts on the current policy, by signing up or by accepting, and holds no address there", async () => {
    const t = createTestContext();
    const adminId = await t.run(async (ctx) => {
      const id = await ctx.db.insert("users", { email: TEST_ADMIN_EMAIL }); // never asked: still on the first version
      const now = Date.now();
      await ctx.db.insert("users", { email: "new@example.com", policyAcceptedVersion: POLICY_CONSENT_VERSION, policyAcceptedAt: now });
      await ctx.db.insert("users", { email: "asked@example.com", policyAcceptedVersion: POLICY_CONSENT_VERSION, policyAcceptedAt: now + 3_600_000 });
      await ctx.db.insert("users", { email: "gone@example.com", policyAcceptedVersion: POLICY_CONSENT_VERSION, deletedAt: now });
      return id;
    });
    const auth = t.withIdentity({ subject: adminId, email: TEST_ADMIN_EMAIL });
    const { policy } = await auth.query(api.adminSignals.getSignals, {});
    expect(policy).toEqual({ version: POLICY_CONSENT_VERSION, accounts: 3, accepted: 2, acceptedWhenAsked: 1, partial: false });
  });

  it("shapes signups, subscriptions and case additions for the panel", async () => {
    const t = createTestContext();
    const adminId = await t.run(async (ctx) =>
      ctx.db.insert("users", { email: TEST_ADMIN_EMAIL }),
    );
    const memberId = await t.run(async (ctx) =>
      ctx.db.insert("users", { email: "member@example.com" }),
    );
    const now = Date.now();
    await t.run(async (ctx) => {
      await ctx.db.insert("caseStatusAlerts", {
        email: "sub@example.com",
        caseNumber: "G-100-25324-425560",
        createdAt: now,
        confirmedAt: now,
        lastSeenStatus: "ANALYST REVIEW",
      });
      await ctx.db.insert("dolQueueAlerts", {
        email: "sub@example.com",
        filingMonth: "2025-11",
        queue: "pwd-oews",
        createdAt: now,
      });
      await ctx.db.insert("newsSubscribers", {
        email: "sub@example.com",
        createdAt: now,
        unsubscribedAt: now,
      });
      // The cases table carries the whole case-management shape; only the
      // fields this panel reads are interesting, the rest are the minimal
      // valid skeleton (mirrors chatCaseData.test.ts's factory).
      await ctx.db.insert("cases", {
        userId: memberId,
        employerName: "ACME Robotics",
        positionTitle: "Engineer",
        caseNumber: "G-100-26100-111111",
        caseStatus: "pwd",
        progressStatus: "working",
        rfiEntries: [],
        rfeEntries: [],
        notes: [],
        isProfessionalOccupation: false,
        isFavorite: false,
        priorityLevel: "normal",
        tags: [],
        calendarSyncEnabled: true,
        documents: [],
        recruitmentApplicantsCount: 0,
        additionalRecruitmentMethods: [],
        createdAt: now,
        updatedAt: now,
      });
    });

    const auth = t.withIdentity({ subject: adminId, email: TEST_ADMIN_EMAIL });
    const s = await auth.query(api.adminSignals.getSignals, {});

    expect(s.totals.users).toBe(2);

    const paginationOpts = { numItems: 10, cursor: null };
    const list = async (name: "caseAlerts" | "queueAlerts" | "news") => (await auth.query(api.adminSignals.getSubscriptions, { list: name, paginationOpts })).page;
    const caseAlerts = await list("caseAlerts");
    expect(caseAlerts).toHaveLength(1);
    expect(caseAlerts[0]).toMatchObject({
      subject: "G-100-25324-425560",
      status: "confirmed",
      // The subscription's own clock, so the panel can say how long after
      // signing up an alert reached its reader.
      confirmedAt: now,
      unsubscribedAt: null,
      lastSeen: "ANALYST REVIEW",
      alertCount: null,
    });
    // A pending (unconfirmed) row must SAY pending - an admin reading
    // "1 subscriber" for a typo'd address that never confirmed would be
    // reading a number that is not true.
    expect((await list("queueAlerts"))[0]).toMatchObject({
      subject: "Wage requests (OEWS), November 2025",
      status: "pending",
    });
    expect((await list("news"))[0]).toMatchObject({ status: "unsubscribed", unsubscribedAt: now });

    const cases = await auth.query(api.adminSignals.getCaseAdditions, { paginationOpts });
    expect(cases.page[0]).toMatchObject({
      email: "member@example.com",
      employerName: "ACME Robotics",
      caseNumber: "G-100-26100-111111",
      number: "G-100-26100-111111",
      numberLabel: "DOL case",
      kind: "Green card through a job",
      missing: null,
    });
  });

  it("hands every list over whole, a page at a time, deleted accounts left out", async () => {
    // Arrange: more rows than one page holds, on both kinds of list
    const t = createTestContext();
    const adminId = await t.run(async (ctx) => {
      const id = await ctx.db.insert("users", { email: TEST_ADMIN_EMAIL });
      await ctx.db.insert("users", { email: "gone@example.com", deletedAt: Date.now() });
      for (let i = 0; i < 5; i++) {
        await ctx.db.insert("users", { email: `member${i}@example.com` });
        await ctx.db.insert("caseStatusAlerts", { email: `sub${i}@example.com`, caseNumber: `G-100-25324-00000${i}`, createdAt: Date.now() });
      }
      return id;
    });
    const auth = t.withIdentity({ subject: adminId, email: TEST_ADMIN_EMAIL });
    const whole = async (read: (cursor: string | null) => Promise<{ page: { email: string }[]; isDone: boolean; continueCursor: string }>) => {
      const emails: string[] = [];
      for (let cursor: string | null = null, done = false; !done; ) {
        const got = await read(cursor);
        emails.push(...got.page.map((r) => r.email));
        [cursor, done] = [got.continueCursor, got.isDone];
      }
      return emails;
    };
    // Act
    const signups = await whole((cursor) => auth.query(api.adminSignals.getSignups, { paginationOpts: { numItems: 2, cursor } }));
    const subs = await whole((cursor) => auth.query(api.adminSignals.getSubscriptions, { list: "caseAlerts", paginationOpts: { numItems: 2, cursor } }));
    // Assert
    expect(signups).toEqual([...[4, 3, 2, 1, 0].map((i) => `member${i}@example.com`), TEST_ADMIN_EMAIL]);
    expect(subs).toEqual([4, 3, 2, 1, 0].map((i) => `sub${i}@example.com`));
  });

  it("shows every kind of case as what it is, and leaves the sample out", async () => {
    // Arrange: a waiting-side person's road started from an I-140 receipt, a dates-only road, an H-1B and the sample
    const t = createTestContext();
    const adminId = await t.run(async (ctx) => ctx.db.insert("users", { email: TEST_ADMIN_EMAIL }));
    const now = Date.now();
    const base = {
      employerName: "", positionTitle: "", caseStatus: "pwd" as const, progressStatus: "working" as const, rfiEntries: [], rfeEntries: [],
      notes: [], isProfessionalOccupation: false, isFavorite: false, priorityLevel: "normal" as const, tags: [], calendarSyncEnabled: false,
      documents: [], recruitmentApplicantsCount: 0, additionalRecruitmentMethods: [], createdAt: now, updatedAt: now,
    };
    await t.run(async (ctx) => {
      const waiting = await ctx.db.insert("users", { email: "waiting@example.com" });
      await ctx.db.insert("userProfiles", { ...buildDefaultProfile(waiting), jobTitle: "Waiting on my own case" });
      await ctx.db.insert("cases", { ...base, userId: waiting, isSample: true, employerName: "Sample Co" } as never);
      await ctx.db.insert("cases", { ...base, userId: waiting, ownVisa: true, caseType: "h1b", lcaCaseNumber: "I-200-26100-000001" } as never);
      await ctx.db.insert("cases", { ...base, userId: waiting, ownRoad: true, i140FilingDate: "2026-03-02" } as never);
      await ctx.db.insert("cases", { ...base, userId: waiting, ownCase: true, i140ReceiptNumber: "IOE0000000001" } as never);
    });
    // Act
    const read = await t
      .withIdentity({ subject: adminId, email: TEST_ADMIN_EMAIL })
      .query(api.adminSignals.getCaseAdditions, { paginationOpts: { numItems: 10, cursor: null } });
    // Assert
    const rows = read.page.filter((c) => c.email === "waiting@example.com");
    expect(rows).toHaveLength(3);
    expect(rows.some((r) => r.employerName === "Sample Co")).toBe(false);
    expect(rows[0]).toMatchObject({ side: "waiting", number: "IOE0000000001", numberLabel: "I-140 receipt", own: "another of their own" });
    expect(rows[1]).toMatchObject({ number: null, missing: "no number yet, dates only", own: "their own" });
    expect(rows[2]).toMatchObject({ kind: "H-1B", number: "I-200-26100-000001", numberLabel: "LCA", own: "their own visa" });
  });
});
