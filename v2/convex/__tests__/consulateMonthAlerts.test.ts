/**
 * Following a consulate's month (convex/monthAlerts.ts, a `nvc:` key): closed while its own switch is off whatever the
 * filing months' switch says, double opt-in, one email from its own pool, and the stop link ending it.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { finishScheduledNow, settleScheduled, trackedTestContext as createTestContext } from "../../test-utils/convexSettle";
import { BUDGETS } from "../lib/alertBudgets";
import { CONSULATE_MONTH_ALERTS_CLOSED, consulateKey, followableConsulateMonths, parseConsulateUpdate } from "../lib/monthAlerts";
import { recordRateLimitAttempt } from "../lib/rateLimit";
import { makeUnsubscribeToken } from "../lib/unsubscribeToken";

const SECRET = "test-unsubscribe-secret";
const SERVER = "test-server-secret";
const KEY = consulateKey("family", "ciudad-juarez");
const originalFetch = global.fetch;
type T = ReturnType<typeof createTestContext>;

function stub() {
  const sends: { to: string; subject: string; text: string }[] = [];
  global.fetch = (async (_url: unknown, init?: { body?: string }) => {
    const b = init?.body ? JSON.parse(init.body) : {};
    sends.push({ to: String(b.to ?? ""), subject: String(b.subject ?? ""), text: String(b.text ?? "") });
    return new Response(JSON.stringify({ id: "stub" }), { status: 200, headers: { "Content-Type": "application/json" } });
  }) as unknown as typeof fetch;
  return sends;
}

const post = (t: T, path: string, body: unknown, secret?: string) =>
  t.fetch(path, { method: "POST", headers: { "Content-Type": "application/json", ...(secret ? { Authorization: `Bearer ${secret}` } : {}) }, body: JSON.stringify(body) });
const update = (t: T, month: string) => post(t, "/consulate-update", { asOf: "2026-12-08", rows: [["ciudad juarez", "family", month], ["kabul", "family", null]] }, SERVER);
const signUp = (t: T, email: string, form = KEY, month = "2026-10") => post(t, "/month-alert/subscribe", { email, form, month });
const confirm = async (t: T, email: string) =>
  t.fetch(`/month-alert/confirm?token=${encodeURIComponent(await makeUnsubscribeToken(email, SECRET, "month-confirm"))}`, { method: "POST" });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-14T17:00:00Z") });
  vi.stubEnv("UNSUBSCRIBE_SECRET", SECRET);
  vi.stubEnv("WATCHED_CASES_SECRET", SERVER);
  vi.stubEnv("CONVEX_SITE_URL", "https://example.convex.site");
  vi.stubEnv("AUTH_RESEND_KEY", "re_test_key");
  vi.stubEnv("BLOCKED_EMAILS", "");
  vi.stubEnv("FILING_MONTH_ALERTS_OPEN", "on");
  vi.stubEnv("CONSULATE_MONTH_ALERTS_OPEN", "on");
});
afterEach(async () => {
  await settleScheduled();
  vi.useRealTimers();
  global.fetch = originalFetch;
  vi.unstubAllEnvs();
});

describe("while its switch is off", () => {
  it("refuses the sign-up, leaves a staged month unconfirmed, and tells nobody, with filing months on", async () => {
    vi.stubEnv("CONSULATE_MONTH_ALERTS_OPEN", "");
    const t = createTestContext();
    const sends = stub();
    await update(t, "2026-08");
    const res = await signUp(t, "a@example.com");
    expect(res.status).toBe(403);
    expect(((await res.json()) as { message: string }).message).toBe(CONSULATE_MONTH_ALERTS_CLOSED);
    const [staged, live] = await t.run(async (ctx) => [
      await ctx.db.insert("monthAlerts", { email: "a@example.com", form: KEY, month: "2026-10", pendingMonth: "2026-10", createdAt: Date.now() }),
      await ctx.db.insert("monthAlerts", { email: "b@example.com", form: KEY, month: "2026-10", createdAt: Date.now(), confirmedAt: Date.now() }),
    ]);
    await confirm(t, "a@example.com");
    await update(t, "2026-10");
    await finishScheduledNow(t);
    expect(sends).toHaveLength(0);
    const rows = await t.run(async (ctx) => [await ctx.db.get(staged!), await ctx.db.get(live!)]);
    expect(rows.map((r) => [r!.confirmedAt === undefined, r!.answeredAt])).toEqual([[true, undefined], [false, undefined]]);
  });
});

describe("the one email", () => {
  it("goes when State's table reaches the month, from its own pool, and never again", async () => {
    const t = createTestContext();
    const sends = stub();
    await update(t, "2026-08");
    expect((await signUp(t, "c@example.com")).status).toBe(200);
    await finishScheduledNow(t);
    expect(sends).toHaveLength(1);
    expect(sends[0]!.text).toContain("when NVC reaches family preference cases for Ciudad Juarez complete in October 2026");
    expect(await (await confirm(t, "c@example.com")).text()).toContain("NVC reaches family preference cases for Ciudad Juarez");

    // The filing months' pool spent doesn't hold it; its own does, and the next send of the table tells it.
    await t.run(async (ctx) => {
      for (let i = 0; i < BUDGETS.consulateAlert.limit; i++) await recordRateLimitAttempt(ctx, "all", BUDGETS.consulateAlert.key);
    });
    await update(t, "2026-11");
    await finishScheduledNow(t);
    expect(sends).toHaveLength(1);
    await t.run(async (ctx) => {
      for (const r of await ctx.db.query("rateLimits").collect()) await ctx.db.delete(r._id);
      for (let i = 0; i < BUDGETS.monthAlert.limit; i++) await recordRateLimitAttempt(ctx, "all", BUDGETS.monthAlert.key);
    });
    await update(t, "2026-11");
    await finishScheduledNow(t);
    await update(t, "2026-12");
    await finishScheduledNow(t);
    expect(sends).toHaveLength(2);
    expect(sends[1]!.text).toContain("The month it shows is now November 2026.");
    expect(sends[1]!.text).toContain("doesn't say whether the consulate is holding interviews");
    expect(sends[1]!.text).toContain("/consular-posts/ciudad-juarez");
    expect(sends[1]!.text).toContain("/prefs?token=");
  });

  it("is refused at the sign-up for a month reached, one that hasn't come, or a consulate with no month", async () => {
    const t = createTestContext();
    stub();
    await update(t, "2026-08");
    expect((await signUp(t, "d@example.com", KEY, "2026-08")).status).toBe(400);
    expect((await signUp(t, "d@example.com", KEY, "2027-01")).status).toBe(400);
    expect((await signUp(t, "d@example.com", consulateKey("family", "warsaw"))).status).toBe(400);
    expect((await signUp(t, "d@example.com", "nvc:family:<b>x")).status).toBe(400);
    expect(await t.run(async (ctx) => ctx.db.query("monthAlerts").collect())).toHaveLength(0);
  });

  it("is never offered at a consulate holding no interviews, and tells nobody who already follows one", async () => {
    const t = createTestContext();
    const sends = stub();
    const kabul = consulateKey("family", "kabul");
    await post(t, "/consulate-update", { asOf: "2026-12-08", rows: [["kabul", "family", "2026-08"]] }, SERVER);
    const res = await signUp(t, "a@example.com", kabul);
    expect(res.status).toBe(403);
    expect(((await res.json()) as { message: string }).message).toContain("Kabul isn't holding immigrant visa interviews now.");
    await t.run(async (ctx) => {
      await ctx.db.insert("monthAlerts", { email: "b@example.com", form: kabul, month: "2026-10", createdAt: Date.now(), confirmedAt: Date.now() });
    });
    await post(t, "/consulate-update", { asOf: "2026-12-10", rows: [["kabul", "family", "2026-10"]] }, SERVER);
    await finishScheduledNow(t);
    expect(sends).toHaveLength(0);
  });

  it("takes State's table only from the server", async () => {
    const t = createTestContext();
    expect((await post(t, "/consulate-update", { asOf: "2026-12-08", rows: [["accra", "family", "2026-10"]] })).status).toBe(401);
  });
});

describe("the table and the months offered", () => {
  it("keys each consulate as its page is addressed, whichever of State's spellings the page prints", () => {
    const got = parseConsulateUpdate({ asOf: "2026-12-08", rows: [["port - au - prince", "immediate", "2020-08"], ["ait taipei", "family", null], ["kuwait city", "employment", "2026-12"]] });
    expect(got!.forms.map((f) => f.form)).toEqual(["nvc:immediate:port-au-prince", "nvc:family:taipei", "nvc:employment:kuwait-city"]);
    expect(parseConsulateUpdate({ asOf: "2026-12-08", rows: [["accra", "family", "2026-13"]] })).toBeNull();
  });

  it("offers the months after the one reached, up to this one", () => {
    expect(followableConsulateMonths("2026-10", "2026-12")).toEqual(["2026-12", "2026-11"]);
    expect(followableConsulateMonths("2026-12", "2026-12")).toEqual([]);
    expect(followableConsulateMonths(null, "2026-12")).toEqual([]);
  });
});
