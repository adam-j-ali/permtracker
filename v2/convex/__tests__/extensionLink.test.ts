import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createTestContext, finishScheduledFunctions } from "../../test-utils/convex";
import { api, internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { EXTENSION_RECEIPTS_ACTION, EXTENSION_RECEIPTS_DAILY_MAX, EXTENSION_RECEIPTS_PER_ACCOUNT } from "../lib/alertBudgets";
import { hashApiKey } from "../lib/apiKeyFormat";
import { MAX_SESSIONS, SESSION_TOKEN_RE } from "../lib/extensionLink";
import { easternDay, MS_PER_DAY } from "../lib/time";

type T = ReturnType<typeof createTestContext>;

const EXT = "abcdefghijklmnopabcdefghijklmnop";
const OTHER_EXT = "ponmlkjihgfedcbaponmlkjihgfedcba";

async function makeUser(t: T, email: string, verified = true): Promise<Id<"users">> {
  return await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", { email });
    await ctx.db.insert("authAccounts", {
      userId,
      provider: "password",
      providerAccountId: email,
      ...(verified ? { emailVerified: email } : {}),
    });
    return userId;
  });
}

const as = (t: T, userId: Id<"users">) => t.withIdentity({ subject: userId });

async function signIn(t: T, userId: Id<"users">): Promise<{ token: string; hash: string }> {
  const r = await as(t, userId).action(api.extensionLink.connect, { extensionId: EXT });
  if (!r.ok) throw new Error(r.message);
  return { token: r.token, hash: await hashApiKey(r.token) };
}

// The fake clock goes in before createTestContext, so scheduled work runs on it (finishScheduledFunctions).
beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

describe("extension sign-in", () => {
  it("makes a token only for an extension Convex lists, keeps only its hash, and hands it back through Chrome's address", async () => {
    vi.stubEnv("EXTENSION_IDS", ` ${EXT} , not-an-id`);
    const t = createTestContext();
    const userId = await makeUser(t, "a@example.com");

    expect(await as(t, userId).action(api.extensionLink.connect, { extensionId: OTHER_EXT })).toEqual({
      ok: false,
      message: "This isn't the PERM Tracker extension, so it can't sign in here.",
    });
    expect(await t.action(api.extensionLink.connect, { extensionId: EXT })).toMatchObject({ ok: false });

    const r = await as(t, userId).action(api.extensionLink.connect, { extensionId: EXT });
    if (!r.ok) throw new Error(r.message);
    expect(r.token).toMatch(SESSION_TOKEN_RE);
    expect(r.redirect).toBe(`https://${EXT}.chromiumapp.org/connected`);
    const rows = await t.run((ctx) => ctx.db.query("extensionSessions").collect());
    expect(rows).toHaveLength(1);
    expect(JSON.stringify(rows)).not.toContain(r.token);
    expect(rows[0]!.tokenHash).toBe(await hashApiKey(r.token));
    expect(await as(t, userId).query(api.extensionLink.mine, {})).toEqual({ browsers: 1 });
  });

  it("refuses every extension while EXTENSION_IDS is unset", async () => {
    const t = createTestContext();
    const userId = await makeUser(t, "a@example.com");
    expect(await as(t, userId).action(api.extensionLink.connect, { extensionId: EXT })).toMatchObject({ ok: false });
  });

  it(`keeps ${MAX_SESSIONS} browsers signed in at most, signing out the oldest`, async () => {
    vi.stubEnv("EXTENSION_IDS", EXT);
    const t = createTestContext();
    const userId = await makeUser(t, "a@example.com");
    const first = await signIn(t, userId);
    for (let i = 1; i < MAX_SESSIONS; i++) await signIn(t, userId);
    expect(await t.query(api.extensionLink.account, { tokenHash: first.hash })).not.toBeNull();
    await signIn(t, userId);
    expect(await t.query(api.extensionLink.account, { tokenHash: first.hash })).toBeNull();
    expect(await as(t, userId).query(api.extensionLink.mine, {})).toEqual({ browsers: MAX_SESSIONS });
  });
});

describe("what a signed-in extension sees", () => {
  it("shows the account's own cases with the next deadline, receipts and bulletin line, and nobody else's", async () => {
    vi.stubEnv("EXTENSION_IDS", EXT);
    const t = createTestContext();
    const a = await makeUser(t, "a@example.com");
    const b = await makeUser(t, "b@example.com");
    const id = await as(t, a).mutation(api.cases.create, {
      employerName: "Acme Corp",
      beneficiaryIdentifier: "Client 7",
      positionTitle: "Engineer",
      caseNumber: "G-100-26001-123456",
      i485ReceiptNumber: "ioe 0000000012",
      ebCategory: "EB-2",
      chargeabilityCountry: "IN",
    });
    await as(t, b).mutation(api.cases.create, { employerName: "Other Inc", positionTitle: "Analyst" });
    await finishScheduledFunctions(t);

    const { hash } = await signIn(t, a);
    const got = await t.query(api.extensionLink.account, { tokenHash: hash });
    expect(got?.email).toBe("a@example.com");
    expect(got?.totalCases).toBe(1);
    expect(got?.cases[0]).toMatchObject({
      id,
      employer: "Acme Corp",
      beneficiary: "Client 7",
      caseNumber: "G-100-26001-123456",
      watchable: true,
      watching: true,
      receipts: [{ form: "I-485", receipt: "IOE0000000012" }],
      bulletinLine: { category: "EB2", country: "india" },
    });
    expect(got?.alerts?.email).toBe("a@example.com");

    // The priority date goes to the extension only once the switch is on and the account said yes.
    await t.run((ctx) => ctx.db.patch(id, { eta9089FilingDate: "2024-05-01" }));
    vi.stubEnv("PRIORITY_DATE_OUTSIDE_OPEN", "on");
    expect((await t.query(api.extensionLink.account, { tokenHash: hash }))?.cases[0]).not.toHaveProperty("priorityDate");
    await t.run((ctx) => ctx.db.patch(a, { savedFactUses: { priorityOutside: { yes: true, at: 1, version: "2026-12-24" } } }));
    expect((await t.query(api.extensionLink.account, { tokenHash: hash }))?.cases[0]?.priorityDate).toContain("May 1, 2024");

    expect(await t.query(api.extensionLink.account, { tokenHash: "f".repeat(64) })).toBeNull();
    expect(await t.query(api.extensionLink.account, { tokenHash: "not a hash" })).toBeNull();
  });

  it("keeps the alerts away from an address the account never proved", async () => {
    vi.stubEnv("EXTENSION_IDS", EXT);
    const t = createTestContext();
    const a = await makeUser(t, "a@example.com", false);
    const { hash } = await signIn(t, a);
    const got = await t.query(api.extensionLink.account, { tokenHash: hash });
    expect(got).toMatchObject({ email: null, alerts: null, cases: [] });
  });
});

describe("watch and stop from the extension", () => {
  it("turns a saved case's watch off and on, and never someone else's", async () => {
    vi.stubEnv("EXTENSION_IDS", EXT);
    const t = createTestContext();
    const a = await makeUser(t, "a@example.com");
    const b = await makeUser(t, "b@example.com");
    const mine = await as(t, a).mutation(api.cases.create, { employerName: "Acme", positionTitle: "Eng", caseNumber: "G-100-26001-123456" });
    const theirs = await as(t, b).mutation(api.cases.create, { employerName: "Other", positionTitle: "Eng" });
    await finishScheduledFunctions(t);
    const { hash } = await signIn(t, a);

    expect(await t.mutation(api.extensionLink.setCaseWatch, { tokenHash: hash, caseId: mine, enabled: false })).toMatchObject({ ok: true });
    expect((await t.run((ctx) => ctx.db.get(mine)))?.watchEnabled).toBe(false);
    expect((await t.query(api.extensionLink.account, { tokenHash: hash }))?.cases[0]?.watching).toBe(false);

    expect(await t.mutation(api.extensionLink.setCaseWatch, { tokenHash: hash, caseId: theirs, enabled: false })).toEqual({
      ok: false,
      message: "That case isn't in this account.",
    });
    expect((await t.run((ctx) => ctx.db.get(theirs)))?.watchEnabled).toBeUndefined();
  });

  it("watches a looked-up DOL case by the account's address, then stops it", async () => {
    vi.stubEnv("EXTENSION_IDS", EXT);
    const t = createTestContext();
    const a = await makeUser(t, "a@example.com");
    const { hash } = await signIn(t, a);
    const r = await t.mutation(api.extensionLink.watch, { tokenHash: hash, kind: "case", number: "g-100-26001-654321" });
    expect(r.ok).toBe(true);
    await finishScheduledFunctions(t);
    const row = await t.run((ctx) => ctx.db.query("caseStatusAlerts").first());
    expect(row).toMatchObject({ email: "a@example.com", caseNumber: "G-100-26001-654321", source: "extension" });
    expect(row?.confirmedAt).toBeTypeOf("number");

    const stopped = await t.mutation(api.extensionLink.stop, { tokenHash: hash, kind: "case", id: row!._id });
    expect(stopped.ok).toBe(true);
    expect((await t.run((ctx) => ctx.db.get(row!._id)))?.unsubscribedAt).toBeTypeOf("number");
  });

  it("stops working once signed out, and once the session has expired", async () => {
    vi.stubEnv("EXTENSION_IDS", EXT);
    const t = createTestContext();
    const a = await makeUser(t, "a@example.com");
    const one = await signIn(t, a);
    expect(await t.mutation(api.extensionLink.disconnect, { tokenHash: one.hash })).toBe(true);
    expect(await t.query(api.extensionLink.account, { tokenHash: one.hash })).toBeNull();
    expect((await t.mutation(api.extensionLink.watch, { tokenHash: one.hash, kind: "case", number: "G-100-26001-654321" })).ok).toBe(false);

    const two = await signIn(t, a);
    await t.run(async (ctx) => {
      const row = await ctx.db
        .query("extensionSessions")
        .withIndex("by_hash", (q) => q.eq("tokenHash", two.hash))
        .first();
      await ctx.db.patch(row!._id, { expiresAt: Date.now() - 1 });
    });
    expect((await t.mutation(api.extensionLink.watch, { tokenHash: two.hash, kind: "case", number: "G-100-26001-654321" })).ok).toBe(false);

    expect(await as(t, a).mutation(api.extensionLink.disconnectAll, {})).toBe(1);
    expect(await as(t, a).query(api.extensionLink.mine, {})).toEqual({ browsers: 0 });
  });

  it("refuses a session token made for an account that's being deleted", async () => {
    vi.stubEnv("EXTENSION_IDS", EXT);
    const t = createTestContext();
    const a = await makeUser(t, "a@example.com");
    const { hash } = await signIn(t, a);
    await t.run((ctx) => ctx.db.patch(a, { deletedAt: Date.now() }));
    expect(await t.query(api.extensionLink.account, { tokenHash: hash })).toBeNull();
    expect(
      await as(t, a).mutation(internal.extensionLink.insertSession, { userId: a, tokenHash: "0".repeat(64), extensionId: EXT }),
    ).toMatchObject({ ok: false, message: expect.stringContaining("being deleted") });
  });
});

describe("a typed receipt's status in the popup", () => {
  const typedRows = (t: T) => t.run((ctx) => ctx.db.query("uscisTypedReceipts").collect());
  const dayRows = (t: T) => t.run((ctx) => ctx.db.query("extensionReceiptDays").collect());
  const accountRows = async (t: T) =>
    (await t.run((ctx) => ctx.db.query("rateLimits").collect())).filter((r) => r.action === EXTENSION_RECEIPTS_ACTION);

  it("charges the account and the day before anything is read, and adds the number to the sample's list once", async () => {
    vi.stubEnv("EXTENSION_IDS", EXT);
    const t = createTestContext();
    const a = await makeUser(t, "a@example.com");
    const { hash } = await signIn(t, a);

    const first = await t.mutation(api.extensionLink.lookUpReceipt, { tokenHash: hash, receipt: "ioe 0000000045" });
    expect(first).toEqual({ ok: true, left: EXTENSION_RECEIPTS_PER_ACCOUNT.limit - 1, joined: "added" });
    const again = await t.mutation(api.extensionLink.lookUpReceipt, { tokenHash: hash, receipt: "IOE0000000045" });
    expect(again).toEqual({ ok: true, left: EXTENSION_RECEIPTS_PER_ACCOUNT.limit - 2, joined: "held" });

    expect((await typedRows(t)).map((r) => [r.receipt, r.times])).toEqual([["IOE0000000045", 2]]);
    // The day's count holds no account and no number; the per-account record holds the account, never the number.
    expect((await dayRows(t)).map((r) => r.n)).toEqual([2]);
    const limits = await t.run((ctx) => ctx.db.query("rateLimits").collect());
    expect(JSON.stringify(limits)).not.toContain("0000000045");
    expect(await accountRows(t)).toHaveLength(2);
  });

  it(`stops an account at ${EXTENSION_RECEIPTS_PER_ACCOUNT.limit} a day, counting nothing for the refusal, and lets another account on`, async () => {
    vi.stubEnv("EXTENSION_IDS", EXT);
    const t = createTestContext();
    const a = await makeUser(t, "a@example.com");
    const b = await makeUser(t, "b@example.com");
    const one = await signIn(t, a);
    const two = await signIn(t, b);
    await t.run(async (ctx) => {
      for (let i = 0; i < EXTENSION_RECEIPTS_PER_ACCOUNT.limit; i++) {
        await ctx.db.insert("rateLimits", {
          key: `${EXTENSION_RECEIPTS_ACTION}:account:${a}`,
          timestamp: Date.now() - i,
          identifier: `account:${a}`,
          action: EXTENSION_RECEIPTS_ACTION,
        });
      }
    });
    expect(await t.mutation(api.extensionLink.lookUpReceipt, { tokenHash: one.hash, receipt: "IOE0000000045" })).toMatchObject({
      ok: false,
      why: "account",
    });
    expect(await typedRows(t)).toHaveLength(0);
    expect(await dayRows(t)).toHaveLength(0);
    expect(await accountRows(t)).toHaveLength(EXTENSION_RECEIPTS_PER_ACCOUNT.limit);

    expect(await t.mutation(api.extensionLink.lookUpReceipt, { tokenHash: two.hash, receipt: "IOE0000000045" })).toMatchObject({ ok: true });
    // A day later the account's share is back.
    vi.advanceTimersByTime(MS_PER_DAY + 1);
    expect(await t.mutation(api.extensionLink.lookUpReceipt, { tokenHash: one.hash, receipt: "IOE0000000045" })).toMatchObject({ ok: true });
  });

  it(`stops every account once the day has answered ${EXTENSION_RECEIPTS_DAILY_MAX}`, async () => {
    vi.stubEnv("EXTENSION_IDS", EXT);
    const t = createTestContext();
    const a = await makeUser(t, "a@example.com");
    const { hash } = await signIn(t, a);
    await t.run((ctx) => ctx.db.insert("extensionReceiptDays", { day: easternDay(Date.now()), n: EXTENSION_RECEIPTS_DAILY_MAX }));
    expect(await t.mutation(api.extensionLink.lookUpReceipt, { tokenHash: hash, receipt: "IOE0000000045" })).toMatchObject({
      ok: false,
      why: "day",
    });
    expect(await typedRows(t)).toHaveLength(0);
    expect(await accountRows(t)).toHaveLength(0);
  });

  it("clears last week's day counters when a new day starts", async () => {
    vi.stubEnv("EXTENSION_IDS", EXT);
    const t = createTestContext();
    const a = await makeUser(t, "a@example.com");
    const { hash } = await signIn(t, a);
    await t.run((ctx) => ctx.db.insert("extensionReceiptDays", { day: easternDay(Date.now() - 9 * MS_PER_DAY), n: 3 }));
    await t.mutation(api.extensionLink.lookUpReceipt, { tokenHash: hash, receipt: "IOE0000000045" });
    expect((await dayRows(t)).map((r) => r.day)).toEqual([easternDay(Date.now())]);
  });

  it("refuses a signed-out, expired or wrong-shaped request before charging anything", async () => {
    vi.stubEnv("EXTENSION_IDS", EXT);
    const t = createTestContext();
    const a = await makeUser(t, "a@example.com");
    const { hash } = await signIn(t, a);
    expect(await t.mutation(api.extensionLink.lookUpReceipt, { tokenHash: hash, receipt: "IOE000000004" })).toMatchObject({
      ok: false,
      why: "shape",
    });
    expect(await t.mutation(api.extensionLink.lookUpReceipt, { tokenHash: "0".repeat(64), receipt: "IOE0000000045" })).toMatchObject({
      ok: false,
      why: "signed_out",
    });
    await t.run(async (ctx) => {
      const row = await ctx.db
        .query("extensionSessions")
        .withIndex("by_hash", (q) => q.eq("tokenHash", hash))
        .first();
      await ctx.db.patch(row!._id, { expiresAt: Date.now() - 1 });
    });
    expect(await t.mutation(api.extensionLink.lookUpReceipt, { tokenHash: hash, receipt: "IOE0000000045" })).toMatchObject({
      ok: false,
      why: "signed_out",
    });
    expect(await dayRows(t)).toHaveLength(0);
    expect(await typedRows(t)).toHaveLength(0);
    expect(await accountRows(t)).toHaveLength(0);
  });
});
