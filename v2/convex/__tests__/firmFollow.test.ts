/**
 * Follow a law firm (convex/lib/firmFollow.ts), a kind of the employer follow: closed until its switch is on, told each
 * quarter of DOL's file once, never the quarter it was already in when it confirmed, and stopped by the same link.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { settleScheduled, trackedTestContext as createTestContext } from "../../test-utils/convexSettle";
import { internal } from "../_generated/api";
import { firmFollowKey, firmQuarterSentence, quarterOf, quarterWords } from "../lib/firmFollow";
import { makeUnsubscribeToken } from "../lib/unsubscribeToken";

const SECRET = "test-unsubscribe-secret";
const FIRM = "smith-law-llp";
const originalFetch = global.fetch;

const hrana = (rows: Record<string, string>[]) => {
  const cols = Object.keys(rows[0] ?? {});
  return { type: "ok", response: { type: "execute", result: { cols: cols.map((name) => ({ name })), rows: rows.map((r) => cols.map((c) => ({ type: "text", value: r[c] }))) } } };
};

/** DOL's file ending `asOf`, holding these results for the firm; every email sent is recorded. */
function stub(asOf: string, results: Record<string, number>) {
  const sends: { subject: string; text: string }[] = [];
  const census = JSON.stringify({ asOf: "2026-12-22", pendingTotal: 5, nationwide: { "ANALYST REVIEW": 5 }, minPending: 5, employers: [], logFrom: "2026-08-27", holdMoves: [], decisionMoves: [] });
  global.fetch = (async (url: unknown, init?: { body?: string }) => {
    const body = JSON.parse(init?.body ?? "{}");
    if (String(url).includes("/v2/pipeline")) {
      const out = (body.requests as { type: string; stmt?: { sql: string } }[]).map((r) => {
        const sql = r.stmt?.sql ?? "";
        if (r.type !== "execute") return { type: "ok", response: { type: "close" } };
        if (sql.includes("data_freshness")) return hrana([{ as_of: asOf }]);
        if (sql.includes("FROM perm_docs")) return hrana([{ json: census, computed_at: String(Date.now()) }]);
        if (sql.includes("FROM perm_entities")) return hrana([{ name: "Smith Law LLP" }]);
        if (sql.includes("attorney_slug")) return hrana(Object.entries(results).map(([status, n]) => ({ slug: FIRM, status, n: String(n) })));
        return hrana([]);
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
    DATABASE_URL: "https://example.turso.io", DATABASE_AUTH_TOKEN: "stub", FIRM_FOLLOW_OPEN: "on", WITHHELD_FIRMS: "",
  })) vi.stubEnv(k, v);
});
afterEach(async () => {
  await settleScheduled();
  global.fetch = originalFetch;
  vi.unstubAllEnvs();
});

const ask = (t: ReturnType<typeof createTestContext>) =>
  t.fetch("/employer-alert/subscribe", { method: "POST", body: JSON.stringify({ email: "a@example.com", slug: FIRM, kind: "firm" }) });

describe("following a law firm", () => {
  it("is refused while the switch is off, and for a firm withheld at its request", async () => {
    const t = createTestContext();
    stub("2026-09-30", {});
    vi.stubEnv("FIRM_FOLLOW_OPEN", "");
    expect((await ask(t)).status).toBe(400);
    const direct = await t.mutation(internal.employerAlerts.subscribe, { email: "a@example.com", slug: firmFollowKey(FIRM), employerName: "Smith Law LLP" });
    expect(direct.ok).toBe(false);
    vi.stubEnv("FIRM_FOLLOW_OPEN", "on");
    vi.stubEnv("WITHHELD_FIRMS", `${FIRM}|Smith Law LLP|Law firm||1`);
    expect((await ask(t)).status).toBe(400);
    expect(await t.run((ctx) => ctx.db.query("employerAlerts").collect())).toHaveLength(0);
  });

  it("tells a quarter once, never the one DOL's file already held at the confirm click", async () => {
    const t = createTestContext();
    stub("2026-09-30", { certified: 40 });
    expect((await ask(t)).status).toBe(200);
    const token = await makeUnsubscribeToken("a@example.com", SECRET, "employer-confirm");
    expect(await t.query(internal.employerAlerts.pendingForToken, { token })).toEqual(["firm"]);
    expect((await t.mutation(internal.employerAlerts.confirmByToken, { token }))?.firms).toEqual(["Smith Law LLP"]);
    await settleScheduled();

    const old = stub("2026-09-30", { certified: 40 });
    await t.action(internal.employerAlerts.sweep, {});
    expect(old).toHaveLength(0);

    const sends = stub("2026-12-30", { certified: 12, denied: 1 });
    await t.action(internal.employerAlerts.sweep, {});
    await t.action(internal.employerAlerts.sweep, {});
    expect(sends).toHaveLength(1);
    expect(sends[0]!.subject).toBe("Smith Law LLP: its newest PERM results from DOL");
    expect(sends[0]!.text).toContain("13 of its PERM cases were decided in October to December 2026: 12 certified, 1 denied");
    expect(sends[0]!.text).toContain("/perm-attorneys/smith-law-llp");

    const off = await makeUnsubscribeToken("a@example.com", SECRET, "employer-unsubscribe");
    expect(await t.mutation(internal.employerAlerts.unsubscribeByToken, { token: off })).toBe(true);
    const after = stub("2027-03-31", { certified: 9 });
    await t.action(internal.employerAlerts.sweep, {});
    expect(after).toHaveLength(0);
  });

  it("marks the file it finds as told when the confirm click couldn't, and sends nothing", async () => {
    const t = createTestContext();
    const id = await t.run((ctx) =>
      ctx.db.insert("employerAlerts", { email: "b@example.com", slug: firmFollowKey(FIRM), employerName: "Smith Law LLP", createdAt: 1, confirmedAt: Date.now() }));
    const sends = stub("2026-09-30", { certified: 40 });
    await t.action(internal.employerAlerts.sweep, {});
    expect(sends).toHaveLength(0);
    expect((await t.run((ctx) => ctx.db.get(id)))?.toldMoves).toEqual(["firm|2026-09-30"]);
  });
});

describe("the quarter", () => {
  it("is read from the file's newest decision, which can fall short of the quarter's last day", () => {
    expect(quarterOf("2026-12-30")).toEqual({ start: "2026-10-01", end: "2026-12-31" });
    expect(quarterOf("2026-06-30")).toEqual({ start: "2026-04-01", end: "2026-06-30" });
    expect(quarterOf("2026Q4")).toBeNull();
    expect(quarterWords("2026-03-31")).toBe("January to March 2026");
  });
  it("says nothing for a firm with no case in it", () => {
    expect(firmQuarterSentence({ end: "2026-09-30", certified: 0, denied: 0, withdrawn: 0 })).toBeNull();
    expect(firmQuarterSentence({ end: "2026-09-30", certified: 1, denied: 0, withdrawn: 0 })).toBe("1 of its PERM cases was decided in July to September 2026: 1 certified");
  });
});
