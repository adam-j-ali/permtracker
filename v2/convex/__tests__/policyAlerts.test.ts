/**
 * Following policy changes: nothing before a confirm click, only the kinds picked, only what's recorded after the
 * click, one email an address a day naming everything, the day's pool charged before the send, and the stop links
 * ending it.
 *
 * @module
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { finishScheduledNow, settleScheduled, trackedTestContext as createTestContext } from "../../test-utils/convexSettle";
import { internal } from "../_generated/api";
import { BUDGETS, windowFor } from "../lib/alertBudgets";
import { policyNews, type PolicyNewsItem } from "../lib/policyAlerts";
import { recordRateLimitAttempt } from "../lib/rateLimit";
import { makeUnsubscribeToken } from "../lib/unsubscribeToken";

const SECRET = "test-unsubscribe-secret";
const SERVER = "test-server-secret";
const DAY = 86_400_000;
const WHO = "reader@example.com";
const originalFetch = global.fetch;

type T = ReturnType<typeof createTestContext>;
type Sent = { to: string; subject: string; text: string };

function stub(): Sent[] {
  const sends: Sent[] = [];
  global.fetch = (async (_url: unknown, init?: { body?: string }) => {
    const body = init?.body ? JSON.parse(init.body) : {};
    sends.push({ to: String(body.to ?? ""), subject: String(body.subject ?? ""), text: String(body.text ?? "") });
    return new Response(JSON.stringify({ id: "stub" }), { status: 200, headers: { "Content-Type": "application/json" } });
  }) as unknown as typeof fetch;
  return sends;
}

const alerts = (sends: Sent[]) => sends.filter((s) => !s.subject.startsWith("Confirm "));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-22T01:00:00Z")); // 8 PM Eastern, December 21
  vi.stubEnv("UNSUBSCRIBE_SECRET", SECRET);
  vi.stubEnv("WATCHED_CASES_SECRET", SERVER);
  vi.stubEnv("CONVEX_SITE_URL", "https://example.convex.site");
  vi.stubEnv("AUTH_RESEND_KEY", "re_test_key");
  vi.stubEnv("BLOCKED_EMAILS", "");
  // The paid plan: a policy alert goes at once instead of waiting for the day's bundle.
  vi.stubEnv("EMAIL_DAILY_LIMIT", "1600");
});
afterEach(async () => {
  await settleScheduled();
  global.fetch = originalFetch;
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

const item = (n: string, type = "Rule", over: Partial<PolicyNewsItem> = {}): PolicyNewsItem => ({
  documentNumber: n,
  type,
  title: `Title of ${n}`,
  url: `https://www.example.gov/${n}`,
  day: "2026-12-21",
  ...over,
});

const signUp = async (t: T, groups: string[], email = WHO) => {
  const res = await t.fetch("/policy-alert/subscribe", { method: "POST", body: JSON.stringify({ email, groups, source: "test" }) });
  await finishScheduledNow(t);
  return res;
};
const confirm = async (t: T, email = WHO) =>
  t.mutation(internal.policyAlerts.confirmByToken, { token: await makeUnsubscribeToken(email, SECRET, "policy-confirm") });
const record = async (t: T, ...items: PolicyNewsItem[]) => {
  vi.setSystemTime(Date.now() + 1000);
  await t.mutation(internal.policyAlerts.recordNews, { items });
  await finishScheduledNow(t);
};
const follow = async (t: T, groups: string[], email = WHO) => {
  await signUp(t, groups, email);
  await confirm(t, email);
};
const rowOf = (t: T) => t.run((ctx) => ctx.db.query("policyAlerts").first());

describe("following policy changes", () => {
  it("sends nothing but the confirmation until the click, and then only what's recorded after it", async () => {
    const sends = stub();
    const t = createTestContext();
    expect((await signUp(t, ["rules"])).status).toBe(200);
    await record(t, item("before"));
    expect(alerts(sends)).toEqual([]);
    expect(sends).toHaveLength(1);
    expect(sends[0]!.text).toContain("rules and presidential orders");

    await confirm(t);
    await record(t, item("before"), item("after"));
    expect(alerts(sends)).toHaveLength(1);
    expect(alerts(sends)[0]!.subject).toBe("Final rule: Title of after");
    expect(alerts(sends)[0]!.text).not.toContain("Title of before");
  });

  it("names only the kinds picked, and reads past the rest without an email", async () => {
    const sends = stub();
    const t = createTestContext();
    await follow(t, ["bills"]);
    await record(t, item("r1"), item("c1", "Court opinion"));
    expect(alerts(sends)).toEqual([]);
    expect((await rowOf(t))!.lastSentDay).toBeUndefined();

    await record(t, item("r2"), item("b1", "Bill"));
    expect(alerts(sends)).toHaveLength(1);
    expect(alerts(sends)[0]!.text).toContain("Title of b1");
    expect(alerts(sends)[0]!.text).not.toContain("Title of r2");
  });

  it("sends one email an Eastern day; the rest come together the next day", async () => {
    const sends = stub();
    const t = createTestContext();
    await follow(t, ["rules"]);
    await record(t, item("one"));
    await record(t, item("two"));
    // 11:59 PM Eastern is still that day, though it's already the next one in UTC.
    vi.setSystemTime(new Date("2026-12-22T04:59:00Z"));
    await record(t, item("three"));
    expect(alerts(sends)).toHaveLength(1);

    vi.setSystemTime(new Date("2026-12-22T05:30:00Z"));
    await record(t);
    expect(alerts(sends)).toHaveLength(2);
    expect(alerts(sends)[1]!.subject).toBe("2 new immigration policy changes");
    expect(alerts(sends)[1]!.text).not.toContain("Title of one");
    // The same items sent again by the server's next pass tell nobody twice.
    vi.setSystemTime(new Date("2026-12-23T15:00:00Z"));
    await record(t, item("one"), item("two"), item("three"));
    expect(alerts(sends)).toHaveLength(2);
  });

  it("keeps an address owed when the day's pool is spent, and sends once there's room", async () => {
    const sends = stub();
    const t = createTestContext();
    await follow(t, ["rules"]);
    const spend = () =>
      t.run(async (ctx) => {
        for (let i = 0; i < windowFor("policyAlert").limit; i++) await recordRateLimitAttempt(ctx, "all", BUDGETS.policyAlert.key);
      });
    await spend();
    await record(t, item("held"));
    expect(alerts(sends)).toEqual([]);
    expect((await rowOf(t))!.sendingAt).toBeUndefined();

    vi.setSystemTime(Date.now() + DAY + 60_000);
    await record(t);
    expect(alerts(sends)).toHaveLength(1);
  });

  it("changes the kinds only on a confirm click, and the link in an email ends it for good", async () => {
    const sends = stub();
    const t = createTestContext();
    await follow(t, ["rules"]);
    vi.setSystemTime(Date.now() + DAY);
    await signUp(t, ["courts"]);
    expect((await rowOf(t))!.groups).toEqual(["rules"]);
    await confirm(t);
    expect((await rowOf(t))!.groups).toEqual(["courts"]);

    await record(t, item("c2", "Court opinion"));
    const mail = alerts(sends)[0]!;
    const stop = new URL(/Stop these emails: (\S+)/.exec(mail.text)![1]!);
    expect((await t.fetch(`${stop.pathname}${stop.search}`, { method: "POST" })).status).toBe(200);
    expect((await rowOf(t))!.unsubscribedAt).toBeDefined();
    // An old confirm link can't bring it back.
    expect(await confirm(t)).toBeNull();
    vi.setSystemTime(Date.now() + 2 * DAY);
    await record(t, item("c3", "Court opinion"));
    expect(alerts(sends)).toHaveLength(1);
  });

  it("refuses a sign-up with no kind we offer, and an update without the server's secret", async () => {
    stub();
    const t = createTestContext();
    expect((await signUp(t, ["everything"])).status).toBe(400);
    expect(await rowOf(t)).toBeNull();
    const update = (secret?: string) =>
      t.fetch("/policy-update", {
        method: "POST",
        headers: secret ? { Authorization: `Bearer ${secret}` } : {},
        body: JSON.stringify({ items: [item("x"), item("y", "Unknown kind"), item("z", "Rule", { url: "javascript:alert(1)" })] }),
      });
    expect((await update()).ok).toBe(false);
    expect(await (await update(SERVER)).json()).toMatchObject({ ok: true, stored: 1 });
  });
});

describe("the email's words", () => {
  const links = { stop: "https://permtracker.app/stop", prefs: "https://permtracker.app/prefs" };
  it("cuts a long title in the subject and says how many more are on the page", () => {
    const one = policyNews([item("a", "Rule", { title: "x".repeat(200) })], ["rules"], links, "legal");
    expect(one.subject.length).toBeLessThanOrEqual(78);
    const many = policyNews(Array.from({ length: 20 }, (_, i) => item(`n${i}`)), ["rules", "bills"], links, "legal");
    expect(many.text).toContain("5 more are on the page below.");
    expect(many.text).toContain("You follow rules and presidential orders, and bills in Congress.");
  });
  it("names two filings with one title and day once", () => {
    expect(policyNews([item("a", "Court opinion", { title: "Doe v. Noem" }), item("b", "Court opinion", { title: "Doe v. Noem" })], ["courts"], links, "l").subject).toBe(
      "Court opinion: Doe v. Noem",
    );
  });
});
