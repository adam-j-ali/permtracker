/**
 * Follow an immigration court (convex/lib/courtFollow.ts), a kind of the employer follow: closed until its switch is on,
 * told once when EOIR's file moves its figures, never the file it was confirmed over, and silent when nothing moved.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { settleScheduled, trackedTestContext as createTestContext } from "../../test-utils/convexSettle";
import { internal } from "../_generated/api";
import { courtFollowKey, courtMonthKey, courtMoveSentence, courtSubject, lastToldCourt } from "../lib/courtFollow";
import { makeUnsubscribeToken } from "../lib/unsubscribeToken";

const SECRET = "test-unsubscribe-secret";
const COURT = "miami-florida";
const NAME = "Miami, Florida immigration court";
const originalFetch = global.fetch;

const doc = (json: string) => ({ type: "ok", response: { type: "execute", result: { cols: [{ name: "json" }, { name: "computed_at" }], rows: [[{ type: "text", value: json }, { type: "text", value: String(Date.now()) }]] } } });
const none = { type: "ok", response: { type: "execute", result: { cols: [], rows: [] } } };

/** EOIR's file dated `asOf` with the court's two figures; every email sent is recorded. */
function stub(asOf: string, pending: number, median: number | null, fail = false) {
  const sends: { subject: string; text: string; html: string }[] = [];
  const census = JSON.stringify({ asOf: "2026-12-22", pendingTotal: 5, nationwide: { "ANALYST REVIEW": 5 }, minPending: 5, employers: [], logFrom: "2026-08-27", holdMoves: [], decisionMoves: [] });
  const courts = JSON.stringify({ as_of: asOf, fy: 2026, courts: [{ code: "MIA", name: "MIAMI, FLORIDA", city: "MIAMI", state: "FL", pending, median_days: median, received_by_fy: {}, completed_by_fy: { 2026: 10 } }] });
  global.fetch = (async (url: unknown, init?: { body?: string }) => {
    const body = JSON.parse(init?.body ?? "{}");
    if (String(url).includes("/v2/pipeline")) {
      const out = (body.requests as { type: string; stmt?: { sql: string } }[]).map((r) => {
        const sql = r.stmt?.sql ?? "";
        if (r.type !== "execute") return { type: "ok", response: { type: "close" } };
        if (sql.includes("eoir_courts")) return fail ? { type: "error", error: { message: "database is locked" } } : doc(courts);
        return sql.includes("FROM perm_docs") ? doc(census) : none;
      });
      return new Response(JSON.stringify({ results: out }), { status: 200 });
    }
    sends.push(body);
    return new Response(JSON.stringify({ id: "stub" }), { status: 200 });
  }) as unknown as typeof fetch;
  return sends;
}

beforeEach(() => {
  for (const [k, v] of Object.entries({
    UNSUBSCRIBE_SECRET: SECRET, CONVEX_SITE_URL: "https://example.convex.site", AUTH_RESEND_KEY: "re_test_key", BLOCKED_EMAILS: "",
    DATABASE_URL: "https://example.turso.io", DATABASE_AUTH_TOKEN: "stub", COURT_FOLLOW_OPEN: "on", WITHHELD_FIRMS: "",
  })) vi.stubEnv(k, v);
});
afterEach(async () => {
  await settleScheduled();
  global.fetch = originalFetch;
  vi.unstubAllEnvs();
});

type T = ReturnType<typeof createTestContext>;
const ask = (t: T, slug = COURT) => t.fetch("/employer-alert/subscribe", { method: "POST", body: JSON.stringify({ email: "a@example.com", slug, kind: "court" }) });
const follow = (t: T, toldMoves?: string[]) =>
  t.run((ctx) => ctx.db.insert("employerAlerts", { email: "a@example.com", slug: courtFollowKey(COURT), employerName: NAME, createdAt: 1, confirmedAt: Date.now(), toldMoves }));
const OCTOBER = courtMonthKey({ asOf: "2026-10-31", pending: 1300, median: 800, fy: 2026 });

describe("following an immigration court", () => {
  it("is refused while the switch is off, and a follow made before it closed is sent nothing", async () => {
    const t = createTestContext();
    vi.stubEnv("COURT_FOLLOW_OPEN", "");
    const sends = stub("2026-11-30", 1200, 800);
    expect((await ask(t)).status).toBe(400);
    expect((await t.mutation(internal.employerAlerts.subscribe, { email: "a@example.com", slug: courtFollowKey(COURT), employerName: NAME })).ok).toBe(false);
    expect(await t.run((ctx) => ctx.db.query("employerAlerts").collect())).toHaveLength(0);
    await follow(t, [OCTOBER]);
    await t.action(internal.employerAlerts.sweep, {});
    expect(sends).toHaveLength(0);
  });

  it("takes only a court we list, tells a newer file once, never the one it was confirmed over, and stops by its link", async () => {
    const t = createTestContext();
    stub("2026-10-31", 1300, 800);
    expect((await ask(t, "atlantis")).status).toBe(400);
    expect((await ask(t)).status).toBe(200);
    const token = await makeUnsubscribeToken("a@example.com", SECRET, "employer-confirm");
    expect(await t.query(internal.employerAlerts.pendingForToken, { token })).toEqual(["court"]);
    const page = `/employer-alert/confirm?token=${encodeURIComponent(token)}`;
    expect(await (await t.fetch(page)).text()).toContain("Follow this court?");
    expect(await (await t.fetch(page, { method: "POST" })).text()).toContain(`We'll write when the immigration courts' monthly file moves the figures at the ${NAME}.`);
    expect(await t.mutation(internal.employerAlerts.confirmByToken, { token })).toMatchObject({ courts: [NAME], groups: [], firms: [], h1b: [], already: true, pages: [{ label: "See the court's page" }] });
    await settleScheduled();

    const same = stub("2026-10-31", 1300, 800);
    await t.action(internal.employerAlerts.sweep, {});
    expect(same).toHaveLength(0);

    const next = stub("2026-11-30", 1250, 814);
    await t.action(internal.employerAlerts.sweep, {});
    await t.action(internal.employerAlerts.sweep, {});
    expect(next).toHaveLength(1);
    expect(next[0]!.subject).toBe("Miami, Florida immigration court: 50 fewer cases waiting");
    expect(next[0]!.text).toContain("EOIR's file dated November 30, 2026: 1,250 cases waiting, 50 fewer than on October 31, 2026. The typical wait for a decision is 814 days in FY2026, 14 days longer than then.");
    expect(next[0]!.text).toContain("/immigration-courts/miami-florida");
    expect(next[0]!.text).toContain("Stop employer, law firm and immigration court alerts");
    expect(next[0]!.text).not.toMatch(/PERM cases/);

    const off = await makeUnsubscribeToken("a@example.com", SECRET, "employer-unsubscribe");
    expect(await t.mutation(internal.employerAlerts.unsubscribeByToken, { token: off })).toBe(true);
    const after = stub("2026-12-31", 900, 700);
    await t.action(internal.employerAlerts.sweep, {});
    expect(after).toHaveLength(0);
  });

  it("says nothing for a file that moved nothing, and asks again after a read that failed", async () => {
    const t = createTestContext();
    const id = await follow(t, [OCTOBER]);
    const still = stub("2026-11-30", 1300, 800);
    await t.action(internal.employerAlerts.sweep, {});
    const broken = stub("2026-12-31", 1100, 800, true);
    await t.action(internal.employerAlerts.sweep, {});
    expect([still.length, broken.length]).toEqual([0, 0]);
    expect((await t.run((ctx) => ctx.db.get(id)))?.toldMoves).toEqual([OCTOBER]);
    const back = stub("2026-12-31", 1100, 800);
    await t.action(internal.employerAlerts.sweep, {});
    expect(back).toHaveLength(1);
  });
});

describe("what moved", () => {
  const was = { asOf: "2026-10-31", pending: 1300, median: 800, fy: 2026 };

  it("reads the newest month told back from its key", () => {
    expect(lastToldCourt(["court|bad", courtMonthKey({ ...was, asOf: "2026-09-30" }), OCTOBER, "h1b|2026-12-13"])).toEqual(was);
    expect(lastToldCourt([courtMonthKey({ ...was, median: null })])?.median).toBeNull();
    expect(lastToldCourt(undefined)).toBeNull();
  });

  it("names the day it compares with, and never compares two years' medians as a rise", () => {
    expect(courtMoveSentence(was, { ...was, pending: 1 })).toBeNull();
    expect(courtMoveSentence(was, { ...was, asOf: "2026-11-30", median: 799 })).toBe("The typical wait for a decision is 799 days in FY2026, 1 day shorter than on October 31, 2026");
    expect(courtMoveSentence(was, { ...was, asOf: "2026-11-30", median: 900, fy: 2027 })).toBe("The typical wait for a decision is 900 days in FY2027. It was 800 days in FY2026");
    expect(courtSubject("Miami", was, { ...was, pending: 1301 })).toBe("Miami: 1 more case waiting");
    expect(courtSubject("Miami", was, { ...was, median: 1 })).toBe("Miami: its typical wait moved");
  });
});
