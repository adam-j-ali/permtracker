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
const { DAILY_DEFAULTS, DAILY_NOW_PAUSED_REPLY, DAILY_NOW_RETRY_MINUTES, DAILY_NOW_RETRY_REPLY, DAILY_NOW_UNREAD_REPLY } = await import("../lib/telegramDailyParts");
const { DAILY_NOW_FOOT, dailyMessage } = await import("../telegramSend");
const { DAILY_EVENING_HELP } = await import("../lib/telegramDailyParts");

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

/** The messages' words; which figures are underlined is telegramFigures.test.ts's to hold. */
const plain = (html: string) => html.replace(/<\/?u>/g, "");
const sent = () => calls.filter((c) => c.method === "sendMessage").map((c) => plain(String(c.body.text)));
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
const USCIS = { part: "uscis" as const, text: "USCIS, on the receipts we check: 3 decisions dated today, 2 approved.", url: "https://permtracker.app/uscis-decisions" };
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
    expect(sent().pop()).toMatch(/^Each evening you'll get the day's figures:\nOn: Wage determinations/);
  });

  it("changes its parts, refuses a word it doesn't know, and turns off", async () => {
    const t = createTestContext();
    await chatSays(t, "/daily only uscis");
    expect((await rows(t))[0]!.parts).toEqual(["uscis"]);
    await chatSays(t, "/daily +h1b");
    expect((await rows(t))[0]!.parts).toEqual(["lca", "uscis"]);
    await chatSays(t, "/daily +weather");
    expect(sent().pop()).toBe('I don\'t know "weather". The parts are: pwd, perm, lca, seasonal, uscis, bulletin, nvc, consulate, policy, employers, timelines.');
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

  it("sends nothing when the site didn't answer (the owner hears only after the last try, below)", async () => {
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
  const NOW_HEAD = "<b>PERM Tracker</b>, so far on Monday, December 7, 2026";
  const heads = (msg: string) => msg.split("\n\n").map((b) => b.split("\n")[0]);

  it("answers a chat with no evening message with the defaults' figures, and keeps nothing", async () => {
    // Arrange
    const t = createTestContext();
    // Act
    await chatSays(t, "/today");
    // Assert: one message, the default parts the site had, and no row made
    expect(sent()).toHaveLength(1);
    const msg = sent()[0]!;
    const blocks = plain(msg).split("\n\n");
    // Every default part in the road's order, the ones with nothing yet saying so, and how to pick at the end.
    expect(heads(msg)).toEqual([
      NOW_HEAD, "<b>Wage requests</b>", "<b>PERM</b>", "<b>USCIS, on the receipts we check</b>", "<b>Visa bulletin</b>",
      "<b>Rules, courts and notices</b>", "<b>From people waiting</b>", "<b>Pick what shows</b>",
    ]);
    expect(blocks[1]).toBe("<b>Wage requests</b>\nNothing yet today.");
    expect(blocks[2]).toContain(PERM.text);
    expect(blocks[2]).toContain(`<a href="${PERM.url}">`);
    expect(blocks[blocks.length - 1]).toBe(DAILY_NOW_FOOT);
    // Sent in Telegram's HTML, so headings are bold and pages are named, never a bare address.
    expect(calls.find((c) => c.method === "sendMessage")!.body.parse_mode).toBe("HTML");
    expect(msg).not.toMatch(/\n https?:/);
    expect(DAILY_DEFAULTS).toEqual(expect.arrayContaining(["perm", "uscis", "bulletin"]));
    expect(await rows(t)).toEqual([]);
  });

  it("answers with just the parts named, the bulletin even when the evening told it, and changes nothing saved", async () => {
    // Arrange: an evening message on for PERM and the bulletin, already sent today
    const t = createTestContext();
    await chatSays(t, "/daily only perm bulletin");
    await t.action(internal.telegramSend.sweepDaily, {});
    const before = await rows(t);
    expect(before[0]).toMatchObject({ lastSentDay: "2026-12-07", told: { bulletin: "2026-12" } });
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
    expect(sent()).toEqual(['I don\'t know "weather". The parts are: pwd, perm, lca, seasonal, uscis, bulletin, nvc, consulate, policy, employers, timelines.']);
    expect(siteAsked).toBe(0);
    expect(await pool(t, TELEGRAM_BUDGETS.dailyNow.key)).toBe(0);
  });

  it("says plainly, part by part, when nothing asked for has come in today", async () => {
    const t = createTestContext();
    await chatSays(t, "/today lca seasonal");
    expect(sent()[0]!.split("\n\n").slice(1, 3)).toEqual(["<b>H-1B and other LCAs</b>\nNothing yet today.", "<b>H-2A, H-2B and CW-1</b>\nNothing yet today."]);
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

  it("says the figures couldn't be read when the site didn't answer, and names a part it couldn't read", async () => {
    // The site didn't answer.
    const t = createTestContext();
    vi.stubEnv("REVALIDATE_SECRET", "wrong");
    await chatSays(t, "/today");
    // The first failure promises the figures; the tries after it are scheduled (below, one at a time).
    expect(sent()).toEqual([DAILY_NOW_RETRY_REPLY]);
    // The site answered, but couldn't read a part that was asked for: that part says so, the rest are told.
    vi.stubEnv("REVALIDATE_SECRET", "site-secret");
    siteUnread = ["uscis"];
    siteParts = [PERM, BULLETIN];
    calls = [];
    await chatSays(t, "/today perm uscis");
    expect(sent()[0]).toContain(PERM.text);
    expect(sent()[0]).toContain("<b>USCIS, on the receipts we check</b>\nCouldn't be read just now. Ask again in a few minutes.");
    // A part it couldn't read that wasn't asked for doesn't matter.
    calls = [];
    await chatSays(t, "/today perm");
    expect(sent()[0]).toContain(PERM.text);
  });
});

describe("/today when the site doesn't answer: a few tries over the hour", () => {
  const tryAt = (t: T, attempt: number) =>
    t.action(internal.telegramSend.sendDailyNow, { chatId: String(CHAT), parts: ["perm"], attempt });
  const errorsFor = (t: T) =>
    t.run(async (ctx) => (await ctx.db.query("systemErrors").collect()).filter((e) => e.operation === "telegramSend.sendDailyNow.read").length);
  const nextTry = (t: T) =>
    t.run(async (ctx) =>
      (await ctx.db.system.query("_scheduled_functions").collect())
        .filter((f) => f.name.includes("sendDailyNow") && f.state.kind === "pending")
        .map((f) => (f.args[0] as { attempt?: number }).attempt),
    );

  it("promises the figures on the first failure, schedules the next try, and records no error", async () => {
    const t = createTestContext();
    vi.stubEnv("REVALIDATE_SECRET", "wrong");
    await tryAt(t, 0);
    expect(sent()).toEqual([DAILY_NOW_RETRY_REPLY]);
    expect(await nextTry(t)).toEqual([1]);
    expect(await errorsFor(t)).toBe(0);
  });

  it("tries again quietly, and sends the figures once the site answers", async () => {
    const t = createTestContext();
    vi.stubEnv("REVALIDATE_SECRET", "wrong");
    await tryAt(t, 2);
    expect(sent()).toEqual([]);
    expect(await nextTry(t)).toEqual([3]);
    vi.stubEnv("REVALIDATE_SECRET", "site-secret");
    await tryAt(t, 3);
    expect(sent()[0]).toContain(PERM.text);
  });

  it("after the last try fails, says to try later and records one error", async () => {
    const t = createTestContext();
    vi.stubEnv("REVALIDATE_SECRET", "wrong");
    await tryAt(t, DAILY_NOW_RETRY_MINUTES.length);
    expect(sent()).toEqual([DAILY_NOW_UNREAD_REPLY]);
    expect(await nextTry(t)).toEqual([]);
    await finishScheduledNow(t);
    expect(await errorsFor(t)).toBe(1);
  });
});

// Dec 13 2026, 7:40 PM EST: the evening send read the figures once, at 7:40, four minutes into the site's automatic
// Cloudflare defense window, and every chat went without its message that night. It tries again over the hour, as
// /today does, and records an error only when every try failed.
describe("the evening send when the site doesn't answer: a few tries over the hour", () => {
  const sweepAt = (t: T, attempt?: number) =>
    t.action(internal.telegramSend.sweepDaily, attempt === undefined ? {} : { attempt });
  const errorsFor = (t: T) =>
    t.run(async (ctx) => (await ctx.db.query("systemErrors").collect()).filter((e) => e.operation === "telegramSend.sweepDaily").length);
  const nextTry = (t: T) =>
    t.run(async (ctx) =>
      (await ctx.db.system.query("_scheduled_functions").collect())
        .filter((f) => f.name.includes("sweepDaily") && f.state.kind === "pending")
        .map((f) => (f.args[0] as { attempt?: number }).attempt),
    );

  it("schedules the next try on the first failure and records no error", async () => {
    const t = createTestContext();
    await chatSays(t, "/daily");
    vi.stubEnv("REVALIDATE_SECRET", "wrong");
    calls = [];
    const out = await sweepAt(t);
    expect(out.sent).toBe(0);
    expect(await nextTry(t)).toEqual([1]);
    expect(await errorsFor(t)).toBe(0);
  });

  it("sends the evening message once a later try reads the figures", async () => {
    const t = createTestContext();
    await chatSays(t, "/daily");
    vi.stubEnv("REVALIDATE_SECRET", "wrong");
    await sweepAt(t, 2);
    expect(await nextTry(t)).toEqual([3]);
    vi.stubEnv("REVALIDATE_SECRET", "site-secret");
    calls = [];
    const out = await sweepAt(t, 3);
    expect(out.sent).toBe(1);
    expect(sent()[0]).toContain(PERM.text);
  });

  it("records one error only after the last try fails", async () => {
    const t = createTestContext();
    await chatSays(t, "/daily");
    vi.stubEnv("REVALIDATE_SECRET", "wrong");
    await sweepAt(t, DAILY_NOW_RETRY_MINUTES.length);
    expect(await nextTry(t)).toEqual([]);
    await finishScheduledNow(t);
    expect(await errorsFor(t)).toBe(1);
  });

  it("never schedules a try when there is nobody to send to", async () => {
    const t = createTestContext();
    vi.stubEnv("REVALIDATE_SECRET", "wrong");
    await sweepAt(t);
    expect(await nextTry(t)).toEqual([]);
    expect(siteAsked).toBe(0);
  });
});

describe("one chat's message", () => {
  it("is headed by the day, carries each part's link, and ends with how to change it", () => {
    const msg = dailyMessage("2026-12-07", [PERM, USCIS], ["perm", "uscis"], {})!;
    const blocks = plain(msg).split("\n\n");
    expect(blocks[0]).toBe("<b>PERM Tracker</b>, Monday, December 7, 2026");
    expect(blocks[1]).toBe(`<b>PERM</b>\n${PERM.text}\n<a href="${PERM.url}">Open the page</a>`);
    expect(blocks[2]).toBe(`<b>USCIS, on the receipts we check</b>\n${USCIS.text}\n<a href="${USCIS.url}">Open the page</a>`);
    expect(blocks[3]).toBe(DAILY_EVENING_HELP);
  });

  it("words each part from the site's heading, lines and named pages, escaped for Telegram's HTML, and leaves out an empty one", () => {
    const worded = {
      part: "perm" as const, title: "PERM", lines: ["DOL decided 2 cases today: all certified.", "A & B <Co>: 2"], text: "x", url: "https://permtracker.app/x",
      links: [{ label: "Today's PERM decisions", url: "https://permtracker.app/perm-updates/2026-12-07" }, { label: "Bad", url: "javascript:alert(1)" }],
    };
    const empty = { part: "uscis" as const, title: "USCIS, on the receipts we check", lines: ["No decisions dated today yet in our sample."], links: [], empty: true, text: "y", url: "https://permtracker.app/y" };
    const msg = dailyMessage("2026-12-07", [worded, empty], ["perm", "uscis"], {})!;
    expect(msg.split("\n\n")[1]).toBe(
      '<b>PERM</b>\nDOL decided <u>2</u> cases today: all certified.\nA &amp; B &lt;Co&gt;: <u>2</u>\n<a href="https://permtracker.app/perm-updates/2026-12-07">Today\'s PERM decisions</a>',
    );
    expect(msg).not.toContain("USCIS");
    expect(dailyMessage("2026-12-07", [empty], ["uscis"], {})).toBeNull();
  });
});
