/**
 * Follow an employer's H-1B filings (convex/lib/h1bFollow.ts), a kind of the employer follow: closed until its switch is
 * on, told a whole week once, never one already on the page when it was confirmed, silent when nothing was filed, and
 * kept apart from the same person's follow of the same employer's PERM cases.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { settleScheduled, trackedTestContext as createTestContext } from "../../test-utils/convexSettle";
import { internal } from "../_generated/api";
import { filingWeek, h1bFollowKey, h1bWeekSentence, weekWords } from "../lib/h1bFollow";
import { makeUnsubscribeToken } from "../lib/unsubscribeToken";

const SECRET = "test-unsubscribe-secret";
const EMPLOYER = "acme-robotics-inc";
const originalFetch = global.fetch;

const hrana = (rows: Record<string, string>[]) => {
  const cols = Object.keys(rows[0] ?? {});
  return { type: "ok", response: { type: "execute", result: { cols: cols.map((name) => ({ name })), rows: rows.map((r) => cols.map((c) => ({ type: "text", value: r[c] }))) } } };
};

/** Our check of DOL finished on `checkedOn`, the week holding these LCAs by job title; every email sent is recorded. */
function stub(checkedOn: string, jobs: Record<string, number>, fail = false) {
  const sends: { subject: string; text: string; html: string }[] = [];
  const asked: unknown[][] = [];
  const census = JSON.stringify({ asOf: "2026-12-22", pendingTotal: 5, nationwide: { "ANALYST REVIEW": 5 }, minPending: 5, employers: [], logFrom: "2026-08-27", holdMoves: [], decisionMoves: [] });
  global.fetch = (async (url: unknown, init?: { body?: string }) => {
    const body = JSON.parse(init?.body ?? "{}");
    if (String(url).includes("/v2/pipeline")) {
      const out = (body.requests as { type: string; stmt?: { sql: string; args?: { value: unknown }[] } }[]).map((r) => {
        const sql = r.stmt?.sql ?? "";
        if (r.type !== "execute") return { type: "ok", response: { type: "close" } };
        if (sql.includes("data_freshness")) return hrana([{ as_of: checkedOn }]);
        if (sql.includes("FROM perm_docs")) return hrana([{ json: census, computed_at: String(Date.now()) }]);
        if (sql.includes("employer_other_index")) return hrana([{ name: "Acme Robotics Inc" }]);
        if (sql.includes("lca_case_status")) {
          if (fail) return { type: "error", error: { message: "database is locked" } };
          asked.push((r.stmt?.args ?? []).map((a) => a.value));
          return hrana(Object.entries(jobs).map(([title, n]) => ({ slug: EMPLOYER, title, n: String(n) })));
        }
        return hrana([]);
      });
      return new Response(JSON.stringify({ results: out }), { status: 200 });
    }
    sends.push(body);
    return new Response(JSON.stringify({ id: "stub" }), { status: 200 });
  }) as unknown as typeof fetch;
  return { sends, asked };
}

beforeEach(() => {
  for (const [k, v] of Object.entries({
    UNSUBSCRIBE_SECRET: SECRET, CONVEX_SITE_URL: "https://example.convex.site", AUTH_RESEND_KEY: "re_test_key", BLOCKED_EMAILS: "",
    DATABASE_URL: "https://example.turso.io", DATABASE_AUTH_TOKEN: "stub", H1B_FOLLOW_OPEN: "on", WITHHELD_FIRMS: "",
  })) vi.stubEnv(k, v);
});
afterEach(async () => {
  await settleScheduled();
  global.fetch = originalFetch;
  vi.unstubAllEnvs();
});

type T = ReturnType<typeof createTestContext>;
const ask = (t: T) => t.fetch("/employer-alert/subscribe", { method: "POST", body: JSON.stringify({ email: "a@example.com", slug: EMPLOYER, kind: "h1b" }) });
const follow = (t: T, extra: object = {}) =>
  t.run((ctx) => ctx.db.insert("employerAlerts", { email: "a@example.com", slug: h1bFollowKey(EMPLOYER), employerName: "Acme Robotics Inc", createdAt: 1, confirmedAt: Date.now(), ...extra }));

describe("following an employer's H-1B filings", () => {
  it("is refused while the switch is off, and a follow made before it closed is sent nothing", async () => {
    const t = createTestContext();
    vi.stubEnv("H1B_FOLLOW_OPEN", "");
    const { sends } = stub("2026-12-22", { Engineer: 4 });
    expect((await ask(t)).status).toBe(400);
    expect((await t.mutation(internal.employerAlerts.subscribe, { email: "a@example.com", slug: h1bFollowKey(EMPLOYER), employerName: "Acme" })).ok).toBe(false);
    expect(await t.run((ctx) => ctx.db.query("employerAlerts").collect())).toHaveLength(0);
    await follow(t, { toldMoves: ["h1b|2026-12-13"] });
    await t.action(internal.employerAlerts.sweep, {});
    expect(sends).toHaveLength(0);
  });

  it("tells each new week once, never the week it was confirmed over, and stops by the same link", async () => {
    const t = createTestContext();
    stub("2026-12-22", { Engineer: 4 });
    expect((await ask(t)).status).toBe(200);
    const token = await makeUnsubscribeToken("a@example.com", SECRET, "employer-confirm");
    expect(await t.query(internal.employerAlerts.pendingForToken, { token })).toEqual(["h1b"]);
    expect(await t.mutation(internal.employerAlerts.confirmByToken, { token })).toMatchObject({ h1b: ["Acme Robotics Inc"], groups: [], everyCase: [], firms: [] });
    await settleScheduled();

    const same = stub("2026-12-28", { Engineer: 4 });
    await t.action(internal.employerAlerts.sweep, {});
    expect(same.sends).toHaveLength(0);

    const next = stub("2026-12-29", { "Software Engineer": 9, "Data Engineer": 3, Analyst: 1, Architect: 1 });
    await t.action(internal.employerAlerts.sweep, {});
    await t.action(internal.employerAlerts.sweep, {});
    expect(next.sends).toHaveLength(1);
    expect(next.asked[0]).toEqual([EMPLOYER, "2026-12-21", "2026-12-27"]);
    expect(next.sends[0]!.subject).toBe("14 new H-1B filings by Acme Robotics Inc");
    expect(next.sends[0]!.text).toContain("Filed December 21 to December 27, 2026: 14 new H-1B LCAs: 9 for Software Engineer, 3 for Data Engineer, 1 for Analyst, 1 for other jobs.");
    expect(next.sends[0]!.text).toContain("/perm-employers/acme-robotics-inc");
    expect(next.sends[0]!.text).not.toMatch(/PERM cases/);

    const off = await makeUnsubscribeToken("a@example.com", SECRET, "employer-unsubscribe");
    expect(await t.mutation(internal.employerAlerts.unsubscribeByToken, { token: off })).toBe(true);
    const after = stub("2027-01-05", { Engineer: 4 });
    await t.action(internal.employerAlerts.sweep, {});
    expect(after.sends).toHaveLength(0);
  });

  it("waits for the day's one email when the person follows something else too, on the paid plan as well", async () => {
    const t = createTestContext();
    vi.stubEnv("EMAIL_DAILY_LIMIT", "1600");
    await follow(t, { toldMoves: ["h1b|2026-12-20"] });
    await t.run((ctx) => ctx.db.insert("employerAlerts", { email: "a@example.com", slug: "other-inc", employerName: "Other Inc", createdAt: 1, confirmedAt: Date.now() }));
    const { sends } = stub("2026-12-29", { Engineer: 4 });
    await t.action(internal.employerAlerts.sweep, {});
    expect(sends).toHaveLength(0);
    expect((await t.run((ctx) => ctx.db.query("alertOutbox").collect())).map((r) => [r.status, r.summary.title])).toEqual([["queued", "Acme Robotics Inc"]]);
  });

  it("says nothing for a week with no filing, and asks again after a read that failed", async () => {
    const t = createTestContext();
    const id = await follow(t, { toldMoves: ["h1b|2026-12-20"] });
    const none = stub("2026-12-29", {});
    await t.action(internal.employerAlerts.sweep, {});
    const broken = stub("2026-12-29", { Engineer: 4 }, true);
    await t.action(internal.employerAlerts.sweep, {});
    expect([none.sends.length, broken.sends.length]).toEqual([0, 0]);
    expect((await t.run((ctx) => ctx.db.get(id)))?.toldMoves).toEqual(["h1b|2026-12-20"]);
    const back = stub("2026-12-29", { Engineer: 4 });
    await t.action(internal.employerAlerts.sweep, {});
    expect(back.sends).toHaveLength(1);
  });

  it("is told apart from a follow of the same employer's PERM cases at the confirm click", async () => {
    const t = createTestContext();
    stub("2026-12-22", {});
    await t.run((ctx) => ctx.db.insert("employerAlerts", { email: "a@example.com", slug: EMPLOYER, employerName: "Acme Robotics Inc", createdAt: 1, confirmedAt: 1, scope: "each" }));
    await ask(t);
    const token = await makeUnsubscribeToken("a@example.com", SECRET, "employer-confirm");
    expect(await t.mutation(internal.employerAlerts.confirmByToken, { token })).toMatchObject({ employers: ["Acme Robotics Inc"], h1b: ["Acme Robotics Inc"], everyCase: [] });
  });
});

describe("the week", () => {
  it("is the newest whole Monday to Sunday that ended two days before the check", () => {
    expect(filingWeek("2026-12-22")).toEqual({ start: "2026-12-14", end: "2026-12-20" });
    expect(filingWeek("2026-12-21")).toEqual({ start: "2026-12-07", end: "2026-12-13" });
    expect(filingWeek("2026-12-28")).toEqual({ start: "2026-12-14", end: "2026-12-20" });
    expect(filingWeek("2026-12")).toBeNull();
    expect(weekWords({ start: "2026-12-28", end: "2027-01-03" })).toBe("December 28, 2026 to January 3, 2027");
  });
  it("names the jobs, or only the count when DOL gives none", () => {
    expect(h1bWeekSentence([])).toBeNull();
    expect(h1bWeekSentence([{ title: "Engineer", n: 1 }])).toBe("1 new H-1B LCA: 1 for Engineer");
    expect(h1bWeekSentence([{ title: "", n: 1200 }])).toBe("1,200 new H-1B LCAs");
  });
});
