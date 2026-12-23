/**
 * A USCIS form's filing month followed in a Telegram chat (/month): nothing while its switch is off, one message when the
 * sample shows USCIS has reached the month, never a second, the day's sends charged first, and /stop ending it.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { finishScheduledNow, settleScheduled, trackedTestContext as createTestContext } from "../../test-utils/convexSettle";

vi.mock("../../src/lib/alertChannels", async (original) => ({ ...(await original<typeof import("../../src/lib/alertChannels")>()), TELEGRAM_ON: true }));

const { internal } = await import("../_generated/api");
const { TELEGRAM_BUDGETS } = await import("../lib/alertBudgets");
const { webhookSecret } = await import("../lib/telegramDelivery");
const { recordRateLimitAttempt } = await import("../lib/rateLimit");
const { FOLLOW_HOW, STOP_LINE } = await import("../lib/telegramWords");
const { MONTH_OFF_REPLY } = await import("../telegramAlerts");

const TOKEN = "123456:TEST-token";
const CHAT = 987654321;

type T = ReturnType<typeof createTestContext>;
let sent: string[] = [];
let refuse = false;

beforeEach(() => {
  sent = [];
  refuse = false;
  vi.stubGlobal(
    "fetch",
    vi.fn((input: string | URL | Request, init?: RequestInit) => {
      const url = String(input instanceof Request ? input.url : input);
      const method = /^https:\/\/api\.telegram\.org\/bot[^/]+\/(\w+)$/.exec(url)?.[1];
      if (!method) return Promise.reject(new Error(`unexpected fetch ${url}`));
      if (method === "getMe") return Promise.resolve(Response.json({ ok: true, result: { id: 1, is_bot: true, username: "PermTrackerTestBot" } }));
      if (method === "sendMessage") {
        if (refuse) return Promise.resolve(Response.json({ ok: false, error_code: 500, description: "Internal" }, { status: 500 }));
        sent.push(String((JSON.parse(String(init?.body)) as { text: string }).text));
      }
      return Promise.resolve(Response.json({ ok: true, result: true }));
    }),
  );
  vi.stubEnv("TELEGRAM_BOT_TOKEN", TOKEN);
  vi.stubEnv("IP_HASH_SECRET", "test-ip-secret");
  vi.stubEnv("CONVEX_SITE_URL", "https://example.convex.site");
  vi.stubEnv("TELEGRAM_MONTH_OPEN", "on");
  vi.stubEnv("FILING_MONTH_ALERTS_OPEN", "");
});
afterEach(async () => {
  await settleScheduled();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

let updateId = 1;
async function chatSays(t: T, text: string): Promise<string> {
  const update = { update_id: updateId++, message: { message_id: 1, date: 1, text, chat: { id: CHAT, type: "private" }, from: { id: CHAT, is_bot: false } } };
  await t.fetch("/telegram/webhook", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Telegram-Bot-Api-Secret-Token": await webhookSecret(TOKEN) },
    body: JSON.stringify(update),
  });
  await finishScheduledNow(t);
  return sent[sent.length - 1] ?? "";
}
/** A USCIS sample load: the I-765's reached month, with cases held up to December 2026. */
async function load(t: T, reached: string | null, form = "I-765") {
  await t.mutation(internal.monthAlerts.recordReached, { asOf: "2026-12-13", forms: [{ form, reached, newest: "2026-12" }] });
  await finishScheduledNow(t);
}
const open = (t: T) => t.run(async (ctx) => (await ctx.db.query("telegramFollows").collect()).filter((r) => r.closedAt === undefined).map((r) => [r.kind, r.form, r.filingMonth]));

describe("/month", () => {
  it("while the switch is off, follows nothing and sends nothing", async () => {
    const t = createTestContext();
    await load(t, "2026-09");
    await chatSays(t, "/month EAD October 2026");
    expect(await open(t)).toEqual([["month", "I-765", "2026-10"]]);
    vi.stubEnv("TELEGRAM_MONTH_OPEN", "");
    expect(await chatSays(t, "/month I-765 2026-11")).toBe(MONTH_OFF_REPLY);
    expect(await open(t)).toEqual([["month", "I-765", "2026-10"]]);
    const before = sent.length;
    await load(t, "2026-10");
    expect(sent).toHaveLength(before);
    // Its way out works all the same.
    expect(await chatSays(t, "/stop I-765 2026-10")).toMatch(/^Stopped: USCIS reaching I-765s filed online in October 2026\./);
    expect(await open(t)).toEqual([]);
  });

  it("tells the chat once when USCIS reaches the month, then ends", async () => {
    const t = createTestContext();
    await load(t, "2026-09");
    expect(await chatSays(t, "/month I-765 2026-10")).toContain("at least half the I-765s filed online in October 2026 decided");
    const before = sent.length;
    await load(t, "2026-09");
    await load(t, "2026-12", "I-485");
    expect(sent).toHaveLength(before);
    await load(t, "2026-11");
    expect(sent).toHaveLength(before + 1);
    expect(sent[before]).toContain("USCIS has reached I-765s filed online in October 2026");
    expect(sent[before]).toContain("The newest month at least half decided is now November 2026.");
    expect(sent[before]).toContain(STOP_LINE);
    expect(await open(t)).toEqual([]);
    await load(t, "2026-11");
    expect(sent).toHaveLength(before + 1);
  });

  it("answers a month already reached or not held yet, and a form it can't follow, with no follow", async () => {
    const t = createTestContext();
    await load(t, "2026-09");
    expect(await chatSays(t, "/month I-765 2026-08")).toContain("USCIS has already reached I-765s filed online in August 2026");
    expect(await chatSays(t, "/month I-765 2027-03")).toContain("Our sample doesn't hold");
    for (const bad of ["/month", "/month I-765", "/month 2026-10", "/month N-400 2026-10", "/month I-765 2026-10 2026-11", "/month I-765 2026-13"]) {
      expect(await chatSays(t, bad), bad).toBe(FOLLOW_HOW.month);
    }
    expect(await open(t)).toEqual([]);
  });

  it("holds one month a form: a new month replaces it, another form sits beside it, and /list finds each", async () => {
    const t = createTestContext();
    await load(t, "2026-09");
    await load(t, "2026-08", "I-485");
    await chatSays(t, "/month I-765 2026-10");
    await chatSays(t, "/month I-765 2026-11");
    await chatSays(t, "/month September 2026 i485");
    expect(await open(t)).toEqual([["month", "I-765", "2026-11"], ["month", "I-485", "2026-09"]]);
    expect(await chatSays(t, "/list i-485")).toContain("USCIS reaching I-485s filed online in September 2026");
    expect(await chatSays(t, "/list month")).toMatch(/^2 of this chat's 2 alerts match/);
  });

  it("waits for the next load when the day's messages are spent or a send fails, and goes then", async () => {
    const t = createTestContext();
    await load(t, "2026-09");
    await chatSays(t, "/month I-765 2026-10");
    const before = sent.length;
    refuse = true;
    await load(t, "2026-10");
    expect(sent).toHaveLength(before);
    expect(await open(t)).toHaveLength(1);
    refuse = false;
    await t.run(async (ctx) => {
      for (let i = 0; i < TELEGRAM_BUDGETS.send.limit; i++) await recordRateLimitAttempt(ctx, "all", TELEGRAM_BUDGETS.send.key);
    });
    await load(t, "2026-10");
    expect(sent).toHaveLength(before);
    await t.run(async (ctx) => {
      for (const r of await ctx.db.query("rateLimits").collect()) await ctx.db.delete(r._id);
    });
    await load(t, "2026-10");
    expect(sent).toHaveLength(before + 1);
    expect(await open(t)).toEqual([]);
  });
});
