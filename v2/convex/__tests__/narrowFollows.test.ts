/**
 * The two narrow follows (convex/lib/policyGroups.ts), one country's TPS and USCIS's I-485 counts: only what each names,
 * joined to what an address already follows and never in its place, and refused while its switch is off.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { finishScheduledNow, settleScheduled, trackedTestContext as createTestContext } from "../../test-utils/convexSettle";
import { api, internal } from "../_generated/api";
import { cleanGroups, followsItem, groupWords, withFollowed } from "../lib/policyAlerts";
import { tpsDesignationOf } from "../lib/tps";
import { makeUnsubscribeToken } from "../lib/unsubscribeToken";

const SECRET = "test-unsubscribe-secret";
const WHO = "reader@example.com";
const originalFetch = global.fetch;
let sends: { subject: string; text: string }[] = [];

beforeEach(() => {
  sends = [];
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-22T17:00:00Z"));
  vi.stubEnv("UNSUBSCRIBE_SECRET", SECRET);
  vi.stubEnv("TPS_FOLLOW_OPEN", "on");
  vi.stubEnv("I485_FOLLOW_OPEN", "on");
  vi.stubEnv("CONVEX_SITE_URL", "https://example.convex.site");
  vi.stubEnv("AUTH_RESEND_KEY", "re_test_key");
  vi.stubEnv("BLOCKED_EMAILS", "");
  vi.stubEnv("EMAIL_DAILY_LIMIT", "1600");
  global.fetch = (async (_url: unknown, init?: { body?: string }) => {
    const body = init?.body ? JSON.parse(init.body) : {};
    sends.push({ subject: String(body.subject ?? ""), text: String(body.text ?? "") });
    return new Response(JSON.stringify({ id: "stub" }), { status: 200, headers: { "Content-Type": "application/json" } });
  }) as unknown as typeof fetch;
});
afterEach(async () => {
  await settleScheduled();
  global.fetch = originalFetch;
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

type T = ReturnType<typeof createTestContext>;
const signUp = async (t: T, groups: string[]) => {
  const res = await t.fetch("/policy-alert/subscribe", { method: "POST", body: JSON.stringify({ email: WHO, groups, source: "tps" }) });
  await finishScheduledNow(t);
  return res;
};
const confirm = async (t: T) => t.mutation(internal.policyAlerts.confirmByToken, { token: await makeUnsubscribeToken(WHO, SECRET, "policy-confirm") });
const rowOf = (t: T) => t.run((ctx) => ctx.db.query("policyAlerts").first());
const notice = (n: string, title: string, type = "Notice") => ({ documentNumber: n, type, title, url: `https://www.example.gov/${n}`, day: "2026-12-22" });
const record = async (t: T, ...items: ReturnType<typeof notice>[]) => {
  vi.setSystemTime(Date.now() + 1000);
  await t.mutation(internal.policyAlerts.recordNews, { items });
  await finishScheduledNow(t);
};

describe("what a country's follow hears about", () => {
  it("a TPS notice naming the country, and nothing else", () => {
    const sudan = ["tps:SD"];
    expect(followsItem(sudan, notice("a", "Termination of the Designation of Sudan for Temporary Protected Status"))).toBe(true);
    expect(followsItem(sudan, notice("a", "DHS Terminates Temporary Protected Status for Sudan", "USCIS announcement"))).toBe(true);
    expect(followsItem(sudan, notice("a", "Designation of South Sudan for Temporary Protected Status"))).toBe(false);
    expect(followsItem(sudan, notice("a", "Visa services in Sudan"))).toBe(false);
    expect(followsItem(["rules"], notice("a", "Termination of the Designation of Sudan for Temporary Protected Status"))).toBe(true);
  });

  it("a country whose TPS has ended still hears a notice that names it, and never a court case that names none", () => {
    // The follow says "a notice about that country": a caption with no country in it could be about any of them.
    const venezuela = cleanGroups(["tps:VE"])!;
    expect(tpsDesignationOf("VE")!.status).toBe("terminated");
    expect(followsItem(venezuela, notice("a", "Order on Temporary Protected Status for Venezuela", "Court filing"))).toBe(true);
    const caption = notice("b", "Secretary of Homeland Security, Applicants v. National TPS Alliance", "Court filing");
    expect(followsItem(venezuela, caption)).toBe(false);
    expect(followsItem([...venezuela, "courts"], caption)).toBe(true);
  });

  it("each form changes its own part: a country joins the kinds, new kinds keep the countries", () => {
    expect(withFollowed(["tps:SV"], ["bills", "tps:UA"])).toEqual(["bills", "tps:SV", "tps:UA"]);
    expect(withFollowed(["rules"], ["bills", "tps:UA"])).toEqual(["rules", "tps:UA"]);
    expect(groupWords(["bills", "tps:SV"])).toBe("bills in Congress, and TPS notices for El Salvador");
  });
});

describe("following a country from /tps", () => {
  it("asks first, then emails only that country's notices", async () => {
    const t = createTestContext();
    expect((await signUp(t, ["tps:SV"])).status).toBe(200);
    expect(sends).toHaveLength(1);
    expect(sends[0]!.text).toContain("TPS notices for El Salvador");
    await confirm(t);
    await record(t, notice("u", "Extension of the Designation of Ukraine for Temporary Protected Status"), notice("r", "A rule", "Rule"));
    expect(sends).toHaveLength(1);
    await record(t, notice("s", "Extension of the Designation of El Salvador for Temporary Protected Status"));
    expect(sends).toHaveLength(2);
    expect(sends[1]!.text).toContain("El Salvador");
    expect(sends[1]!.text).toContain("/tps");
  });

  it("keeps the policy kinds someone already follows, and a choice still waiting on its confirmation", async () => {
    const t = createTestContext();
    await signUp(t, ["bills"]);
    await signUp(t, ["tps:SV"]);
    expect(sends).toHaveLength(1);
    expect((await rowOf(t))!.pendingGroups).toEqual(["bills", "tps:SV"]);
    await confirm(t);
    vi.setSystemTime(Date.now() + 3_600_000);
    await signUp(t, ["rules"]);
    await confirm(t);
    expect((await rowOf(t))!.groups).toEqual(["rules", "tps:SV"]);
  });

  it("is refused while the switch is off, and for a country with no designation", async () => {
    expect(cleanGroups(["tps:FR"])).toBeNull();
    const t = createTestContext();
    expect(await t.query(api.policyAlerts.tpsOpen, {})).toBe(true);
    vi.stubEnv("TPS_FOLLOW_OPEN", "");
    expect(await t.query(api.policyAlerts.tpsOpen, {})).toBe(false);
    expect(cleanGroups(["tps:SV"])).toBeNull();
    await signUp(t, ["tps:SV"]);
    expect(await rowOf(t)).toBeNull();
    expect(sends).toEqual([]);
  });

  it("keeps a country already followed when the switch goes off and the kinds change", async () => {
    const t = createTestContext();
    await signUp(t, ["tps:SV"]);
    await confirm(t);
    vi.stubEnv("TPS_FOLLOW_OPEN", "");
    vi.setSystemTime(Date.now() + 3_600_000);
    await signUp(t, ["rules"]);
    await confirm(t);
    expect((await rowOf(t))!.groups).toEqual(["rules", "tps:SV"]);
  });
});

describe("following USCIS's I-485 counts", () => {
  const count = notice("i485-inventory-2026-12-07", "168,500 employment-based I-485s were pending on December 7, 2026", "I-485 inventory");

  it("asks first, then writes only when a count is posted, and never calls it a policy change", async () => {
    const t = createTestContext();
    await signUp(t, ["i485-count"]);
    expect(sends[0]!.subject).toBe("Confirm your I-485 count alert");
    await confirm(t);
    await record(t, notice("r", "A rule", "Rule"));
    expect(sends).toHaveLength(1);
    await record(t, count);
    await record(t, count);
    expect(sends.map((s) => s.subject)).toEqual(["Confirm your I-485 count alert", "USCIS posted a new count of pending I-485s"]);
    expect(sends[1]!.text).toContain(count.title);
    expect(sends.map((s) => s.text).join()).not.toMatch(/policy change/i);
  });

  it("reaches nobody who follows only policy changes", async () => {
    const t = createTestContext();
    await signUp(t, ["rules", "agencies", "bills", "courts"]);
    await confirm(t);
    await record(t, count);
    expect(sends).toHaveLength(1);
  });

  it("joins the kinds and the countries already followed, and is refused while its switch is off", async () => {
    expect(withFollowed(["i485-count"], ["bills", "tps:UA"])).toEqual(["bills", "i485-count", "tps:UA"]);
    expect(withFollowed(["rules"], ["bills", "i485-count"])).toEqual(["rules", "i485-count"]);
    vi.stubEnv("I485_FOLLOW_OPEN", "");
    expect(await createTestContext().query(api.policyAlerts.i485Open, {})).toBe(false);
    expect(cleanGroups(["i485-count"])).toBeNull();
  });
});
