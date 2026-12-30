/**
 * A proved address is never asked to prove itself again (convex/lib/ownAddress.ts): every public sign-up starts at
 * once for the signed-in account's own proved address, sends no email, and leaves every other address to the
 * confirmation as before.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

import { createAuthenticatedContext, createTestContext, finishScheduledFunctions, setupSchedulerTests } from "../../test-utils/convex";
import { MAX_BLOCKS_PER_ADDRESS } from "../blockAlerts";
import { api, internal } from "../_generated/api";

vi.mock("../lib/ownAddressSwitch", () => ({ OWN_ADDRESS_STARTS_AT_ONCE: true }));

setupSchedulerTests();

beforeEach(() => {
  vi.stubEnv("UNSUBSCRIBE_SECRET", "test-unsubscribe-secret-0123456789");
  vi.stubEnv("AUTH_RESEND_KEY", "re_test_key");
  vi.stubEnv("BLOCKED_EMAILS", "");
  vi.stubEnv("FILING_MONTH_ALERTS_OPEN", "on");
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 200 })));
});

async function account(verified = true) {
  const t = createTestContext();
  const user = await createAuthenticatedContext(t, "Owner");
  const email = await t.run(async (ctx) => {
    const u = (await ctx.db.get(user.userId))!;
    if (verified) await ctx.db.insert("authAccounts", { userId: user.userId, provider: "google", providerAccountId: u.email! });
    return u.email!;
  });
  return { t, user, email };
}

type T = ReturnType<typeof createTestContext>;
const scheduled = async (t: T) =>
  (await t.run((ctx) => ctx.db.system.query("_scheduled_functions").collect())).map((f) => f.name);
const noConfirmationEmail = async (t: T) => expect((await scheduled(t)).filter((n) => n.includes("sendConfirmation"))).toEqual([]);

const CASE = "G-100-26001-000001";
const RECEIPT = "IOE0000000001";

describe("a signed-in person's own proved address", () => {
  it("starts every kind of follow at once, and sends no confirmation", async () => {
    const { t, user, email } = await account();
    const replies = [
      await user.mutation(internal.caseAlerts.subscribe, { email, caseNumber: CASE }),
      await user.mutation(internal.queueAlerts.subscribe, { email, filingMonth: "2026-09" }),
      await user.mutation(internal.uscisAlerts.subscribe, { email, receipt: RECEIPT }),
      await user.mutation(internal.bulletinAlerts.subscribe, { email, category: "EB2", country: "india" }),
      await user.mutation(internal.digestSignup.subscribe, { email }),
      await user.mutation(internal.employerAlerts.subscribe, { email, slug: "acme-inc", employerName: "Acme Inc." }),
      await user.mutation(internal.blockAlerts.subscribe, { email, block: "IOE09366" }),
      await user.mutation(internal.postedAlerts.subscribe, { email, form: "I-485" }),
      await user.mutation(internal.policyAlerts.subscribe, { email, groups: ["rules"] }),
    ];
    expect(replies.filter((r) => !r.ok || !r.started).map((r) => r.message)).toEqual([]);
    await noConfirmationEmail(t);

    const confirmed = await t.run(async (ctx) => ({
      case: await ctx.db.query("caseStatusAlerts").collect(),
      queue: await ctx.db.query("dolQueueAlerts").collect(),
      uscis: await ctx.db.query("uscisWatches").collect(),
      bulletin: await ctx.db.query("bulletinAlerts").collect(),
      digest: await ctx.db.query("newsletterSubscribers").collect(),
      employer: await ctx.db.query("employerAlerts").collect(),
      block: await ctx.db.query("blockAlerts").collect(),
      posted: await ctx.db.query("postedAlerts").collect(),
      policy: await ctx.db.query("policyAlerts").collect(),
    }));
    for (const [kind, rows] of Object.entries(confirmed)) {
      expect(rows.map((r) => [kind, typeof r.confirmedAt])).toEqual([[kind, "number"]]);
    }
    await finishScheduledFunctions(t);
  });

  it("starts every case of a pasted list at once, in the form's own words", async () => {
    const { t, user, email } = await account();
    const r = await user.mutation(internal.caseAlerts.subscribeList, { email, caseNumbers: [CASE, "G-100-26001-000002"] });
    expect(r).toMatchObject({ ok: true, started: true });
    expect(r.message).toContain("Watching 2 cases");
    await noConfirmationEmail(t);
    await finishScheduledFunctions(t);
  });

  it("puts back a follow it had stopped, because it asked again itself", async () => {
    const { t, user, email } = await account();
    await user.mutation(internal.blockAlerts.subscribe, { email, block: "IOE09366" });
    await t.run(async (ctx) => {
      const row = (await ctx.db.query("blockAlerts").first())!;
      await ctx.db.patch(row._id, { unsubscribedAt: Date.now() });
    });
    await user.mutation(internal.blockAlerts.subscribe, { email, block: "IOE09366" });
    const [row] = await t.run((ctx) => ctx.db.query("blockAlerts").collect());
    expect(row!.unsubscribedAt).toBeUndefined();
  });

  it("starts only what was asked: an older request still waiting for its click stays waiting", async () => {
    const { t, user, email } = await account();
    await t.run((ctx) => ctx.db.insert("caseStatusAlerts", { email, caseNumber: "G-100-26001-000009", pendingCaseNumber: "G-100-26001-000009", createdAt: 1 }));
    await t.run((ctx) => ctx.db.insert("newsletterSubscribers", { email, createdAt: 1 }));
    await user.mutation(internal.caseAlerts.subscribe, { email, caseNumber: CASE });
    const older = (await t.run((ctx) => ctx.db.query("caseStatusAlerts").collect())).find((r) => r.caseNumber.endsWith("9"))!;
    expect(older.confirmedAt).toBeUndefined();
    const [digest] = await t.run((ctx) => ctx.db.query("newsletterSubscribers").collect());
    expect(digest!.confirmedAt).toBeUndefined();
    await finishScheduledFunctions(t);
  });

  it("adds what was ticked on that request", async () => {
    const { t, user, email } = await account();
    await user.mutation(internal.caseAlerts.subscribe, { email, caseNumber: CASE, newsletter: true, news: true });
    const [digest] = await t.run((ctx) => ctx.db.query("newsletterSubscribers").collect());
    const [news] = await t.run((ctx) => ctx.db.query("newsSubscribers").collect());
    expect(typeof digest!.confirmedAt).toBe("number");
    expect(typeof news!.confirmedAt).toBe("number");
    await finishScheduledFunctions(t);
  });

  it("is told plainly when the address already follows all it can", async () => {
    const { t, user, email } = await account();
    for (let i = 0; i < MAX_BLOCKS_PER_ADDRESS; i++) {
      await t.run((ctx) => ctx.db.insert("blockAlerts", { email, block: `IOE${String(i).padStart(5, "0")}`, createdAt: 1, confirmedAt: 1 }));
    }
    const r = await user.mutation(internal.blockAlerts.subscribe, { email, block: "IOE09366" });
    expect(r).toMatchObject({ ok: false });
    expect(r.started).toBeUndefined();
  });

  it("starts at once through the form's own route when the request carries the session", async () => {
    const { user, email } = await account();
    const res = await user.fetch("/digest/subscribe", { method: "POST", body: JSON.stringify({ email }) });
    expect(await res.json()).toMatchObject({ ok: true, started: true });
  });

  it("hands the follow form the address it may start at once", async () => {
    const { user, email } = await account();
    expect(await user.query(api.accountAddress.mine)).toBe(email);
  });
});

describe("any other address takes the confirmation, as before", () => {
  it("a stranger's address typed by a signed-in person", async () => {
    const { t, user } = await account();
    const r = await user.mutation(internal.caseAlerts.subscribe, { email: "someone@example.com", caseNumber: CASE });
    expect(r.started).toBeUndefined();
    const [row] = await t.run((ctx) => ctx.db.query("caseStatusAlerts").collect());
    expect(row!.confirmedAt).toBeUndefined();
    expect((await scheduled(t)).some((n) => n.includes("sendConfirmation"))).toBe(true);
    await finishScheduledFunctions(t);
  });

  it("an account whose address was never proved", async () => {
    const { t, user, email } = await account(false);
    const r = await user.mutation(internal.digestSignup.subscribe, { email });
    expect(r.started).toBeUndefined();
    expect(await user.query(api.accountAddress.mine)).toBeNull();
    await finishScheduledFunctions(t);
  });

  it("nobody signed in", async () => {
    const { t, email } = await account();
    const r = await t.mutation(internal.blockAlerts.subscribe, { email, block: "IOE09366" });
    expect(r.started).toBeUndefined();
    await finishScheduledFunctions(t);
  });
});
