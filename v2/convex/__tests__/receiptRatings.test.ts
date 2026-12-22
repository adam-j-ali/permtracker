/**
 * The 1-to-5 row in a receipt's last alert (convex/uscisAlerts.ts): an email with a final status asks, one tap
 * counts, and no receipt number is in the link, the row, the page or the owner's mail.
 *
 * @module
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { settleScheduled, trackedTestContext as createTestContext } from "../../test-utils/convexSettle";
import { internal } from "../_generated/api";
import { ratingLink, receiptRatingLink } from "../alertRatings";
import { makeUnsubscribeToken } from "../lib/unsubscribeToken";
import { addWatcher } from "../lib/uscisWatchStore";

type T = ReturnType<typeof createTestContext>;

const SECRET = "test-secret";
const CHECKER = "checker-secret-0123456789abcdef";
const EMAIL = "waiting@example.com";
const A = "IOE0000000001";
const B = "IOE0000000002";
const PHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Mobile/15E148 Safari/604.1";
const RECEIPT = /[A-Z]{3}\d{10}/i;
const originalFetch = global.fetch;
let sends: { subject?: string; html?: string; text?: string }[] = [];

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubEnv("UNSUBSCRIBE_SECRET", SECRET);
  vi.stubEnv("WATCHED_CASES_SECRET", CHECKER);
  vi.stubEnv("AUTH_RESEND_KEY", "re_test_key");
  vi.stubEnv("BLOCKED_EMAILS", "");
  vi.stubEnv("ALERT_RATING_ENABLED", "1");
  vi.stubEnv("RECEIPT_RATING_OPEN", "on");
  sends = [];
  global.fetch = (async (_url: unknown, init?: { body?: string }) => {
    sends.push(init?.body ? JSON.parse(init.body) : {});
    return new Response(JSON.stringify({ id: "stub" }), { status: 200, headers: { "Content-Type": "application/json" } });
  }) as unknown as typeof fetch;
});
afterEach(async () => {
  await settleScheduled();
  global.fetch = originalFetch;
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

async function movesTo(t: T, moves: [receipt: string, status: string, group: string][]) {
  await t.run(async (ctx) => {
    for (const [receipt] of moves) {
      await addWatcher(ctx, receipt);
      await ctx.db.insert("uscisWatches", { email: EMAIL, receipt, createdAt: 1, confirmedAt: 1, lastAlertedStatus: "Case Was Received" });
    }
  });
  await t.fetch("/uscis-watched/results", {
    method: "POST",
    headers: { Authorization: `Bearer ${CHECKER}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      results: moves.map(([receipt, status, group]) => ({ receipt, status, group, form: "I-485", checkedAt: new Date().toISOString() })),
    }),
  });
  await t.finishAllScheduledFunctions(vi.runAllTimers);
  return sends.find((s) => s.subject?.startsWith("USCIS updated"));
}

const rows = (t: T) => t.run(async (ctx) => ctx.db.query("alertRatings").collect());
const path = async (score?: number) => {
  const url = new URL(await receiptRatingLink(EMAIL, SECRET));
  return `${url.pathname}${url.search}${score ? `&r=${score}` : ""}`;
};
const open = async (t: T, score: number) => t.fetch(await path(score), { method: "GET", redirect: "manual", headers: { "user-agent": PHONE } });

describe("the receipt alert's rating row", () => {
  it("asks once when a receipt's status is final, however many moved, with no receipt number in the link", async () => {
    const mail = await movesTo(createTestContext(), [[A, "Case Was Approved", "approved"], [B, "Case Was Denied", "denied"]]);
    expect(mail?.html?.match(/How useful were these alerts\?/g)).toHaveLength(1);
    expect(mail?.text).toContain("How useful were these alerts? Rate them from 1 to 5: ");
    const links = [...(mail?.html ?? "").matchAll(/href="([^"]*case-alert\/rate[^"]*)"/g)].map((m) => m[1]!);
    expect(links).toHaveLength(5);
    for (const link of links) expect(link).not.toMatch(RECEIPT);
  });

  it("doesn't ask while the case is still going, nor while the switch is off", async () => {
    const going = await movesTo(createTestContext(), [[A, "Fingerprint Fee Was Received", "waiting"]]);
    expect(going?.html).toBeTruthy();
    expect(going?.html).not.toContain("case-alert/rate");
    sends = [];
    for (const [cases, receipts] of [["", "on"], ["1", ""]] as const) {
      sends = [];
      vi.stubEnv("ALERT_RATING_ENABLED", cases);
      vi.stubEnv("RECEIPT_RATING_OPEN", receipts);
      const off = await movesTo(createTestContext(), [[A, "Case Was Approved", "approved"]]);
      expect(off?.html).toBeTruthy();
      expect(off?.html).not.toContain("case-alert/rate");
      expect(off?.text).not.toContain("case-alert/rate");
    }
  });
});

describe("a tap on it", () => {
  it("counts at once and goes on to the review form, keeping the address and the kind and no receipt", async () => {
    const t = createTestContext();
    const res = await open(t, 5);
    expect(res.status).toBe(303);
    expect(res.headers.get("Location")).toMatch(/\/reviews\?rating=5&from=alert-email/);
    const [row] = await rows(t);
    expect(row).toMatchObject({ email: EMAIL, kind: "receipt", score: 5 });
    expect(row?.caseNumber).toBeUndefined();
    expect(JSON.stringify(row)).not.toMatch(RECEIPT);
  });

  it("asks what went wrong after a 1 or 2 with links about receipts, and mails the note without a case", async () => {
    vi.stubEnv("ADMIN_EMAIL", "owner@example.com");
    const t = createTestContext();
    const html = await (await open(t, 2)).text();
    expect(html).toContain("What went wrong?");
    expect(html).toContain("/uscis-case-statuses");
    expect(html).not.toMatch(/perm-case-status|Your case&#39;s page|Your case's page/);
    const res = await t.fetch(await path(), {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", "user-agent": PHONE },
      body: "r=2&note=The+email+came+late",
    });
    expect(res.status).toBe(200);
    const [row] = await rows(t);
    expect(row).toMatchObject({ score: 2, note: "The email came late" });
    expect(await t.query(internal.alertRatings.noteRow, { ratingId: row!._id })).toMatchObject({ kind: "receipt", caseNumber: null });
  });

  it("is one row per person: a second pick replaces the first, and a case's rating stays its own", async () => {
    const t = createTestContext();
    await t.run((ctx) => ctx.db.insert("caseStatusAlerts", { email: EMAIL, caseNumber: "G-100-26010-550166", createdAt: 1, confirmedAt: 1, lastSeenStatus: "CERTIFIED" }));
    await open(t, 3);
    vi.advanceTimersByTime(120_000);
    await open(t, 4);
    const url = new URL(await ratingLink(EMAIL, "G-100-26010-550166", SECRET));
    await t.fetch(`${url.pathname}${url.search}&r=5`, { method: "GET", redirect: "manual", headers: { "user-agent": PHONE } });
    expect((await rows(t)).map((r) => [r.kind ?? "case", r.score])).toEqual([["receipt", 4], ["case", 5]]);
  });

  it("takes only the receipt email's own link: a case alert's token rates no receipt, and the reverse", async () => {
    const t = createTestContext();
    await t.run((ctx) => ctx.db.insert("caseStatusAlerts", { email: EMAIL, caseNumber: "G-100-26010-550166", createdAt: 1, confirmedAt: 1 }));
    const caseToken = encodeURIComponent(await makeUnsubscribeToken(EMAIL, SECRET, "alert-rating"));
    const receiptToken = new URL(await receiptRatingLink(EMAIL, SECRET)).searchParams.get("token")!;
    const go = (token: string, c: string) => t.fetch(`/case-alert/rate?token=${token}&c=${c}&r=5`, { method: "GET", redirect: "manual", headers: { "user-agent": PHONE } });
    expect((await go(caseToken, "receipts")).status).not.toBe(303);
    expect((await go(encodeURIComponent(receiptToken), "G-100-26010-550166")).status).not.toBe(303);
    expect(await rows(t)).toHaveLength(0);
  });
});
