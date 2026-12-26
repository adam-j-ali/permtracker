/**
 * A new date under the same USCIS status (convex/lib/receiptDates.ts): told once per later day, by the receipt alert's
 * own email, and nothing kept or sent while its switch is off.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { settleScheduled, trackedTestContext as createTestContext } from "../../test-utils/convexSettle";
import { internal } from "../_generated/api";
import { addWatcher } from "../lib/uscisWatchStore";
import { RECEIPT_ALERT_COOLDOWN_MS } from "../lib/uscisWatch";

const open = vi.hoisted(() => ({ value: true }));
vi.mock("../lib/receiptDateOpen", () => ({
  get RECEIPT_DATE_ALERT_OPEN() {
    return open.value;
  },
}));

type T = ReturnType<typeof createTestContext>;
const A = "IOE0000000001";
const B = "IOE0000000002";
const PERSON = "person@example.com";
const OTHER = "other@example.com";
const BIO = "Biometrics Appointment Was Scheduled";
const originalFetch = global.fetch;
let sends: { subject: string; html: string; text: string; to: string | string[] }[] = [];

beforeEach(() => {
  open.value = true;
  sends = [];
  vi.useFakeTimers({ now: new Date("2026-12-20T15:00:00Z") });
  vi.stubEnv("UNSUBSCRIBE_SECRET", "test-unsubscribe-secret");
  vi.stubEnv("AUTH_RESEND_KEY", "re_test_key");
  vi.stubEnv("BLOCKED_EMAILS", "");
  vi.stubEnv("USCIS_RECEIPT_HISTORY", "on");
  // Every follow here is made after the text naming new dates; convex/__tests__/alertUses.test.ts has the older ones.
  vi.stubEnv("ALERT_USES_TEXT_DAY", "2026-12-19");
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

async function watch(t: T, email: string, receipt: string) {
  await t.run(async (ctx) => {
    const held = await addWatcher(ctx, receipt);
    await ctx.db.insert("uscisWatches", { email, receipt, createdAt: Date.now(), confirmedAt: Date.now(), lastAlertedStatus: held?.status, lastAlertedOn: held?.uscisOn });
  });
}

/** One check: each receipt with its status and the day printed, then everything it scheduled. */
async function check(t: T, ...rows: [receipt: string, status: string, uscisOn?: string][]) {
  await t.mutation(internal.uscisAlerts.recordResults, {
    results: rows.map(([receipt, status, uscisOn]) => ({ receipt, status, group: "waiting" as const, form: "I-485", checkedAt: Date.now(), ...(uscisOn ? { uscisOn } : {}) })),
  });
  await t.finishAllScheduledFunctions(vi.runAllTimers);
}
const later = () => vi.advanceTimersByTime(RECEIPT_ALERT_COOLDOWN_MS + 60_000);
const alerts = () => sends.filter((s) => s.subject.startsWith("USCIS updated"));
const rows = (t: T) => t.run(async (ctx) => ({ watch: (await ctx.db.query("uscisWatches").first())!, receipt: (await ctx.db.query("uscisReceipts").first())!, steps: await ctx.db.query("uscisReceiptSteps").collect() }));

describe("a new date on the same status", () => {
  it("tells the watcher once per new day, in the words of what USCIS did", async () => {
    const t = createTestContext();
    await watch(t, PERSON, A);
    await check(t, [A, BIO, "2026-11-03"]);
    expect(alerts()).toHaveLength(0);
    later();
    await check(t, [A, BIO, "2026-12-18"]);
    expect(alerts()).toHaveLength(1);
    const mail = alerts()[0]!;
    expect(mail.subject).toBe(`USCIS updated ${A}: a new date, December 18, 2026`);
    expect(mail.text).toContain("USCIS put a new date, December 18, 2026, on the same status.");
    expect(mail.text).toContain("Date before: November 3, 2026");
    expect(mail.html).toContain("USCIS put a new date, December 18, 2026, on the same status.");
    expect(mail.html + mail.text).not.toMatch(/changed the status of your receipt|is now:|How useful were/);
    later();
    await check(t, [A, BIO, "2026-12-18"]);
    expect(alerts()).toHaveLength(1);
    expect((await rows(t)).steps.map((s) => s.uscisOn)).toEqual(["2026-11-03", "2026-12-18"]);
  });

  it("says nothing for an earlier day, a missing day, or a day it goes back to", async () => {
    const t = createTestContext();
    await watch(t, PERSON, A);
    await check(t, [A, BIO, "2026-12-10"]);
    for (const day of ["2026-12-01", undefined, "2026-12-10"]) {
      later();
      await check(t, [A, BIO, day]);
    }
    expect(alerts()).toHaveLength(0);
    expect((await rows(t)).receipt.uscisOn).toBe("2026-12-10");
  });

  it("takes the first day seen under a known status as the baseline", async () => {
    const t = createTestContext();
    await watch(t, PERSON, A);
    await check(t, [A, BIO]);
    later();
    await check(t, [A, BIO, "2026-12-18"]);
    expect(alerts()).toHaveLength(0);
    expect((await rows(t)).watch.lastAlertedOn).toBe("2026-12-18");
  });

  it("emails nobody on the first check after it's switched on, however many already watch", async () => {
    open.value = false;
    const t = createTestContext();
    for (const [who, receipt] of [[PERSON, A], [PERSON, B], [OTHER, B]] as const) await watch(t, who, receipt);
    await check(t, [A, BIO, "2026-11-03"], [B, BIO, "2026-11-04"]);
    later();
    // USCIS moved both days while it was off.
    await check(t, [A, BIO, "2026-12-01"], [B, BIO, "2026-12-02"]);
    open.value = true;
    later();
    await check(t, [A, BIO, "2026-12-18"], [B, BIO, "2026-12-19"]);
    expect(alerts()).toHaveLength(0);
    later();
    await check(t, [A, BIO, "2026-12-18"], [B, BIO, "2026-12-20"]);
    expect(alerts().map((s) => [s.to].flat()[0]).sort()).toEqual([OTHER, PERSON]);
  });

  it("gives a change of status its own email, and its day is the next baseline", async () => {
    const t = createTestContext();
    await watch(t, PERSON, A);
    await check(t, [A, BIO, "2026-11-03"]);
    later();
    await check(t, [A, "Interview Was Scheduled", "2026-12-18"]);
    expect(alerts().map((s) => s.subject)).toEqual([`USCIS updated ${A}: Interview Was Scheduled`]);
    const told = (await rows(t)).watch.lastAlertedAt;
    later();
    await check(t, [A, "Interview Was Scheduled", "2026-12-18"]);
    expect(alerts()).toHaveLength(1);
    later();
    await check(t, [A, "Interview Was Scheduled", "2026-12-20"]);
    expect(alerts()).toHaveLength(2);
    // When they heard of the status stays as it was: the daily report and the notes after good news read it.
    expect((await rows(t)).watch).toMatchObject({ lastAlertedAt: told, lastAlertedOn: "2026-12-20" });
  });

  it("holds a second day until the cooldown passes, then the retry run sends it", async () => {
    const t = createTestContext();
    await watch(t, PERSON, A);
    await check(t, [A, BIO, "2026-11-03"]);
    later();
    await check(t, [A, BIO, "2026-12-18"]);
    await check(t, [A, BIO, "2026-12-19"]);
    expect(alerts()).toHaveLength(1);
    later();
    await t.mutation(internal.uscisAlerts.sendDue, {});
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(alerts().map((s) => s.subject.split(": ")[1])).toEqual(["a new date, December 18, 2026", "a new date, December 19, 2026"]);
  });

  it("puts one address's receipts in one email, each said as what it is", async () => {
    const t = createTestContext();
    await watch(t, PERSON, A);
    await watch(t, PERSON, B);
    await watch(t, OTHER, A);
    await check(t, [A, BIO, "2026-11-03"], [B, BIO, "2026-11-03"]);
    later();
    await check(t, [A, BIO, "2026-12-18"], [B, "Interview Was Scheduled", "2026-12-18"]);
    expect(alerts()).toHaveLength(2);
    const both = alerts().find((s) => String(s.to).includes(PERSON))!;
    expect(both.text).toContain("USCIS updated 2 of your receipts.");
    expect(both.text).toContain("Date now: December 18, 2026");
    expect(both.text).toContain("Interview Was Scheduled");
    expect(String(alerts().find((s) => String(s.to).includes(OTHER))!.text)).not.toContain(B);
  });

  it("keeps no day and sends nothing while it's switched off", async () => {
    open.value = false;
    const t = createTestContext();
    await watch(t, PERSON, A);
    await check(t, [A, BIO, "2026-11-03"]);
    later();
    await check(t, [A, BIO, "2026-12-18"]);
    expect(alerts()).toHaveLength(0);
    const kept = await rows(t);
    expect(kept.receipt.uscisOn).toBeUndefined();
    expect(kept.watch.lastAlertedOn).toBeUndefined();
    expect(kept.steps).toHaveLength(1);
  });
});
