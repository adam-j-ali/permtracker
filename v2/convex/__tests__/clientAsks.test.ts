/**
 * What a law firm asks its client for on a shared case: only the firm (or a colleague who may change its cases) asks,
 * only that link's client reads and ticks, a person sharing their own case gets none of it, nothing works while the
 * switch is off, no email of ours repeats the words, and the asks go when the link does.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createAuthenticatedContext, fillRateWindow } from "../../test-utils/convex";
import { settleScheduled, trackedTestContext } from "../../test-utils/convexSettle";
import { api, internal } from "../_generated/api";
import type { Doc } from "../_generated/dataModel";
import { BUDGETS } from "../lib/alertBudgets";
import { ASK_DONE_KEEP_MS, ASK_OPEN_MAX, ASK_OUTSIDE_FALLBACK, ASK_WORDS_MAX, askProblem, outsideAskWords } from "../lib/clientAsks";
import { ASK_DONE_NOTICE } from "../lib/clientCaseLinkStore";
import { setSuspension } from "../lib/suspension";
import { buildDefaultProfile } from "../lib/userDefaults";

const WORDS = "Send your new passport page";
let sent: { to: string[]; subject: string; html: string; text: string }[] = [];
beforeEach(() => {
  sent = [];
  vi.useFakeTimers({ now: new Date("2026-12-28T18:00:00Z"), toFake: ["Date", "setTimeout", "clearTimeout"] });
  vi.stubEnv("CLIENT_ASKS_OPEN", "on");
  vi.stubEnv("TEAM_OPEN", "on");
  vi.stubEnv("AUTH_RESEND_KEY", "re_test_key");
  vi.stubEnv("UNSUBSCRIBE_SECRET", "test-secret-for-client-asks");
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
  const colleague = await createAuthenticatedContext(t, "Casey Colleague");
  const { caseId, linkId, secondLink } = await t.run(async (ctx) => {
    const caseId = await ctx.db.insert("cases", {
      userId: firm.userId, employerName: "ACME Robotics", beneficiaryIdentifier: "WORKER-PRIVATE", positionTitle: "Robotics Engineer",
      caseStatus: "i485", progressStatus: "filed", rfiEntries: [], rfeEntries: [], isProfessionalOccupation: true, isFavorite: false,
      priorityLevel: "normal", tags: [], calendarSyncEnabled: false, documents: [], additionalRecruitmentMethods: [],
      recruitmentApplicantsCount: 0, createdAt: 1, updatedAt: 1, ...over,
    } as never);
    const accepted = (clientId: typeof client.userId, address: string) => ({
      ownerId: firm.userId, caseId, email: address, sharedBy: "Jordan Lee", status: "accepted" as const, invitedAt: 1, lastSentAt: 1, sentCount: 1, expiresAt: 1, clientId, acceptedAt: 1, ...link,
    });
    await ctx.db.insert("teamMembers", {
      firmId: firm.userId, invitedBy: "Jordan Lee", state: "member", memberId: colleague.userId, working: true, email: "casey@office.example", invitedAt: 1, lastSentAt: 1, sentCount: 1, expiresAt: 1,
    } as never);
    return {
      caseId,
      linkId: await ctx.db.insert("clientCaseLinks", accepted(client.userId, "client@example.com")),
      secondLink: await ctx.db.insert("clientCaseLinks", accepted(second.userId, "second@example.com")),
    };
  });
  const ask = (words = WORDS, day = "2027-03-03", who: typeof firm = firm) => who.mutation(api.clientAsks.ask, { linkId, words, day });
  const mine = async () => (await client.query(api.clientAsks.forClient, { linkId })) ?? [];
  return {
    t, firm, client, second, colleague, caseId, linkId, secondLink, ask, mine,
    tick: (askId: string, done = true) => client.mutation(api.clientAsks.tick, { linkId, askId, done }),
    row: () => t.run(async (ctx) => (await ctx.db.get(linkId))!),
    notices: () => t.run(async (ctx) => (await ctx.db.query("notifications").collect()).filter((n) => n.title === ASK_DONE_NOTICE)),
    profile: (patch: Partial<Doc<"userProfiles">> = {}) => t.run((ctx) => ctx.db.insert("userProfiles", { ...buildDefaultProfile(client.userId), ...patch })),
    email: () => t.action(internal.notificationActions.sendClientAskEmail, { linkId }),
    planned: async () => (await t.run((ctx) => ctx.db.system.query("_scheduled_functions").collect())).filter((j) => j.name.includes("sendClientAskEmail")),
    lines: () => t.query(internal.clientAsks.mondayLines, { userId: client.userId }),
  };
}

describe("who may ask, read and tick", () => {
  it("keeps each side to its own part, and everyone else out", async () => {
    const s = await setup();
    await s.ask();
    const [a] = await s.mine();
    for (const who of [s.client, s.second]) {
      await expect(s.ask(WORDS, "2027-03-03", who)).rejects.toThrow(/isn't one of yours/);
      await expect(who.mutation(api.clientAsks.takeBack, { linkId: s.linkId, askId: a!.id })).rejects.toThrow(/isn't one of yours/);
      expect(await who.query(api.clientAsks.forFirm, { caseId: s.caseId })).toBeNull();
    }
    for (const who of [s.firm, s.second, s.colleague]) {
      await expect(who.mutation(api.clientAsks.tick, { linkId: s.linkId, askId: a!.id, done: true })).rejects.toThrow(/isn't shared/);
      expect(await who.query(api.clientAsks.forClient, { linkId: s.linkId })).toBeNull();
      expect(await who.query(api.clientAsks.mine, {})).toEqual([]);
    }
    // Another client of the same case sees nothing of it.
    expect(await s.second.query(api.clientAsks.forClient, { linkId: s.secondLink })).toEqual([]);
    expect(await s.client.query(api.clientAsks.mine, {})).toMatchObject([{ linkId: s.linkId, asks: [{ words: WORDS, day: "2027-03-03" }] }]);
  });

  it("lets a colleague ask and take back, without the address the client was invited at, never on the holder's own case", async () => {
    const s = await setup();
    expect(await s.ask(WORDS, "2027-03-03", s.colleague)).toEqual({ ok: true });
    const forColleague = (await s.colleague.query(api.clientAsks.forFirm, { caseId: s.caseId }))!;
    expect(forColleague.map((c) => c.email)).toEqual([null, null]);
    expect((await s.firm.query(api.clientAsks.forFirm, { caseId: s.caseId }))!.map((c) => c.email)).toEqual(["client@example.com", "second@example.com"]);
    await s.colleague.mutation(api.clientAsks.takeBack, { linkId: s.linkId, askId: forColleague[0]!.asks[0]!.id });
    expect(await s.mine()).toEqual([]);
    await s.t.run((ctx) => ctx.db.patch(s.caseId, { ownCase: true }));
    await expect(s.ask(WORDS, "2027-03-03", s.colleague)).rejects.toThrow(/isn't one of yours/);
    expect(await s.colleague.query(api.clientAsks.forFirm, { caseId: s.caseId })).toBeNull();
  });

  it.each([{ ownShare: true as const }, { status: "invited" as const }, { status: "ended" as const }])("isn't there on a link that's %o", async (link) => {
    vi.stubEnv("OWN_CASE_SHARING_OPEN", "on");
    const s = await setup({}, link);
    await expect(s.ask()).rejects.toThrow(/isn't one of yours/);
    await s.t.run((ctx) => ctx.db.patch(s.linkId, { asks: [{ id: "a", words: WORDS, day: "2027-03-03", askedAt: 1 }] }));
    expect(await s.client.query(api.clientAsks.forClient, { linkId: s.linkId })).toBeNull();
    expect(await s.lines()).toEqual([]);
    expect((await s.firm.query(api.clientAsks.forFirm, { caseId: s.caseId }))!).toEqual([]);
    await s.email();
    expect(sent).toEqual([]);
  });

  it("asks, shows and sends nothing while the switch is off", async () => {
    const s = await setup();
    await s.profile();
    await s.ask();
    const [a] = await s.mine();
    vi.stubEnv("CLIENT_ASKS_OPEN", "");
    expect(await s.ask()).toMatchObject({ ok: false });
    expect(await s.client.query(api.clientAsks.forClient, { linkId: s.linkId })).toBeNull();
    expect(await s.firm.query(api.clientAsks.forFirm, { caseId: s.caseId })).toBeNull();
    expect(await s.client.query(api.clientAsks.mine, {})).toEqual([]);
    expect(await s.client.query(api.clientAsks.settingShown, {})).toBe(false);
    await expect(s.tick(a!.id)).rejects.toThrow();
    expect(await s.lines()).toEqual([]);
    await s.email();
    expect(sent).toEqual([]);
  });
});

describe("what may be asked", () => {
  it("takes one line of 1 to 200 characters and a real day from today to two years on", () => {
    const today = "2026-12-28";
    expect(askProblem("x".repeat(ASK_WORDS_MAX), today, today)).toBeNull();
    expect(askProblem("x", "2028-12-28", today)).toBeNull();
    for (const [words, day, why] of [
      ["", today, /Write/],
      ["x".repeat(ASK_WORDS_MAX + 1), today, /200/],
      ["x", "2026-12-27", /today or a day after/],
      ["x", "2028-12-29", /within 2 years/],
      ["x", "2027-02-30", /full date/],
      ["x", "", /full date/],
    ] as const) {
      expect(askProblem(words, day, today), `${words.length} ${day}`).toMatch(why);
    }
  });

  it("keeps the words to one line, and ten waiting at most, ticked ones not counted", async () => {
    const s = await setup();
    await s.ask("  Send\n\nthe   page  ");
    expect((await s.mine())[0]!.words).toBe("Send the page");
    for (let i = 1; i < ASK_OPEN_MAX; i++) expect(await s.ask(`Thing ${i}`)).toEqual({ ok: true });
    expect(await s.ask("One more")).toMatchObject({ ok: false, message: expect.stringContaining("10 are waiting") });
    await s.tick((await s.mine())[0]!.id);
    expect(await s.ask("One more")).toEqual({ ok: true });
  });
});

describe("the client's email", () => {
  it("waits ten minutes, goes once a day, and never repeats the words", async () => {
    const s = await setup();
    await s.profile();
    await s.ask();
    await s.ask("Bring your old passport", "2027-04-01");
    const [job, ...more] = await s.planned();
    expect(more).toEqual([]);
    expect(Math.round((job!.scheduledTime - Date.now()) / 1000)).toBe(600);
    await s.email();
    expect(sent).toHaveLength(1);
    expect(sent[0]!.subject).toBe("Your law firm asked you for something on your case");
    for (const part of [sent[0]!.html, sent[0]!.text]) {
      expect(part).toContain("March 3, 2027");
      expect(part).toContain(`/cases/shared/${s.linkId}`);
      expect(part).not.toMatch(/passport|Jordan|ACME|WORKER/i);
      expect(part).not.toMatch(/\bdue\b|deadline/i);
    }
    vi.setSystemTime(new Date("2026-12-29T18:00:00Z"));
    await s.ask();
    expect(await s.planned()).toHaveLength(2);
  });

  it("goes to nobody once it's taken back or ticked, and a later ask that day is still told", async () => {
    const s = await setup();
    await s.profile();
    await s.ask();
    await s.tick((await s.mine())[0]!.id);
    await s.email();
    expect(sent).toEqual([]);
    await s.ask();
    expect(await s.planned()).toHaveLength(2);
  });

  it.each([{ emailClientAsks: false }, { emailNotificationsEnabled: false }])("isn't sent once the client turned %o", async (off) => {
    const s = await setup();
    await s.profile(off);
    await s.ask();
    await s.email();
    expect(sent).toEqual([]);
  });

  it("is charged to its own daily pool before it goes, and a spent pool sends nothing", async () => {
    const s = await setup();
    await s.profile();
    await fillRateWindow(s.t, "all", BUDGETS.clientAsk.key, BUDGETS.clientAsk.limit);
    await s.ask();
    await s.email();
    expect(sent).toEqual([]);
    expect((await s.mine())).toHaveLength(1);
  });

  it("in the Monday email a private case's words, or ones with a link or a number, stay in the app", async () => {
    const open = { caseBasis: undefined, courtHearings: undefined };
    expect(outsideAskWords(open, WORDS)).toBe(WORDS);
    expect(outsideAskWords({ ...open, caseBasis: "asylum" as never }, WORDS)).toBe(ASK_OUTSIDE_FALLBACK);
    for (const words of ["Pay at irs-refund.com today", "Call 800 555 0100", "Write to me@example.com"]) expect(outsideAskWords(open, words), words).toBe(ASK_OUTSIDE_FALLBACK);
    const s = await setup();
    await s.ask("Call 800 555 0100");
    expect(await s.lines()).toEqual([{ words: ASK_OUTSIDE_FALLBACK, day: "2027-03-03", href: `/cases/shared/${s.linkId}`, from: "Jordan Lee" }]);
  });
});

describe("a firm whose account is locked", () => {
  it("sends and shows nothing of what it asked", async () => {
    const s = await setup();
    await s.profile();
    await s.ask();
    await s.t.run((ctx) => ctx.db.insert("userProfiles", { ...buildDefaultProfile(s.firm.userId), ...setSuspension({ reason: "test" }) }));
    expect(await s.t.mutation(internal.clientAsks.claimEmail, { linkId: s.linkId })).toBeNull();
    expect(await s.lines()).toEqual([]);
    expect(await s.client.query(api.clientAsks.forClient, { linkId: s.linkId })).toBeNull();
    expect(await s.client.query(api.clientAsks.mine, {})).toEqual([]);
  });
});

describe("done, and gone", () => {
  it("tells the firm once in the app, with no words, and takes the notice back on an untick", async () => {
    const s = await setup();
    await s.ask();
    await s.ask("Bring your old passport");
    const [a, b] = await s.mine();
    await s.tick(a!.id);
    await s.tick(b!.id);
    const [notice, ...rest] = await s.notices();
    expect(rest).toEqual([]);
    expect(notice).toMatchObject({ userId: s.firm.userId, caseId: s.caseId, isRead: false, emailSent: false });
    expect(notice!.message).not.toContain("passport");
    expect((await s.firm.query(api.clientAsks.forFirm, { caseId: s.caseId }))![0]!.asks.map((x) => x.doneAt !== null)).toEqual([true, true]);
    await s.tick(a!.id, false);
    expect((await s.notices()).map((n) => n.isRead)).toEqual([false]);
    await s.tick(b!.id, false);
    expect((await s.notices()).map((n) => n.isRead)).toEqual([true]);
  });

  it.each(["the client leaves", "the firm ends it"])("goes with the link when %s", async (how) => {
    const s = await setup();
    await s.ask();
    await s.tick((await s.mine())[0]!.id);
    await s.ask();
    if (how === "the client leaves") await s.client.mutation(api.clientCaseLinks.leave, { linkId: s.linkId });
    else await s.firm.mutation(api.clientCaseLinks.end, { linkId: s.linkId });
    const row = await s.t.run((ctx) => ctx.db.get("clientCaseLinks", s.linkId));
    expect([row?.asks, row?.askMailOn, row?.askPurgeAt]).toEqual([undefined, undefined, undefined]);
    expect((await s.notices()).map((n) => n.isRead)).toEqual([true]);
  });

  it("deletes a ticked one 30 days on, and keeps a waiting one", async () => {
    const s = await setup();
    await s.ask();
    await s.ask("Bring your old passport");
    await s.tick((await s.mine())[0]!.id);
    await s.t.mutation(internal.clientCaseLinks.expireLinks, { now: Date.now() + ASK_DONE_KEEP_MS - 1000 });
    expect((await s.row()).asks).toHaveLength(2);
    await s.t.mutation(internal.clientCaseLinks.expireLinks, { now: Date.now() + ASK_DONE_KEEP_MS + 1000 });
    const row = await s.row();
    expect(row.asks!.map((a) => a.words)).toEqual(["Bring your old passport"]);
    expect(row.askPurgeAt).toBeUndefined();
  });
});
