import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The Telegram bot's evening message (/daily): the command's forms through the real webhook, and the evening send:
 * once a day, the parts each chat chose, a bulletin told once, nothing on a day with nothing, the day's budget charged
 * first, and /stop or a blocked bot closing it. Mocked at fetch: Telegram's Bot API and the site's /api/telegram-daily.
 */

vi.mock("../../src/lib/alertChannels", () => ({ USCIS_PUSH_ON: false, MATCH_CHANNELS_ON: true, TELEGRAM_ON: true, TELEGRAM_RATINGS_ON: false }));
vi.mock("../lib/publicMirror", () => ({ one: vi.fn(), query: vi.fn(), rows: vi.fn(), placeholders: () => null }));

const { settleScheduled, finishScheduledNow, trackedTestContext: createTestContext } = await import("../../test-utils/convexSettle");
const { internal } = await import("../_generated/api");
const { TELEGRAM_BUDGETS, TELEGRAM_DAILY_NOW_CHAT_LIMIT } = await import("../lib/alertBudgets");
const { webhookSecret } = await import("../lib/telegramDelivery");
const { DAILY_DEFAULTS, DAILY_NOW_PAUSED_REPLY, DAILY_NOW_UNREAD_REPLY } = await import("../lib/telegramDailyParts");
const { DAILY_NOW_FOOT, dailyMessage } = await import("../telegramSend");

type T = ReturnType<typeof createTestContext>;
const TOKEN = "123456:test-token-not-real";
const CHAT = 5151;
const SITE = "https://example.convex.site";

let calls: { method: string; body: Record<string, unknown> }[] = [];
let telegramAnswer: () => { status: number; json: unknown } = () => ({ status: 200, json: { ok: true, result: true } });
let siteParts: { part: "perm" | "uscis" | "bulletin"; text: string; url: string; key?: string }[] = [];
let siteUnread: string[] = [];
let siteDay = "2026-12-07";
let siteAsked = 0;

function fakeFetch(input: string | URL | Request, init?: RequestInit): Promise<Response> {
  const url = String(input instanceof Request ? input.url : input);
  if (url.endsWith("/api/telegram-daily")) {
    siteAsked++;
    const ok = (init?.headers as Record<string, string> | undefined)?.["x-revalidate-secret"] === "site-secret";
    return Promise.resolve(ok ? Response.json({ day: siteDay, parts: siteParts, unread: siteUnread }) : new Response("no", { status: 403 }));
  }
  const m = /^https:\/\/api\.telegram\.org\/bot([^/]+)\/(\w+)$/.exec(url);
  if (!m) return Promise.reject(new Error(`unexpected fetch ${url}`));
  const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};
  calls.push({ method: m[2]!, body });
  if (m[2] === "getMe") return Promise.resolve(Response.json({ ok: true, result: { id: 1, is_bot: true, username: "PermTrackerTestBot" } }));
  const a = telegramAnswer();
  return Promise.resolve(new Response(JSON.stringify(a.json), { status: a.status, headers: { "Content-Type": "application/json" } }));
}

const sent = () => calls.filter((c) => c.method === "sendMessage").map((c) => String(c.body.text));
const rows = (t: T) => t.run(async (ctx) => ctx.db.query("telegramDaily").collect());

let updateId = 1;
async function chatSays(t: T, text: string, chat = CHAT) {
  const update = { update_id: updateId++, message: { message_id: 1, date: 1, text, chat: { id: chat, type: "private" }, from: { id: chat, is_bot: false } } };
  await t.fetch("/telegram/webhook", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Telegram-Bot-Api-Secret-Token": await webhookSecret(TOKEN) },
    body: JSON.stringify(update),
  });
  await finishScheduledNow(t);
}

const PERM = { part: "perm" as const, text: "PERM: DOL decided 37 cases today: 32 certified, 4 denied, 1 withdrawn.", url: "https://permtracker.app/perm-updates/2026-12-07" };
const USCIS = { part: "uscis" as const, text: "USCIS, in our sample: 3 decisions dated today, 2 approved.", url: "https://permtracker.app/uscis-decisions" };
const BULLETIN = { part: "bulletin" as const, text: "Visa bulletin: the December 2026 bulletin is out.", url: "https://permtracker.app/visa-bulletin", key: "2026-12" };

beforeEach(() => {
  calls = [];
  telegramAnswer = () => ({ status: 200, json: { ok: true, result: true } });
  siteParts = [PERM, USCIS, BULLETIN];
  siteUnread = [];
  siteDay = "2026-12-07";
  siteAsked = 0;
  vi.stubGlobal("fetch", vi.fn(fakeFetch));
  vi.stubEnv("TELEGRAM_BOT_TOKEN", TOKEN);
  vi.stubEnv("IP_HASH_SECRET", "test-ip-secret");
  vi.stubEnv("CONVEX_SITE_URL", SITE);
  vi.stubEnv("REVALIDATE_SECRET", "site-secret");
});

afterEach(async () => {
  await settleScheduled();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("/daily in a chat", () => {
  it("turns the evening message on with the defaults, and says what it will send", async () => {
    const t = createTestContext();
    await chatSays(t, "/daily");
    const [row] = await rows(t);
    expect(row).toMatchObject({ chatId: String(CHAT), parts: DAILY_DEFAULTS });
    expect(sent().pop()).toMatch(/^Each evening you'll get the day's figures:\nOn: PERM decisions/);
  });

  it("changes its parts, refuses a word it doesn't know, and turns off", async () => {
    const t = createTestContext();
    await chatSays(t, "/daily only uscis");
    expect((await rows(t))[0]!.parts).toEqual(["uscis"]);
    await chatSays(t, "/daily +h1b");
    expect((await rows(t))[0]!.parts).toEqual(["lca", "uscis"]);
    await chatSays(t, "/daily +weather");
    expect(sent().pop()).toBe('I don\'t know "weather". The parts are: perm, pwd, lca, seasonal, uscis, bulletin, timelines.');
    expect((await rows(t))[0]!.parts).toEqual(["lca", "uscis"]);
    await chatSays(t, "/daily off");
    expect((await rows(t))[0]!.closedAt).toEqual(expect.any(Number));
    // Back on keeps the chat's choice.
    await chatSays(t, "/daily");
    const back = (await rows(t))[0]!;
    expect(back.parts).toEqual(["lca", "uscis"]);
    expect(back.closedAt).toBeUndefined();
  });

  it("charges starting it like a follow, and refuses once the day's links are spent; changing parts is free", async () => {
    const t = createTestContext();
    const action = TELEGRAM_BUDGETS.link.key;
    const links = () => t.run(async (ctx) => (await ctx.db.query("rateLimits").collect()).filter((r) => r.action === action).length);
    await chatSays(t, "/daily");
    expect(await links()).toBe(1);
    await chatSays(t, "/daily +lca");
    expect(await links()).toBe(1);
    await t.run(async (ctx) => {
      for (let i = 0; i < TELEGRAM_BUDGETS.link.limit; i++) await ctx.db.insert("rateLimits", { identifier: "all", action, key: `${action}:all`, timestamp: Date.now() });
    });
    await chatSays(t, "/daily", 6262);
    expect((await rows(t)).filter((r) => r.chatId === "6262")).toEqual([]);
    expect(sent().pop()).toBe("New Telegram alerts are paused for today. Try again tomorrow.");
  });

  it("ends with /stop, beside every follow", async () => {
    const t = createTestContext();
    await chatSays(t, "/daily");
    await chatSays(t, "/stop");
    expect((await rows(t))[0]!.closedAt).toEqual(expect.any(Number));
  });
});

describe("the evening send", () => {
  it("sends each chat its chosen parts once a day, and a bulletin once", async () => {
    // Arrange: a chat that chose PERM and the bulletin
    const t = createTestContext();
    await chatSays(t, "/daily only perm bulletin");
    calls = [];
    // Act
    const first = await t.action(internal.telegramSend.sweepDaily, {});
    const again = await t.action(internal.telegramSend.sweepDaily, {});
    // Assert
    expect(first.sent).toBe(1);
    expect(again.sent).toBe(0);
    const [msg] = sent();
    expect(msg).toContain(PERM.text);
    expect(msg).toContain(BULLETIN.text);
    expect(msg).not.toContain(USCIS.text);
    // The next day: the same bulletin isn't told again.
    siteDay = "2026-12-08";
    calls = [];
    await t.action(internal.telegramSend.sweepDaily, {});
    expect(sent()[0]).toContain(PERM.text);
    expect(sent()[0]).not.toContain(BULLETIN.text);
  });

  it("sends nothing, and charges nothing, on a day with nothing in the chat's parts", async () => {
    const t = createTestContext();
    await chatSays(t, "/daily only lca");
    calls = [];
    const out = await t.action(internal.telegramSend.sweepDaily, {});
    expect(out.sent).toBe(0);
    expect(sent()).toEqual([]);
    expect((await rows(t))[0]!.lastSentDay).toBeUndefined();
  });

  it("waits, unclaimed, when the day's message budget is spent", async () => {
    const t = createTestContext();
    await chatSays(t, "/daily");
    calls = [];
    const action = TELEGRAM_BUDGETS.daily.key;
    await t.run(async (ctx) => {
      for (let i = 0; i < TELEGRAM_BUDGETS.daily.limit; i++) await ctx.db.insert("rateLimits", { identifier: "all", action, key: `${action}:all`, timestamp: Date.now() });
    });
    const out = await t.action(internal.telegramSend.sweepDaily, {});
    expect(out.sent).toBe(0);
    expect((await rows(t))[0]!.lastSentDay).toBeUndefined();
  });

  it("spends its own day's pool, never the alerts' messages", async () => {
    const t = createTestContext();
    await chatSays(t, "/daily");
    await t.action(internal.telegramSend.sweepDaily, {});
    const pool = (key: string) => t.run(async (ctx) => (await ctx.db.query("rateLimits").collect()).filter((r) => r.action === key).length);
    expect(await pool(TELEGRAM_BUDGETS.daily.key)).toBe(1);
    // The /daily reply itself is the only alert-pool message: the bot's answer in the chat.
    const before = await pool(TELEGRAM_BUDGETS.send.key);
    siteDay = "2026-12-08";
    await t.action(internal.telegramSend.sweepDaily, {});
    expect(await pool(TELEGRAM_BUDGETS.send.key)).toBe(before);
  });

  it("closes the evening message of a chat that blocked the bot", async () => {
    const t = createTestContext();
    await chatSays(t, "/daily");
    telegramAnswer = () => ({ status: 403, json: { ok: false, error_code: 403, description: "Forbidden: bot was blocked by the user" } });
    const out = await t.action(internal.telegramSend.sweepDaily, {});
    expect(out.closed).toBe(1);
    expect((await rows(t))[0]!.closedAt).toEqual(expect.any(Number));
  });

  it("sends nothing when the site didn't answer, and tells the owner", async () => {
    const t = createTestContext();
    await chatSays(t, "/daily");
    vi.stubEnv("REVALIDATE_SECRET", "wrong");
    calls = [];
    const out = await t.action(internal.telegramSend.sweepDaily, {});
    expect(out.sent).toBe(0);
  });
});

describe("/today and /daily now: the figures at once", () => {
  const pool = (t: T, key: string) => t.run(async (ctx) => (await ctx.db.query("rateLimits").collect()).filter((r) => r.action === key).length);
  const NOW_HEAD = "PERM Tracker, so far on Monday, December 7, 2026";

  it("answers a chat with no evening message with the defaults' figures, and keeps nothing", async () => {
    // Arrange
    const t = createTestContext();
    // Act
    await chatSays(t, "/today");
    // Assert: one message, the default parts the site had, and no row made
    expect(sent()).toHaveLength(1);
    expect(sent()[0]!.split("\n\n")).toEqual([NOW_HEAD, `${PERM.text}\n${PERM.url}`, `${USCIS.text}\n${USCIS.url}`, `${BULLETIN.text}\n${BULLETIN.url}`, DAILY_NOW_FOOT]);
    expect(DAILY_DEFAULTS).toEqual(expect.arrayContaining(["perm", "uscis", "bulletin"]));
    expect(await rows(t)).toEqual([]);
  });

  it("answers with just the parts named, the bulletin even when the evening told it, and changes nothing saved", async () => {
    // Arrange: an evening message on for PERM and the bulletin, already sent today
    const t = createTestContext();
    await chatSays(t, "/daily only perm bulletin");
    await t.action(internal.telegramSend.sweepDaily, {});
    const before = await rows(t);
    expect(before[0]).toMatchObject({ lastSentDay: "2026-12-07", lastBulletin: "2026-12" });
    calls = [];
    // Act
    await chatSays(t, "/daily now uscis bulletin");
    await chatSays(t, "/today h1b i485");
    // Assert
    const [first, second] = sent();
    expect(first).toContain(USCIS.text);
    expect(first).toContain(BULLETIN.text);
    expect(first).not.toContain(PERM.text);
    expect(second).toContain(USCIS.text);
    expect(second).not.toContain(BULLETIN.text);
    expect(await rows(t)).toEqual(before);
    // The evening send still counts today as sent.
    expect((await t.action(internal.telegramSend.sweepDaily, {})).sent).toBe(0);
  });

  it("reads an open evening message's parts, and the defaults once it's off, leaving the row as it was", async () => {
    const t = createTestContext();
    await chatSays(t, "/daily only uscis");
    calls = [];
    await chatSays(t, "/today");
    expect(sent()[0]).toContain(USCIS.text);
    expect(sent()[0]).not.toContain(PERM.text);
    await chatSays(t, "/daily off");
    const before = await rows(t);
    calls = [];
    await chatSays(t, "/daily now");
    expect(sent()[0]).toContain(PERM.text);
    expect(sent()[0]).toContain(USCIS.text);
    expect(await rows(t)).toEqual(before);
  });

  it("answers a word it doesn't know as /daily does, asking the site nothing and charging nothing", async () => {
    const t = createTestContext();
    await chatSays(t, "/today weather");
    expect(sent()).toEqual(['I don\'t know "weather". The parts are: perm, pwd, lca, seasonal, uscis, bulletin, timelines.']);
    expect(siteAsked).toBe(0);
    expect(await pool(t, TELEGRAM_BUDGETS.dailyNow.key)).toBe(0);
  });

  it("says plainly when nothing in the parts asked for has come in today", async () => {
    const t = createTestContext();
    await chatSays(t, "/today lca seasonal");
    expect(sent()).toEqual(["Nothing so far today for lca and seasonal. Ask again later, or try /today all."]);
  });

  it("answers a chat a few times an hour, charging its own pool before the site is asked, and says when to ask again", async () => {
    // Arrange
    const t = createTestContext();
    const limit = TELEGRAM_DAILY_NOW_CHAT_LIMIT.limit;
    // Act
    for (let i = 0; i <= limit; i++) await chatSays(t, "/today perm");
    // Assert
    expect(sent().filter((m) => m.includes(PERM.text))).toHaveLength(limit);
    expect(sent()[limit]).toMatch(new RegExp(`^You've asked for the figures ${limit} times in the last hour\\. You can ask again in (1 minute|\\d+ minutes)\\.$`));
    expect(siteAsked).toBe(limit);
    expect(await pool(t, TELEGRAM_BUDGETS.dailyNow.key)).toBe(limit);
    // Neither the evening's pool nor the alerts' is spent on the figures.
    expect(await pool(t, TELEGRAM_BUDGETS.daily.key)).toBe(0);
    expect(await pool(t, TELEGRAM_BUDGETS.send.key)).toBe(1);
    // Another chat isn't held by this one's share.
    calls = [];
    await chatSays(t, "/today perm", 6262);
    expect(sent()[0]).toContain(PERM.text);
  });

  it("refuses once the day's pool is spent, before the site is asked or anything is scheduled", async () => {
    const t = createTestContext();
    const action = TELEGRAM_BUDGETS.dailyNow.key;
    await t.run(async (ctx) => {
      for (let i = 0; i < TELEGRAM_BUDGETS.dailyNow.limit; i++) await ctx.db.insert("rateLimits", { identifier: "all", action, key: `${action}:all`, timestamp: Date.now() });
    });
    await chatSays(t, "/today");
    expect(sent()).toEqual([DAILY_NOW_PAUSED_REPLY]);
    expect(siteAsked).toBe(0);
  });

  it("says the figures couldn't be read, and never sends half a message", async () => {
    // The site didn't answer.
    const t = createTestContext();
    vi.stubEnv("REVALIDATE_SECRET", "wrong");
    await chatSays(t, "/today");
    expect(sent()).toEqual([DAILY_NOW_UNREAD_REPLY]);
    expect(DAILY_NOW_UNREAD_REPLY).toBe("The figures couldn't be read just now; try again in a few minutes.");
    // The site answered, but couldn't read a part that was asked for: the same, never the rest alone.
    vi.stubEnv("REVALIDATE_SECRET", "site-secret");
    siteUnread = ["uscis"];
    calls = [];
    await chatSays(t, "/today perm uscis");
    expect(sent()).toEqual([DAILY_NOW_UNREAD_REPLY]);
    // A part it couldn't read that wasn't asked for doesn't matter.
    calls = [];
    await chatSays(t, "/today perm");
    expect(sent()[0]).toContain(PERM.text);
  });
});

describe("one chat's message", () => {
  it("is headed by the day, carries each part's link, and ends with how to change it", () => {
    const msg = dailyMessage("2026-12-07", [PERM, USCIS], ["perm", "uscis"], null)!;
    expect(msg.split("\n\n")).toEqual([
      "PERM Tracker, Monday, December 7, 2026",
      `${PERM.text}\n${PERM.url}`,
      `${USCIS.text}\n${USCIS.url}`,
      "Change what you get with /daily. /stop stops every message.",
    ]);
  });
});
