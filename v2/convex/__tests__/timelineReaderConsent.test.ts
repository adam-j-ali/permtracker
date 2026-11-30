import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { settleScheduled, trackedTestContext as createTestContext } from "../../test-utils/convexSettle";
import { internal } from "../_generated/api";
import { POLICY_CONSENT_VERSION } from "../lib/policyConsent";
import { READER_CONSENT_WINDOW_MS } from "../lib/communityTimeline";

/**
 * The yes a person gives before a timeline save carries what the USCIS account reader found (the box ShareTimeline
 * asks, unticked): the row keeps when it was ticked and the policy version it was given under, written only by a save
 * that carries the tick, kept while the timeline is, and gone with it.
 */

type T = ReturnType<typeof createTestContext>;

const key = (i: number) => i.toString(16).padStart(64, "0");
const ip = (i: number) => (i + 4096).toString(16).padStart(64, "0");
const NOW = Date.UTC(2026, 10, 29, 18, 0, 0);
const originalFetch = global.fetch;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  vi.stubEnv("ADMIN_EMAIL", "admin@consent-test.com");
  vi.stubEnv("DATABASE_URL", "https://example.turso.io");
  vi.stubEnv("DATABASE_AUTH_TOKEN", "stub-token");
  global.fetch = (async () =>
    new Response(JSON.stringify({ results: [] }), { status: 200, headers: { "Content-Type": "application/json" } })) as unknown as typeof fetch;
});
afterEach(async () => {
  await settleScheduled();
  global.fetch = originalFetch;
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

const rows = (t: T) => t.run((ctx) => ctx.db.query("communityTimelines").take(10));

const save = (t: T, i: number, readerConsentAt?: number) =>
  t.mutation(internal.communityTimelines.save, {
    editKeyHash: key(i),
    ipHash: ip(i),
    input: {
      category: "eb2",
      i485FiledOn: "2025-05-01",
      i485Center: "NBC",
      public: false,
      accountEvents: [{ on: "2025-06-01", form: "i485", code: "IAF" }],
    },
    ...(readerConsentAt !== undefined ? { readerConsentAt } : {}),
  });

describe("the account reader's yes on a timeline", () => {
  it("is kept with the time of the tick and the policy version when the save carries it", async () => {
    const t = createTestContext();
    const ticked = NOW - 40_000;
    expect((await save(t, 0, ticked)).ok).toBe(true);
    const [row] = await rows(t);
    expect(row!.readerConsent).toEqual({ at: ticked, version: POLICY_CONSENT_VERSION });
  });

  it("isn't written by a save without the tick", async () => {
    const t = createTestContext();
    expect((await save(t, 0)).ok).toBe(true);
    const [row] = await rows(t);
    expect("readerConsent" in row!).toBe(false);
  });

  it("stays through an edit without a tick, and a new tick replaces it", async () => {
    const t = createTestContext();
    await save(t, 0, NOW - 5_000);
    vi.setSystemTime(NOW + 60_000);
    await save(t, 0);
    expect((await rows(t))[0]!.readerConsent).toEqual({ at: NOW - 5_000, version: POLICY_CONSENT_VERSION });
    await save(t, 0, NOW + 59_000);
    expect((await rows(t))[0]!.readerConsent).toEqual({ at: NOW + 59_000, version: POLICY_CONSENT_VERSION });
  });

  it("takes the server's time for a tick from the future or older than its window", async () => {
    const t = createTestContext();
    await save(t, 0, NOW + 10 * 60_000);
    await save(t, 1, NOW - READER_CONSENT_WINDOW_MS - 1);
    const at = (await rows(t)).map((r) => r.readerConsent?.at);
    expect(at).toEqual([NOW, NOW]);
  });

  it("goes with the timeline when it's removed", async () => {
    const t = createTestContext();
    await save(t, 0, NOW - 1_000);
    expect((await t.mutation(internal.communityTimelines.remove, { editKeyHash: key(0) })).ok).toBe(true);
    expect(await rows(t)).toEqual([]);
  });

  it("isn't written by a save the timeline's own checks refuse", async () => {
    const t = createTestContext();
    const r = await t.mutation(internal.communityTimelines.save, {
      editKeyHash: key(0),
      ipHash: ip(0),
      input: { i485FiledOn: "2004-01-01", public: false },
      readerConsentAt: NOW - 1_000,
    });
    expect(r.ok).toBe(false);
    expect(await rows(t)).toEqual([]);
  });
});

describe("the HTTP layer", () => {
  const post = (t: T, body: unknown) =>
    t.fetch("/timeline/save", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

  it("passes a ticked box through, and refuses a tick that isn't a time", { timeout: 45_000 }, async () => {
    const t = createTestContext();
    const k = "e".repeat(64);
    const body = { key: k, i485FiledOn: "2025-05-01", accountEvents: [{ on: "2025-06-01", form: "i485", code: "IAF" }] };
    expect((await post(t, { ...body, readerConsentAt: "yes" })).status).toBe(400);
    expect((await post(t, { ...body, readerConsentAt: true })).status).toBe(400);
    expect(await rows(t)).toEqual([]);
    const ok = await post(t, { ...body, readerConsentAt: NOW - 2_000 });
    expect(ok.status, await ok.clone().text()).toBe(200);
    expect((await rows(t))[0]!.readerConsent).toEqual({ at: NOW - 2_000, version: POLICY_CONSENT_VERSION });
  });

  it("saves without one, keeping nothing about consent", { timeout: 45_000 }, async () => {
    const t = createTestContext();
    const ok = await post(t, { key: "f".repeat(64), i485FiledOn: "2025-05-01" });
    expect(ok.status).toBe(200);
    expect("readerConsent" in (await rows(t))[0]!).toBe(false);
  });
});
