/**
 * An account the admin locked by hand: its API keys, webhooks and calendar addresses stop answering while it's locked and
 * work again once it's lifted, with nothing deleted or changed. The hour's lock after wrong passwords touches none of them.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createTestContext } from "../../test-utils/convex";
import { api, internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { hashApiKey } from "../lib/apiKeyFormat";
import { enqueueEvent } from "../lib/webhookQueue";
import { setSuspension } from "../lib/suspension";
import { buildDefaultProfile } from "../lib/userDefaults";

const ADMIN = "admin@lock-test.com";
const PERSON = "person@example.com";
const OTHER = "other@example.com";
type T = ReturnType<typeof createTestContext>;

let posted: string[] = [];
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubEnv("ADMIN_EMAIL", ADMIN);
  vi.stubEnv("OAUTH_ENCRYPTION_KEY", "b".repeat(64));
  vi.stubEnv("REVALIDATE_SECRET", "s");
  posted = [];
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    posted.push(`${url} ${String(init?.body ?? "")}`);
    return new Response("ok", { status: 200 });
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const as = (t: T, id: Id<"users">) => t.withIdentity({ subject: id });
const later = (ms = 1000) => vi.setSystemTime(Date.now() + ms);

async function person(t: T, email: string) {
  const userId = await t.run(async (ctx) => {
    const id = await ctx.db.insert("users", { email });
    await ctx.db.insert("userProfiles", buildDefaultProfile(id));
    await ctx.db.insert("authAccounts", { userId: id, provider: "password", providerAccountId: email, emailVerified: email });
    return id;
  });
  const key = await as(t, userId).action(api.apiKeys.create, { name: "k", scopes: ["read", "webhooks"] });
  if (!key.ok) throw new Error(key.message);
  const hook = await as(t, userId).action(api.webhooks.createEndpoint, { url: "https://hooks.example.com/x", events: ["case.status_changed"] });
  if (!hook.ok) throw new Error(hook.message);
  const account = (await t.run((ctx) => ctx.db.query("apiAccounts").withIndex("by_user", (q) => q.eq("userId", userId)).unique()))!.account;
  return { userId, account, keyId: key.keyId, keyHash: await hashApiKey(key.key) };
}

async function seed() {
  const t = createTestContext();
  const admin = await t.run((ctx) => ctx.db.insert("users", { email: ADMIN }));
  const asAdmin = t.withIdentity({ subject: admin, email: ADMIN });
  const p = await person(t, PERSON);
  return {
    t, ...p,
    lock: (days?: number) => asAdmin.mutation(api.adminSecurity.adminSuspendByEmail, { email: PERSON, reason: "spam", ...(days ? { days } : {}) }),
    lift: () => asAdmin.mutation(api.adminSecurity.adminUnsuspendUser, { userId: p.userId }),
    autoLock: () => t.run(async (ctx) => {
      const row = await ctx.db.query("userProfiles").withIndex("by_user_id", (q) => q.eq("userId", p.userId)).unique();
      await ctx.db.patch(row!._id, setSuspension({ reason: "auto: 12 auth failures in 30min", untilMs: Date.now() + 3_600_000 }));
    }),
  };
}

const tell = (t: T, account: string, key: string) =>
  t.run((ctx) => enqueueEvent(ctx, { type: "case.status_changed", key, account, data: { caseNumber: "G-100-26001-000001" } }));
const deliveries = (t: T) => t.run((ctx) => ctx.db.query("webhookDeliveries").collect());
const claim = (t: T) => {
  later();
  return t.mutation(internal.webhookDelivery.claimDue, { now: Date.now(), limit: 25 });
};

describe("an API key", () => {
  it("answers as one we don't recognise while the account is locked, and as before once it's lifted", async () => {
    const { t, keyHash, lock, lift } = await seed();
    const before = await t.query(api.apiKeys.verify, { keyHash });
    expect(before).toMatchObject({ revoked: false });
    await lock();
    expect(await t.query(api.apiKeys.verify, { keyHash })).toBeNull();
    await lift();
    expect(await t.query(api.apiKeys.verify, { keyHash })).toEqual(before);
  });

  it("works again when the lock's days are over, and through the hour's lock", async () => {
    const { t, keyHash, lock, autoLock } = await seed();
    await lock(1);
    expect(await t.query(api.apiKeys.verify, { keyHash })).toBeNull();
    later(86_410_000);
    expect(await t.query(api.apiKeys.verify, { keyHash })).toMatchObject({ revoked: false });
    await autoLock();
    expect(await t.query(api.apiKeys.verify, { keyHash })).toMatchObject({ revoked: false });
  });

  it("can't manage webhooks, in the words any unusable key gets", async () => {
    vi.stubEnv("API_SERVER_SECRET", "door".repeat(12));
    const { t, keyHash, lock } = await seed();
    const ask = (hash: string) => t.mutation(api.webhooks.apiList, { keyHash: hash, serverSecret: "door".repeat(12) });
    const unknown = await ask("0".repeat(64));
    expect(await ask(keyHash)).not.toEqual(unknown);
    await lock();
    expect(await ask(keyHash)).toEqual(unknown);
  });

  it("is dropped from the site's copy when the account is locked", async () => {
    const { t, keyId, lock } = await seed();
    await lock();
    vi.runAllTimers();
    await t.finishInProgressScheduledFunctions();
    expect(posted.some((p) => p.includes("/api/revalidate-api-key") && p.includes(keyId))).toBe(true);
  });
});

describe("webhooks", () => {
  it("queue nothing while the account is locked, so nothing floods out when it's lifted", async () => {
    const { t, account, lock, lift } = await seed();
    const other = await person(t, OTHER);
    await lock();
    expect((await tell(t, account, "a")).deliveries).toBe(0);
    expect((await tell(t, other.account, "b")).deliveries).toBe(1);
    await lift();
    expect((await claim(t)).length).toBe(1);
    expect((await tell(t, account, "c")).deliveries).toBe(1);
    expect((await claim(t)).length).toBe(1);
    expect(await t.run(async (ctx) => (await ctx.db.query("webhookEndpoints").collect()).every((e) => e.pausedAt === undefined))).toBe(true);
  });

  it("skip for good what was already waiting when it comes due under the lock", async () => {
    const { t, account, lock, lift } = await seed();
    await tell(t, account, "a");
    await lock();
    expect(await claim(t)).toEqual([]);
    expect((await deliveries(t)).map((d) => d.status)).toEqual(["failed"]);
    await lift();
    expect(await claim(t)).toEqual([]);
  });

  it("go on through the hour's lock", async () => {
    const { t, account, autoLock } = await seed();
    await autoLock();
    expect((await tell(t, account, "a")).deliveries).toBe(1);
    expect((await claim(t)).length).toBe(1);
  });
});

describe("a calendar address", () => {
  it("is off while the account is locked, and the same address works once it's lifted", async () => {
    const { t, userId, lock, lift, autoLock } = await seed();
    const tokenHash = "c".repeat(64);
    await t.run(async (ctx) => {
      const caseId = await ctx.db.insert("cases", {
        userId, employerName: "Acme, Inc.", beneficiaryIdentifier: "J.D.", positionTitle: "Engineer", caseStatus: "pwd", progressStatus: "working",
        rfiEntries: [], rfeEntries: [], notes: [], isProfessionalOccupation: false, isFavorite: false, priorityLevel: "normal", tags: [],
        calendarSyncEnabled: false, documents: [], recruitmentApplicantsCount: 0, additionalRecruitmentMethods: [], createdAt: 1, updatedAt: 1,
      } as never);
      await ctx.db.insert("calendarFeeds", { userId, caseId, tokenHash, createdAt: 1 } as never);
    });
    const feed = () => t.query(internal.calendarFeeds.feedEvents, { tokenHash });
    expect(await feed()).not.toBeNull();
    await autoLock();
    expect(await feed()).not.toBeNull();
    await lock();
    expect(await feed()).toBeNull();
    await lift();
    expect(await feed()).not.toBeNull();
  });
});
