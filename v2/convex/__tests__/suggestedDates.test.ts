/**
 * A client suggests a date that's missing from the case their firm shares with them: only the client suggests, only the
 * firm adds, the case's own rules decide whether it can, a step and a date are all that crosses, and the firm is told
 * once in the app and emailed once a day at most.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createAuthenticatedContext } from "../../test-utils/convex";
import { settleScheduled, trackedTestContext } from "../../test-utils/convexSettle";
import { api, internal } from "../_generated/api";
import type { Doc } from "../_generated/dataModel";
import { CLIENT_CASE_FIELDS, whatInviterSees } from "../lib/clientCaseLinks";
import { SUGGESTED_DATE_FIELDS } from "../lib/suggestedDateFields";
import { suggestedDateProblem } from "../lib/suggestedDates";
import { buildDefaultProfile } from "../lib/userDefaults";
import { SUGGESTION_NOTICE } from "../lib/clientCaseLinkStore";

let sent: { to: string[]; subject: string; html: string }[] = [];
beforeEach(() => {
  sent = [];
  vi.useFakeTimers({ now: new Date("2026-12-26T18:00:00Z"), toFake: ["Date", "setTimeout", "clearTimeout"] });
  vi.stubEnv("CLIENT_SUGGESTS_OPEN", "on");
  vi.stubEnv("AUTH_RESEND_KEY", "re_test_key");
  vi.stubEnv("UNSUBSCRIBE_SECRET", "test-secret-for-suggested-dates");
  vi.stubGlobal("fetch", vi.fn(async (_url: unknown, init?: { body?: string }) => {
    sent.push(JSON.parse(init?.body ?? "{}"));
    return Response.json({ id: `sent-${sent.length}` });
  }));
});
afterEach(async () => {
  vi.useRealTimers();
  await settleScheduled();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

async function setup(over: Partial<Doc<"cases">> = {}, link: Partial<Doc<"clientCaseLinks">> = {}) {
  const t = trackedTestContext();
  const firm = await createAuthenticatedContext(t, "Jordan Lee");
  const client = await createAuthenticatedContext(t, "Sam Client");
  const second = await createAuthenticatedContext(t, "Second Client");
  const { caseId, linkId, secondLink } = await t.run(async (ctx) => {
    const email = (await ctx.db.get(firm.userId))!.email!;
    await ctx.db.insert("authAccounts", { userId: firm.userId, provider: "password", providerAccountId: email, emailVerified: email });
    const caseId = await ctx.db.insert("cases", {
      userId: firm.userId, employerName: "ACME Robotics", beneficiaryIdentifier: "WORKER-PRIVATE", positionTitle: "Robotics Engineer",
      caseStatus: "i485", progressStatus: "filed", ebCategory: "EB-1A", greenCardPath: "adjustment",
      i140FilingDate: "2026-01-05", i140ApprovalDate: "2026-02-10", i485FilingDate: "2026-08-03",
      rfiEntries: [], rfeEntries: [], isProfessionalOccupation: true, isFavorite: false, priorityLevel: "normal", tags: [],
      calendarSyncEnabled: false, documents: [], additionalRecruitmentMethods: [], recruitmentApplicantsCount: 0, createdAt: 1, updatedAt: 1, ...over,
    } as never);
    const accepted = (clientId: typeof client.userId, address: string) => ({
      ownerId: firm.userId, caseId, email: address, sharedBy: "Jordan Lee", status: "accepted" as const, invitedAt: 1, lastSentAt: 1, sentCount: 1, expiresAt: 1, clientId, acceptedAt: 1, ...link,
    });
    return {
      caseId,
      linkId: await ctx.db.insert("clientCaseLinks", accepted(client.userId, "client@example.com")),
      secondLink: await ctx.db.insert("clientCaseLinks", accepted(second.userId, "second@example.com")),
    };
  });
  const suggest = (field: "i485BiometricsDate" | "i485ApprovalDate" | "i485ReceiptDate" | "i485InterviewDate", date: string) =>
    client.mutation(api.suggestedDates.suggest, { linkId, field, date });
  const answer = (field: "i485BiometricsDate" | "i485ApprovalDate" | "i485ReceiptDate", date: string, add: boolean) =>
    firm.mutation(api.suggestedDates.answer, { linkId, field, date, add });
  return {
    t, firm, client, second, caseId, linkId, secondLink, suggest, answer,
    forFirm: () => firm.query(api.suggestedDates.forFirm, { caseId }),
    forClient: () => client.query(api.suggestedDates.forClient, { linkId }),
    theCase: () => t.run(async (ctx) => (await ctx.db.get(caseId))!),
    row: () => t.run(async (ctx) => (await ctx.db.get(linkId))!),
    notices: () => t.run(async (ctx) => (await ctx.db.query("notifications").collect()).filter((n) => n.title === SUGGESTION_NOTICE)),
    // A firm's own profile: status emails are off by default, and this email has its own switch.
    profile: (over: Partial<Doc<"userProfiles">> = {}) => t.run((ctx) => ctx.db.insert("userProfiles", { ...buildDefaultProfile(firm.userId), emailStatusUpdates: false, ...over })),
    email: () => t.action(internal.notificationActions.sendSuggestedDatesEmail, { linkId }),
  };
}

describe("what a client may suggest", () => {
  it("offers the steps on the case's road that have no date, never the firm's own filings or a denial", async () => {
    const s = await setup();
    const { missing } = (await s.forClient())!;
    expect(missing).toContain("i485BiometricsDate");
    expect(missing).toContain("cardReceivedDate");
    expect(missing.filter((f) => /nvc|consular|ds260|visa|i130/.test(f))).toEqual([]);
    expect(SUGGESTED_DATE_FIELDS.filter((f) => /Denial|Filing|i140|pwd|eta9089/i.test(f))).toEqual([]);
    // Each is a date the client's page shows once the case has it.
    expect(SUGGESTED_DATE_FIELDS.filter((f) => !(CLIENT_CASE_FIELDS as readonly string[]).includes(f))).toEqual([]);
    await s.t.run((ctx) => ctx.db.patch(s.caseId, { i485BiometricsDate: "2026-09-01" }));
    expect((await s.forClient())!.missing).not.toContain("i485BiometricsDate");
    expect(await s.suggest("i485BiometricsDate", "2026-09-02")).toMatchObject({ ok: false });
  });

  it("follows the road: a consulate case gets the consulate's steps, a family case its I-130, a closed or H-1B case nothing", async () => {
    const consular = (await (await setup({ greenCardPath: "consular", caseBasis: "family", ebCategory: undefined })).forClient())!.missing;
    expect(consular).toEqual(expect.arrayContaining(["i130ApprovalDate", "consularInterviewDate"]));
    expect(consular).not.toContain("i485ReceiptDate");
    for (const over of [{ caseStatus: "closed" }, { caseType: "h1b" }, { caseBasis: "asylum" }] as Partial<Doc<"cases">>[]) {
      expect((await (await setup(over)).forClient())!.missing, JSON.stringify(over)).toEqual([]);
    }
  });

  it("takes a real day: not one still ahead, unless it's an appointment or a card's last day", () => {
    const today = "2026-12-26";
    expect(suggestedDateProblem("i485ApprovalDate", "2026-12-26", today)).toBeNull();
    expect(suggestedDateProblem("i485ApprovalDate", "2026-12-27", today)).toMatch(/hasn't come yet/);
    expect(suggestedDateProblem("i485InterviewDate", "2027-02-01", today)).toBeNull();
    expect(suggestedDateProblem("eadExpirationDate", "2031-12-26", today)).toBeNull();
    for (const [date, why] of [["2026-02-30", /full date/], ["", /full date/], ["0026-03-01", /year/], ["2099-01-01", /year/]] as const) {
      expect(suggestedDateProblem("i485InterviewDate", date, today), date).toMatch(why);
    }
  });
});

describe("the firm's answer", () => {
  it("adds it through the firm's own save, and the suggestion is gone from both sides", async () => {
    const s = await setup();
    expect(await s.suggest("i485BiometricsDate", "2026-09-14")).toEqual({ ok: true });
    expect((await s.theCase()).i485BiometricsDate).toBeUndefined();
    expect(await s.forFirm()).toEqual([{ linkId: s.linkId, email: "client@example.com", dates: [{ field: "i485BiometricsDate", date: "2026-09-14" }] }]);
    expect(await s.answer("i485BiometricsDate", "2026-09-14", true)).toEqual({ ok: true });
    expect((await s.theCase()).i485BiometricsDate).toBe("2026-09-14");
    expect(await s.forFirm()).toEqual([]);
    expect((await s.forClient())!.mine).toEqual([]);
    expect((await s.row()).suggestedDates).toBeUndefined();
    // The firm's own record of changes holds it, as the firm's.
    const log = await s.t.run((ctx) => ctx.db.query("auditLogs").collect());
    expect(log.map((l) => l.userId)).toEqual([s.firm.userId]);
  });

  it("doesn't add a date the case's rules refuse: the firm hears why, and the suggestion still waits", async () => {
    const s = await setup();
    // Received before it was filed.
    await s.suggest("i485ReceiptDate", "2026-07-01");
    await expect(s.answer("i485ReceiptDate", "2026-07-01", true)).rejects.toThrow(/Validation failed/);
    expect((await s.theCase()).i485ReceiptDate).toBeUndefined();
    expect(await s.forFirm()).toHaveLength(1);
  });

  it("a no leaves only the client's own line, and the same date can't be sent again", async () => {
    const s = await setup();
    await s.suggest("i485BiometricsDate", "2026-09-14");
    await s.answer("i485BiometricsDate", "2026-09-14", false);
    expect((await s.theCase()).i485BiometricsDate).toBeUndefined();
    expect(await s.forFirm()).toEqual([]);
    expect((await s.forClient())!.mine).toEqual([{ field: "i485BiometricsDate", date: "2026-09-14", refused: true }]);
    expect(await s.suggest("i485BiometricsDate", "2026-09-14")).toMatchObject({ ok: false, message: expect.stringContaining("already said no") });
    expect(await s.suggest("i485BiometricsDate", "2026-09-15")).toEqual({ ok: true });
    expect((await s.forClient())!.mine).toEqual([{ field: "i485BiometricsDate", date: "2026-09-15", refused: false }]);
  });

  it("never adds a date the firm hasn't seen, or one over a date it typed itself", async () => {
    const s = await setup();
    await s.suggest("i485BiometricsDate", "2026-09-14");
    await s.suggest("i485BiometricsDate", "2026-09-15");
    expect(await s.answer("i485BiometricsDate", "2026-09-14", true)).toMatchObject({ ok: false, message: expect.stringContaining("changed that date") });
    await s.t.run((ctx) => ctx.db.patch(s.caseId, { i485BiometricsDate: "2026-09-16" }));
    expect(await s.forFirm()).toEqual([]);
    expect(await s.answer("i485BiometricsDate", "2026-09-15", true)).toMatchObject({ ok: false });
    expect((await s.theCase()).i485BiometricsDate).toBe("2026-09-16");
  });
});

describe("who can do what", () => {
  it("keeps each side to its own part, and everyone else out", async () => {
    const s = await setup();
    await s.suggest("i485BiometricsDate", "2026-09-14");
    const field = "i485BiometricsDate" as const;
    const date = "2026-09-14";
    for (const who of [s.client, s.second]) {
      // A no is as much the firm's as a yes.
      for (const add of [true, false]) await expect(who.mutation(api.suggestedDates.answer, { linkId: s.linkId, field, date, add })).rejects.toThrow(/isn't one of yours/);
      expect(await who.query(api.suggestedDates.forFirm, { caseId: s.caseId })).toEqual([]);
    }
    for (const who of [s.firm, s.second]) {
      await expect(who.mutation(api.suggestedDates.suggest, { linkId: s.linkId, field, date })).rejects.toThrow();
      await expect(who.mutation(api.suggestedDates.takeBack, { linkId: s.linkId, field })).rejects.toThrow();
      expect(await who.query(api.suggestedDates.forClient, { linkId: s.linkId })).toBeNull();
    }
    // Another client of the same case sees nothing of it on their own page.
    expect((await s.second.query(api.suggestedDates.forClient, { linkId: s.secondLink }))!.mine).toEqual([]);
    expect((await s.theCase()).i485BiometricsDate).toBeUndefined();
  });

  it("isn't there for a person's own shared case, or while the switch is off, when taking one back still works", async () => {
    vi.stubEnv("OWN_CASE_SHARING_OPEN", "on");
    const own = await setup({}, { ownShare: true });
    expect(await own.forClient()).toBeNull();
    await expect(own.suggest("i485BiometricsDate", "2026-09-14")).rejects.toThrow();
    await own.t.run((ctx) => ctx.db.patch(own.linkId, { suggestedDates: [{ field: "i485BiometricsDate", date: "2026-09-14", at: 1 }] }));
    expect(await own.forFirm()).toEqual([]);
    const s = await setup();
    await s.profile();
    await s.suggest("i485BiometricsDate", "2026-09-14");
    vi.stubEnv("CLIENT_SUGGESTS_OPEN", "");
    expect([await s.forClient(), await s.forFirm()]).toEqual([null, []]);
    expect(await s.suggest("i485ApprovalDate", "2026-12-01")).toMatchObject({ ok: false });
    expect(await s.answer("i485BiometricsDate", "2026-09-14", true)).toMatchObject({ ok: false });
    await s.email();
    expect(sent).toEqual([]);
    await s.client.mutation(api.suggestedDates.takeBack, { linkId: s.linkId, field: "i485BiometricsDate" });
    expect((await s.row()).suggestedDates).toBeUndefined();
  });

  it("goes with the link when the client leaves", async () => {
    const s = await setup();
    await s.suggest("i485BiometricsDate", "2026-09-14");
    await s.client.mutation(api.clientCaseLinks.leave, { linkId: s.linkId });
    const row = await s.row();
    expect([row.status, row.suggestedDates, row.suggestionMailOn]).toEqual(["ended", undefined, undefined]);
    expect(await s.forFirm()).toEqual([]);
  });
});

describe("telling the firm", () => {
  it("keeps one unread notice a case, and it's read once nothing waits", async () => {
    const s = await setup();
    await s.suggest("i485BiometricsDate", "2026-09-14");
    await s.suggest("i485ApprovalDate", "2026-12-01");
    const [notice, ...rest] = await s.notices();
    expect(rest).toEqual([]);
    expect(notice).toMatchObject({ userId: s.firm.userId, caseId: s.caseId, isRead: false });
    // It outlives the suggestion, so it holds no date and no step.
    expect(notice!.message).toBe("Open WORKER-PRIVATE at ACME Robotics to add the date or not.");
    await s.client.mutation(api.suggestedDates.takeBack, { linkId: s.linkId, field: "i485ApprovalDate" });
    expect((await s.notices()).map((n) => n.isRead)).toEqual([false]);
    await s.answer("i485BiometricsDate", "2026-09-14", false);
    expect((await s.notices()).map((n) => n.isRead)).toEqual([true]);
  });

  it("answering one of two after reading the notice raises no second one", async () => {
    const s = await setup();
    await s.suggest("i485BiometricsDate", "2026-09-14");
    await s.suggest("i485ApprovalDate", "2026-12-01");
    await s.t.run(async (ctx) => { for (const n of await ctx.db.query("notifications").collect()) await ctx.db.patch(n._id, { isRead: true }); });
    await s.answer("i485BiometricsDate", "2026-09-14", false);
    expect(await s.notices()).toHaveLength(1);
  });

  it.each(["the client leaves", "the firm ends it"])("is read once %s, unless another client's still waits", async (how) => {
    const s = await setup();
    const end = (linkId: typeof s.linkId, who: typeof s.client) =>
      how === "the client leaves" ? who.mutation(api.clientCaseLinks.leave, { linkId }) : s.firm.mutation(api.clientCaseLinks.end, { linkId });
    await s.suggest("i485BiometricsDate", "2026-09-14");
    await s.second.mutation(api.suggestedDates.suggest, { linkId: s.secondLink, field: "i485InterviewDate", date: "2027-02-10" });
    await end(s.linkId, s.client);
    expect((await s.notices()).map((n) => n.isRead)).toEqual([false]);
    await end(s.secondLink, s.second);
    expect((await s.notices()).map((n) => n.isRead)).toEqual([true]);
  });

  it("schedules one email a day, which lists what still waits, and none once it's answered or read", async () => {
    const s = await setup();
    await s.profile();
    const planned = async () => (await s.t.run((ctx) => ctx.db.system.query("_scheduled_functions").collect())).filter((j) => j.name.includes("sendSuggestedDatesEmail"));
    await s.suggest("i485BiometricsDate", "2026-09-14");
    await s.suggest("i485ApprovalDate", "2026-12-01");
    const [job, ...more] = await planned();
    expect(more).toEqual([]);
    expect(Math.round((job!.scheduledTime - Date.now()) / 1000)).toBe(600);
    await s.email();
    expect(sent).toHaveLength(1);
    expect(sent[0]!.subject).toBe("2 dates your client suggested for WORKER-PRIVATE at ACME Robotics");
    expect(sent[0]!.html).toContain("September 14, 2026");
    expect(sent[0]!.html).not.toContain("client@example.com");
    // The next day's first suggestion plans another.
    vi.setSystemTime(new Date("2026-12-27T18:00:00Z"));
    await s.suggest("i485ReceiptDate", "2026-08-10");
    expect(await planned()).toHaveLength(2);
    for (const [f, d] of [["i485BiometricsDate", "2026-09-14"], ["i485ApprovalDate", "2026-12-01"], ["i485ReceiptDate", "2026-08-10"]] as const) await s.answer(f, d, false);
    await s.email();
    expect(sent).toHaveLength(1);
  });

  it.each([{ emailClientDates: false }, { emailNotificationsEnabled: false }])("sends none once the firm turned %o, and it still hears in the app", async (off) => {
    const s = await setup();
    await s.profile(off);
    await s.suggest("i485BiometricsDate", "2026-09-14");
    await s.email();
    expect(sent).toEqual([]);
    expect(await s.notices()).toHaveLength(1);
  });

  it("tells the client in the invitation only while it's on", () => {
    expect(whatInviterSees("Jordan Lee", false)).toBe("Jordan Lee sees only that you accepted, never anything else in your account.");
    expect(whatInviterSees("Jordan Lee", true, true)).toMatch(/^Jordan Lee sees only that you accepted and any date you suggest for this case\. You can choose/);
  });
});
