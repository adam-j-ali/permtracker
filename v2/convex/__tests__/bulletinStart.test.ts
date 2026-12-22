import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createTestContext } from "../../test-utils/convex";
import { internal } from "../_generated/api";
import { nextStepsFor } from "../lib/alertNextSteps";
import { bulletinStartUrl } from "../lib/bulletinStartLink";
import { MS_PER_DAY } from "../lib/time";

/** The one-tap link in a certified PERM's email: once, for 30 days, for the confirmed address it went to. */
const SECRET = "test-unsubscribe-secret";
const EMAIL = "reader@example.com";
const NOW = Date.parse("2026-12-22T15:00:00Z");
type Ctx = ReturnType<typeof createTestContext>;

beforeEach(() => {
  vi.stubEnv("UNSUBSCRIBE_SECRET", SECRET);
  vi.stubEnv("BULLETIN_ONE_TAP", "on");
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

const follow = (t: Ctx, more: Record<string, unknown> = {}) =>
  t.run(async (ctx) => ctx.db.insert("caseStatusAlerts", { email: EMAIL, caseNumber: "P-100-26125-868956", confirmedAt: NOW, createdAt: NOW, ...more }));
const link = async (email = EMAIL) => {
  const url = new URL((await bulletinStartUrl(email, SECRET, "2025-06-02", NOW))!);
  return { path: `${url.pathname}${url.search}`, token: url.searchParams.get("token")! };
};
const start = (t: Ctx, token: string, more: Record<string, unknown> = {}) =>
  t.mutation(internal.bulletinStart.start, { token, category: "EB2", country: "india", ...more } as never);
const alerts = (t: Ctx) => t.run(async (ctx) => ctx.db.query("bulletinAlerts").collect());

describe("the one-tap bulletin alert", () => {
  it("turns the alert on for the address the email went to, once", async () => {
    const t = createTestContext();
    await follow(t);
    const { token } = await link();
    expect(await start(t, token, { priorityDate: "2025-06-02" })).toEqual({ kind: "ok" });
    expect(await alerts(t)).toMatchObject([{ email: EMAIL, category: "EB2", country: "india", confirmedAt: NOW, priorityDate: "2025-06-02" }]);
    expect(await start(t, token, { country: "china" })).toEqual({ kind: "used" });
    expect(await alerts(t)).toHaveLength(1);
  });

  it("refuses a link past its 30 days, changed, or for an address that stopped or never confirmed", async () => {
    const t = createTestContext();
    const { token } = await link();
    expect(await start(t, token)).toEqual({ kind: "bad" });
    const id = await follow(t, { confirmedAt: undefined });
    expect(await start(t, token)).toEqual({ kind: "bad" });
    await t.run(async (ctx) => ctx.db.patch(id, { confirmedAt: NOW, unsubscribedAt: NOW }));
    expect(await start(t, token)).toEqual({ kind: "bad" });
    await t.run(async (ctx) => ctx.db.patch(id, { unsubscribedAt: undefined }));
    const [who, at, sig] = token.split(".");
    expect(await start(t, `${who}.${Number(at) + 1}.${sig}`)).toEqual({ kind: "bad" });
    vi.setSystemTime(NOW + 31 * MS_PER_DAY);
    expect(await start(t, token)).toEqual({ kind: "bad" });
    expect(await alerts(t)).toEqual([]);
  });

  it("opening the page spends nothing, and a mistyped date doesn't either", async () => {
    const t = createTestContext();
    await follow(t);
    const { path, token } = await link();
    const html = await (await t.fetch(path, { method: "GET" })).text();
    expect(html).toContain('value="2025-06-02"');
    expect(html).toContain("Email me when it moves");
    expect(await alerts(t)).toEqual([]);
    const body = new URLSearchParams({ category: "EB3", country: "worldwide", pd: "2027-06-02" });
    const again = await (await t.fetch(`/bulletin-alert/start?token=${encodeURIComponent(token)}`, { method: "POST", body })).text();
    expect(again).toContain("can&#39;t be in the future");
    expect(again).toMatch(/value="EB3" selected/);
    body.set("pd", "2025-06-02");
    const done = await (await t.fetch(`/bulletin-alert/start?token=${encodeURIComponent(token)}`, { method: "POST", body })).text();
    expect(done).toContain("on the list");
    expect(await alerts(t)).toHaveLength(1);
  });

  it("stays the public form's link while the switch is off", async () => {
    vi.stubEnv("BULLETIN_ONE_TAP", "");
    expect(await bulletinStartUrl(EMAIL, SECRET, "2025-06-02", NOW)).toBeNull();
    const next = nextStepsFor({ program: "perm", caseNumber: "P-100-26125-868956", status: "CERTIFIED", isFinal: true, approved: true, priorityDate: "2025-06-02", bulletinUrl: null });
    expect(next!.steps.some((s) => s.link?.href.includes("/visa-bulletin?pd=2025-06-02#bulletin-alert"))).toBe(true);
  });
});
