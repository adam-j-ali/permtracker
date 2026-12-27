/**
 * A case a firm shares, in the client's own calendar, search and Monday email (SHARED_DATES_OPEN): the account that
 * accepted it and no other, only while the link stands, only what the shared page shows, and nothing while it's off.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { api, internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import { createAuthenticatedContext } from "../../test-utils/convex";
import { settleScheduled, trackedTestContext } from "../../test-utils/convexSettle";
import { OWN_CASE_ROLE } from "../lib/audience";
import { CLIENT_CASE_FIELDS, CLIENT_READ_WITHOUT_WORDS } from "../lib/clientCaseLinks";
import { buildDefaultProfile } from "../lib/userDefaults";

const mail = vi.hoisted(() => ({ sent: [] as { to: unknown; subject: string; html?: string; text?: string }[] }));
vi.mock("resend", () => ({
  Resend: class {
    emails = {
      send: async (m: { to: unknown; subject: string; html?: string; text?: string }) => {
        mail.sent.push(m);
        return { data: { id: `sent-${mail.sent.length}` }, error: null, headers: null };
      },
    };
  },
}));
vi.mock("../lib/publicMirror", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../lib/publicMirror")>()),
  one: async () => null,
  rows: async () => [],
}));

const MONDAY = Date.parse("2026-12-14T15:00:00Z");
beforeEach(() => {
  mail.sent = [];
  vi.useFakeTimers();
  vi.setSystemTime(MONDAY);
  vi.stubEnv("AUTH_RESEND_KEY", "re_test_key");
  vi.stubEnv("UNSUBSCRIBE_SECRET", "test-secret-for-shared-dates");
  vi.stubEnv("EMAIL_DAILY_LIMIT", "1600");
  vi.stubEnv("SHARED_DATES_OPEN", "on");
});
afterEach(async () => {
  await settleScheduled();
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

/** The firm's own words and facts, none of which its client's page shows. */
const PRIVATE = ["BENEFICIARY-PRIVATE", "FIRM-REF-PRIVATE", "NOTE-PRIVATE", "TAG-PRIVATE", "RFI-NOTE-PRIVATE", "NICKNAME-PRIVATE", "INDIA", "\"IN\""];

const firmCase = (userId: Id<"users">, over: Record<string, unknown> = {}) =>
  ({
    userId,
    employerName: "ACME Robotics",
    positionTitle: "Robotics Engineer",
    ownTitle: undefined,
    caseName: undefined,
    internalCaseNumber: "FIRM-REF-PRIVATE",
    beneficiaryIdentifier: "BENEFICIARY-PRIVATE",
    caseStatus: "eta9089",
    progressStatus: "filed",
    eta9089FilingDate: "2026-12-10",
    countryOfBirth: "IN",
    rfiEntries: [{ id: "r1", title: "t", notes: "RFI-NOTE-PRIVATE", receivedDate: "2026-12-11", responseDueDate: "2027-01-10", createdAt: 1 }],
    rfeEntries: [],
    notes: [{ id: "n1", content: "NOTE-PRIVATE", createdAt: 1, status: "pending" }],
    tags: ["TAG-PRIVATE"],
    isProfessionalOccupation: false,
    isFavorite: false,
    priorityLevel: "normal",
    calendarSyncEnabled: false,
    documents: [],
    recruitmentApplicantsCount: 0,
    additionalRecruitmentMethods: [],
    createdAt: 1,
    updatedAt: MONDAY,
    ...over,
  }) as never;

type T = ReturnType<typeof trackedTestContext>;

const link = (t: T, ownerId: Id<"users">, caseId: Id<"cases">, clientId: Id<"users"> | undefined, over: Partial<Doc<"clientCaseLinks">> = {}) =>
  t.run((ctx) =>
    ctx.db.insert("clientCaseLinks", {
      ownerId, caseId, clientId, sharedBy: "Jordan Lee", status: "accepted", invitedAt: 1, lastSentAt: 1, sentCount: 1,
      acceptedAt: 2, expiresAt: MONDAY * 2, ...over,
    } as never),
  );

async function setup(over: Record<string, unknown> = {}) {
  const t = trackedTestContext();
  const firm = await createAuthenticatedContext(t, "Jordan Lee");
  const client = await createAuthenticatedContext(t, "Sam Client");
  const other = await createAuthenticatedContext(t, "Someone Else");
  const caseId = await t.run((ctx) => ctx.db.insert("cases", firmCase(firm.userId, over)));
  return { t, firm, client, other, caseId };
}

/** The client's account as a waiting one with the Monday email on, its address confirmed. */
async function takesMonday(t: T, userId: Id<"users">, waiting = true) {
  await t.run(async (ctx) => {
    const email = (await ctx.db.get("users", userId))!.email!;
    await ctx.db.insert("authAccounts", { userId, provider: "password", providerAccountId: email, emailVerified: email });
    const held = await ctx.db.query("userProfiles").withIndex("by_user_id", (q) => q.eq("userId", userId)).first();
    const on = { emailNotificationsEnabled: true, emailWeeklyDigest: true, jobTitle: waiting ? OWN_CASE_ROLE : "Attorney" };
    if (held) await ctx.db.patch("userProfiles", held._id, on as never);
    else await ctx.db.insert("userProfiles", { ...buildDefaultProfile(userId, { fullName: "Sam Client" }), ...on } as never);
  });
}

type Road = { title: string; from?: string; href: string; step: string | null; notes?: string[]; moves: string[] };
const scheduled = (t: T) =>
  t.run(async (ctx) =>
    (await ctx.db.system.query("_scheduled_functions").collect())
      .filter((job) => job.name.includes("sendWeeklyDigestEmail"))
      .map((job) => job.args[0] as { sharedFor?: string; digestContent: { roads?: Road[]; shared?: Road[] } }),
  );

/** Send what the Monday run scheduled, with the arguments it scheduled it with. */
async function sendScheduled(t: T) {
  for (const args of await scheduled(t)) await t.action(internal.notificationActions.sendWeeklyDigestEmail, args as never);
}

describe("the shared cases an account's calendar and search read", () => {
  it("gives the account that accepted it the shared page's fields and nothing else of the firm's", async () => {
    const { t, firm, client, other, caseId } = await setup();
    const linkId = await link(t, firm.userId, caseId, client.userId);
    const got = await client.query(api.clientCaseLinks.sharedDates, {});
    expect(got).toHaveLength(1);
    expect(got[0]).toMatchObject({ linkId, title: "ACME Robotics", sharedBy: "Jordan Lee", case: { eta9089FilingDate: "2026-12-10" } });
    const allowed = new Set<string>([...CLIENT_CASE_FIELDS, ...CLIENT_READ_WITHOUT_WORDS]);
    expect(Object.keys(got[0]!.case).filter((f) => !allowed.has(f))).toEqual([]);
    const said = JSON.stringify(got);
    for (const secret of [...PRIVATE, String(caseId), String(firm.userId)]) expect(said.toUpperCase(), secret).not.toContain(secret.toUpperCase());

    expect(await other.query(api.clientCaseLinks.sharedDates, {})).toEqual([]);
    expect(await firm.query(api.clientCaseLinks.sharedDates, {})).toEqual([]);
    expect(await t.query(api.clientCaseLinks.sharedDates, {})).toEqual([]);
  });

  it("gives nothing while the switch is off", async () => {
    const { t, firm, client, caseId } = await setup();
    await link(t, firm.userId, caseId, client.userId);
    vi.stubEnv("SHARED_DATES_OPEN", "");
    expect(await client.query(api.clientCaseLinks.sharedDates, {})).toEqual([]);
    expect(await t.query(internal.clientCaseLinks.sharedPagesOf, { userId: client.userId })).toEqual([]);
  });

  it.each([
    ["an invitation not yet accepted", { status: "invited" as const }, {}],
    ["a link that ended", { status: "ended" as const, endedAt: 3 }, {}],
    ["a case a person shared of their own", { ownShare: true as const }, {}],
    ["a deleted case", {}, { deletedAt: 5 }],
    ["a work visa case, whose dates the shared page can't show", {}, { caseType: "h1b" }],
    ["a case made an asylum case since", {}, { caseBasis: "asylum" }],
    ["a case made a TPS case since", {}, { caseBasis: "tps" }],
  ])("leaves out %s", async (_what, row, over) => {
    const { t, firm, client, caseId } = await setup(over);
    await link(t, firm.userId, caseId, client.userId, row);
    expect(await client.query(api.clientCaseLinks.sharedDates, {})).toEqual([]);
  });
});

describe("the Monday email of someone a firm shares a case with", () => {
  it("goes to a client whose only case is the shared one, naming the firm and opening the shared page", async () => {
    const { t, firm, client, caseId } = await setup();
    const linkId = await link(t, firm.userId, caseId, client.userId);
    await takesMonday(t, client.userId);
    await t.action(internal.scheduledJobs.sendWeeklyDigest, {});
    const [job] = await scheduled(t);
    expect(job!.sharedFor).toBe(client.userId);
    expect(job!.digestContent.roads).toEqual([
      expect.objectContaining({ title: "ACME Robotics", from: "Shared by Jordan Lee.", href: `/cases/shared/${linkId}` }),
    ]);
    const said = JSON.stringify(job);
    for (const secret of [...PRIVATE, String(caseId)]) expect(said.toUpperCase(), secret).not.toContain(secret.toUpperCase());
    await sendScheduled(t);
    expect(mail.sent).toHaveLength(1);
    expect(mail.sent[0]!.html).toContain("Shared by Jordan Lee.");
    expect(mail.sent[0]!.html).toContain(`/cases/shared/${linkId}`);
  });

  it("names an interview coming up, and never dates an I-485 it can't read the visa bulletin for", async () => {
    const { t, firm, client, caseId } = await setup({
      caseStatus: "i485", eta9089CertificationDate: "2026-01-05", i140FilingDate: "2026-02-01", i140ApprovalDate: "2026-03-01",
      i485FilingDate: "2026-05-01", i485InterviewDate: "2026-12-22", rfiEntries: [], i140Category: "EB-2",
    });
    await link(t, firm.userId, caseId, client.userId);
    await takesMonday(t, client.userId);
    await t.action(internal.scheduledJobs.sendWeeklyDigest, {});
    const [job] = await scheduled(t);
    expect(job!.digestContent.roads![0]!.notes).toEqual(["Coming up: I-485 interview, Tuesday, December 22."]);
  });

  it("doesn't go when the link ended before it was sent", async () => {
    const { t, firm, client, caseId } = await setup();
    const linkId = await link(t, firm.userId, caseId, client.userId);
    await takesMonday(t, client.userId);
    await t.action(internal.scheduledJobs.sendWeeklyDigest, {});
    expect(await scheduled(t)).toHaveLength(1);
    await t.run((ctx) => ctx.db.patch("clientCaseLinks", linkId, { status: "ended", endedAt: MONDAY }));
    await sendScheduled(t);
    expect(mail.sent).toEqual([]);
  });

  it("isn't sent for a shared case while the switch is off", async () => {
    const { t, firm, client, caseId } = await setup();
    await link(t, firm.userId, caseId, client.userId);
    await takesMonday(t, client.userId);
    vi.stubEnv("SHARED_DATES_OPEN", "");
    await t.action(internal.scheduledJobs.sendWeeklyDigest, {});
    expect(await scheduled(t)).toEqual([]);
  });

  it("keeps a manager's own summary and puts the shared case in a part of its own", async () => {
    const { t, firm, client, caseId } = await setup();
    await link(t, firm.userId, caseId, client.userId);
    await takesMonday(t, client.userId, false);
    await t.run((ctx) => ctx.db.insert("cases", firmCase(client.userId, { employerName: "Own Client Inc" })));
    await t.action(internal.scheduledJobs.sendWeeklyDigest, {});
    const [job] = await scheduled(t);
    expect(job!.digestContent.roads).toBeUndefined();
    expect(job!.digestContent.shared!.map((r) => r.title)).toEqual(["ACME Robotics"]);
  });
});
