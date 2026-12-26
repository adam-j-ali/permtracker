/**
 * A new thing an email alert may tell about a follow made before the policy named it (convex/lib/alertUses.ts): never
 * sent before a yes, asked about on an alert that goes anyway, twice at most, and agreed to by the button alone.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { settleScheduled, trackedTestContext as createTestContext } from "../../test-utils/convexSettle";
import { internal } from "../_generated/api";
import { alertUsePurpose, confirmedUnderText } from "../lib/alertUses";
import { makeUnsubscribeToken } from "../lib/unsubscribeToken";
import { RECEIPT_ALERT_COOLDOWN_MS } from "../lib/uscisWatch";
import { addWatcher } from "../lib/uscisWatchStore";

vi.mock("../lib/receiptDateOpen", () => ({ RECEIPT_DATE_ALERT_OPEN: true }));
const seasonal = vi.hoisted(() => ({ on: true }));
vi.mock("../../src/lib/alertChannels", async (original) => ({
  ...(await original<object>()),
  get SEASONAL_MATCHES_OPEN() {
    return seasonal.on;
  },
}));

type T = ReturnType<typeof createTestContext>;
const A = "IOE0000000001";
const PERSON = "person@example.com";
const SECRET = "test-unsubscribe-secret";
const BIO = "Biometrics Appointment Was Scheduled";
const LINE = "Also tell me when USCIS moves the date on the same status:";
const originalFetch = global.fetch;
let sends: { subject: string; html: string; text: string }[] = [];

beforeEach(() => {
  sends = [];
  seasonal.on = true;
  vi.useFakeTimers({ now: new Date("2026-12-20T15:00:00Z") });
  vi.stubEnv("UNSUBSCRIBE_SECRET", SECRET);
  vi.stubEnv("AUTH_RESEND_KEY", "re_test_key");
  vi.stubEnv("BLOCKED_EMAILS", "");
  vi.stubEnv("ALERT_USES_TEXT_DAY", "2026-12-20");
  vi.stubEnv("ALERT_USES_ASK_OPEN", "on");
  global.fetch = (async (_url: unknown, init?: { body?: string }) => {
    sends.push(JSON.parse(init?.body ?? "{}"));
    return new Response(JSON.stringify({ id: "stub" }), { status: 200, headers: { "Content-Type": "application/json" } });
  }) as unknown as typeof fetch;
});
afterEach(async () => {
  await settleScheduled();
  global.fetch = originalFetch;
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

const alerts = () => sends.filter((s) => s.subject.startsWith("USCIS updated"));
const watch = (t: T) =>
  t.run(async (ctx) => {
    const held = await addWatcher(ctx, A);
    await ctx.db.insert("uscisWatches", { email: PERSON, receipt: A, createdAt: Date.now(), confirmedAt: Date.now(), lastAlertedStatus: held?.status });
  });
async function check(t: T, status: string, uscisOn: string) {
  vi.advanceTimersByTime(RECEIPT_ALERT_COOLDOWN_MS + 60_000);
  await t.mutation(internal.uscisAlerts.recordResults, { results: [{ receipt: A, status, group: "waiting" as const, form: "I-485", checkedAt: Date.now(), uscisOn }] });
  await t.finishAllScheduledFunctions(vi.runAllTimers);
}
const consent = (t: T) => t.run((ctx) => ctx.db.query("alertUseConsents").first());
const linkIn = (text: string) => {
  const url = new URL(/https:\/\/\S+\/prefs\/also\S+/.exec(text)![0]);
  return `${url.pathname}${url.search}`;
};

describe("the day a follow was confirmed", () => {
  it("counts only after the text's own day in New York, and never while the day is unset or mistyped", () => {
    const at = (iso: string) => Date.parse(iso);
    expect(confirmedUnderText(at("2026-12-21T04:59:00Z"))).toBe(false);
    expect(confirmedUnderText(at("2026-12-21T05:01:00Z"))).toBe(true);
    expect(confirmedUnderText(undefined)).toBe(false);
    for (const day of ["", "on", "Dec 20"]) {
      vi.stubEnv("ALERT_USES_TEXT_DAY", day);
      expect(confirmedUnderText(at("2027-06-01T12:00:00Z")), day).toBe(false);
    }
  });
});

describe("new dates, for a receipt followed before the text", () => {
  it("aren't emailed until the person says yes, and then only the ones that come after", async () => {
    const t = createTestContext();
    await watch(t);
    await check(t, BIO, "2026-11-03");
    await check(t, BIO, "2026-12-18");
    expect(alerts()).toHaveLength(0);
    // The next alert they'd get anyway asks.
    await check(t, "Interview Was Scheduled", "2026-12-19");
    expect(alerts()).toHaveLength(1);
    expect(alerts()[0]!.text).toContain(LINE);
    expect(alerts()[0]!.html).toContain("yes, tell me");
    await check(t, "Interview Was Scheduled", "2026-12-22");
    expect(alerts()).toHaveLength(1);

    const link = linkIn(alerts()[0]!.text);
    // Opening the link, as a mail scanner does, agrees to nothing.
    const page = await t.fetch(link, { method: "GET" });
    expect(await page.text()).toContain("Yes, tell me");
    expect((await consent(t))!.agreedAt).toBeUndefined();
    expect(await (await t.fetch(link, { method: "POST" })).text()).toContain("from here on");
    expect((await consent(t))!.agreedAt).toEqual(expect.any(Number));
    expect(JSON.stringify(await consent(t))).not.toContain(PERSON);
    expect(await (await t.fetch(link, { method: "POST" })).text()).toContain("already said yes");

    // The date that moved before the yes isn't sent late; the next one is, and nothing asks again.
    await check(t, "Interview Was Scheduled", "2026-12-22");
    expect(alerts()).toHaveLength(1);
    await check(t, "Interview Was Scheduled", "2027-01-05");
    expect(alerts()[1]!.subject).toBe(`USCIS updated ${A}: a new date, January 5, 2027`);
    await check(t, "Case Was Transferred", "2027-01-06");
    expect(alerts()).toHaveLength(3);
    expect(alerts().slice(1).some((s) => s.text.includes(LINE))).toBe(false);
  });

  it("aren't asked about or emailed while the asking is off", async () => {
    vi.stubEnv("ALERT_USES_ASK_OPEN", "");
    const t = createTestContext();
    await watch(t);
    await check(t, BIO, "2026-11-03");
    await check(t, BIO, "2026-12-18");
    await check(t, "Interview Was Scheduled", "2026-12-19");
    expect(alerts()).toHaveLength(1);
    expect(alerts()[0]!.text).not.toContain(LINE);
    expect(await consent(t)).toBeNull();
  });

  it("are asked about twice at most", async () => {
    const t = createTestContext();
    await watch(t);
    for (const status of [BIO, "Status One", "Status Two", "Status Three"]) await check(t, status, "2026-12-01");
    expect(alerts().map((s) => s.text.includes(LINE))).toEqual([true, true, false]);
    expect(await consent(t)).toMatchObject({ shown: 2 });
  });

  it("need no yes on a follow confirmed after the text's day, which is never asked", async () => {
    vi.setSystemTime(new Date("2026-12-22T15:00:00Z"));
    const t = createTestContext();
    await watch(t);
    await check(t, BIO, "2026-11-03");
    await check(t, BIO, "2026-12-18");
    await check(t, "Interview Was Scheduled", "2026-12-19");
    expect(alerts()).toHaveLength(2);
    expect(alerts().some((s) => s.text.includes(LINE))).toBe(false);
    expect(await consent(t)).toBeNull();
  });
});

describe("the link", () => {
  it("answers only the use and the address it was signed for", async () => {
    const t = createTestContext();
    const token = await makeUnsubscribeToken(PERSON, SECRET, alertUsePurpose("seasonalNext"));
    const other = await makeUnsubscribeToken(PERSON, SECRET, "uscis-unsubscribe");
    for (const path of [`token=${encodeURIComponent(token)}&use=receiptDate`, `token=${encodeURIComponent(other)}&use=receiptDate`, "token=forged.sig&use=seasonalNext", `token=${encodeURIComponent(token)}&use=other`, "use=receiptDate"]) {
      for (const method of ["GET", "POST"]) expect((await t.fetch(`/prefs/also?${path}`, { method })).status, `${method} ${path}`).toBe(400);
    }
    expect(await consent(t)).toBeNull();
    expect((await t.fetch(`/prefs/also?token=${encodeURIComponent(token)}&use=seasonalNext`, { method: "POST" })).status).toBe(200);
    expect(await consent(t)).toMatchObject({ use: "seasonalNext", shown: 0 });
  });
});

describe("the application after a seasonal filing", () => {
  const follow = (t: T, caseNumber: string) => t.run((ctx) => ctx.db.insert("caseStatusAlerts", { email: PERSON, caseNumber, createdAt: 1, confirmedAt: 1, lastSeenStatus: "IN PROCESS" }));

  it("is asked about on an older seasonal follow alone, twice at most, and never while its switch is off", async () => {
    const t = createTestContext();
    const ask = async (id: Awaited<ReturnType<typeof follow>>) => t.mutation(internal.alertUses.askAboutNext, { id });
    const order = await follow(t, "JO-A-300-26300-000301");
    seasonal.on = false;
    expect(await ask(order)).toBe(false);
    seasonal.on = true;
    expect(await ask(await follow(t, "P-100-26240-000101"))).toBe(false);
    expect(await ask(await follow(t, "G-100-26240-000101"))).toBe(false);
    // The notice on and the asking off: no question, and none of the two used up.
    vi.stubEnv("ALERT_USES_ASK_OPEN", "");
    expect(await ask(order)).toBe(false);
    vi.stubEnv("ALERT_USES_ASK_OPEN", "on");
    expect([await ask(order), await ask(order), await ask(order)]).toEqual([true, true, false]);
  });
});
