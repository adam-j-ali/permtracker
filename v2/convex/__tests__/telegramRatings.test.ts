import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * A decision's message in Telegram, level with the email (convex/lib/telegramWords.ts): the five rating buttons
 * under it, the review button after them on good news, and the tap's answer through the real webhook (a
 * callback_query): saved once beside the email ratings with no chat id, a second tap changing nothing, a chat's
 * hourly share and the day's cap holding, and the button stopping its spin. Mocked at fetch (Telegram's Bot API) and
 * the public mirror.
 */

const flag = vi.hoisted(() => ({ ratings: true }));
vi.mock("../../src/lib/alertChannels", () => ({
  USCIS_PUSH_ON: false,
  MATCH_CHANNELS_ON: true,
  TELEGRAM_ON: true,
  get TELEGRAM_RATINGS_ON() {
    return flag.ratings;
  },
}));
const one = vi.fn();
const query = vi.fn();
vi.mock("../lib/publicMirror", () => ({ one, query, rows: vi.fn(), placeholders: (n: number) => (n > 0 ? new Array(n).fill("?").join(",") : null) }));

const { settleScheduled, finishScheduledNow, trackedTestContext: createTestContext } = await import("../../test-utils/convexSettle");
const { api, internal } = await import("../_generated/api");
const { webhookSecret } = await import("../lib/telegramDelivery");
const { TELEGRAM_CHAT_RATING_LIMIT, TELEGRAM_RATINGS_DAY } = await import("../lib/alertBudgets");
const { easternDay } = await import("../lib/time");
const { ratingsSince } = await import("../alertRatings");
const { reviewUrlWithRating } = await import("../../src/lib/constants/externalLinks");

type T = ReturnType<typeof createTestContext>;
const TOKEN = "123456:test-token-not-real";
const CHAT = 8080;
const SITE = "https://example.convex.site";
const CASE = "G-100-26100-222222";
const CASE_URL = `https://permtracker.app/perm-case-status?case=${CASE}`;
const ADMIN = "admin@ratings-test.com";

let calls: { method: string; body: Record<string, unknown> }[] = [];
let webhookInfo: Record<string, unknown> = { url: "" };

function fakeFetch(input: string | URL | Request, init?: RequestInit): Promise<Response> {
  const url = String(input instanceof Request ? input.url : input);
  const m = /^https:\/\/api\.telegram\.org\/bot([^/]+)\/(\w+)$/.exec(url);
  if (!m) return Promise.reject(new Error(`unexpected fetch ${url}`));
  const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};
  calls.push({ method: m[2]!, body });
  if (m[2] === "getMe") return Promise.resolve(Response.json({ ok: true, result: { id: 1, is_bot: true, username: "PermTrackerTestBot" } }));
  if (m[2] === "getWebhookInfo") return Promise.resolve(Response.json({ ok: true, result: webhookInfo }));
  return Promise.resolve(Response.json({ ok: true, result: true }));
}

const called = (method: string) => calls.filter((c) => c.method === method).map((c) => c.body);
const ratings = (t: T) => t.run(async (ctx) => ctx.db.query("alertRatings").collect());

/** The keyboard a decided case's message carries, as Telegram hands it back with a tap. */
const KEYBOARD = {
  inline_keyboard: [
    [1, 2, 3, 4, 5].map((n) => ({ text: String(n), callback_data: `rate:${n}:case` })),
    [{ text: "Leave a review", url: reviewUrlWithRating(undefined, "telegram") }],
    [{ text: "Open the case", url: CASE_URL }],
  ],
};

let updateId = 1;
async function post(t: T, update: Record<string, unknown>, secret: string | null = null): Promise<Response> {
  const header = secret ?? (await webhookSecret(TOKEN));
  const res = await t.fetch("/telegram/webhook", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(header ? { "X-Telegram-Bot-Api-Secret-Token": header } : {}) },
    body: JSON.stringify({ update_id: updateId++, ...update }),
  });
  await finishScheduledNow(t);
  return res;
}

/** A tap on one of a message's rating buttons; `secret` "" sends none, any other text sends that. */
function tap(t: T, opts: { score?: number; data?: string; messageId?: number; chat?: number; type?: string; secret?: string } = {}) {
  const chat = opts.chat ?? CHAT;
  return post(t, {
    callback_query: {
      id: `cb-${updateId}`,
      from: { id: chat, is_bot: false, first_name: "Jane" },
      chat_instance: "1",
      data: opts.data ?? `rate:${opts.score ?? 4}:case`,
      message: { message_id: opts.messageId ?? 77, date: 1, chat: { id: chat, type: opts.type ?? "private" }, text: "…", reply_markup: KEYBOARD },
    },
  }, opts.secret ?? null);
}

/** A chat that followed the case, as a decision's message only reaches one. */
async function followed(t: T, chat = CHAT, lastSeenStatus = "ANALYST REVIEW") {
  await t.run(async (ctx) => {
    await ctx.db.insert("telegramFollows", { chatId: String(chat), kind: "case", caseNumber: CASE, lastSeenStatus, failures: 0, createdAt: Date.now() });
  });
}

beforeEach(() => {
  flag.ratings = true;
  calls = [];
  webhookInfo = { url: "" };
  vi.stubGlobal("fetch", vi.fn(fakeFetch));
  vi.stubEnv("TELEGRAM_BOT_TOKEN", TOKEN);
  vi.stubEnv("IP_HASH_SECRET", "test-ip-secret");
  vi.stubEnv("CONVEX_SITE_URL", SITE);
  vi.stubEnv("ALERT_RATING_ENABLED", "1");
  vi.stubEnv("ADMIN_EMAIL", ADMIN);
  one.mockReset();
  query.mockReset();
});

afterEach(async () => {
  await settleScheduled();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("a decided case's message", () => {
  it("carries the five rating buttons, then the review button on good news, then the case's page", async () => {
    // Arrange: a chat told the case was in analyst review, and DOL's record now certified
    const t = createTestContext();
    await followed(t);
    query.mockResolvedValue([
      [{ case_number: CASE, current_status: "CERTIFIED", is_final: 1, filing_date: "2024-05-01", submitted_date: null, employer_name: "Acme Corp", job_title: "Engineer" }],
    ]);
    one.mockResolvedValue({ seen: Date.parse("2026-12-07T15:00:00Z") });
    // Act
    const out = await t.action(internal.telegramSend.sweepCases, {});
    // Assert
    expect(out.sent).toBe(1);
    const [msg] = called("sendMessage");
    expect(String(msg!.text).split("\n")[0]).toBe(`Congratulations! DOL has certified your PERM case, ${CASE}.`);
    expect(String(msg!.text)).toContain("by about"); // the I-140's last day, counted from the day DOL's record moved
    expect(String(msg!.text)).toContain("May 1, 2024"); // the priority date, from DOL's record
    expect(msg!.reply_markup).toEqual(KEYBOARD);
  });

  it("asks for no rating while the email's rating switch is off", async () => {
    vi.stubEnv("ALERT_RATING_ENABLED", "");
    const t = createTestContext();
    await followed(t);
    query.mockResolvedValue([[{ case_number: CASE, current_status: "DENIED", is_final: 1 }]]);
    await t.action(internal.telegramSend.sweepCases, {});
    const [msg] = called("sendMessage");
    expect(msg!.reply_markup).toEqual({ inline_keyboard: [[{ text: "Open the case", url: CASE_URL }]] });
  });

  it("asks for no rating, and answers no tap, until the Privacy Policy describes Telegram ratings; the review ask stays", async () => {
    flag.ratings = false;
    const t = createTestContext();
    await followed(t);
    query.mockResolvedValue([[{ case_number: CASE, current_status: "CERTIFIED", is_final: 1 }]]);
    await t.action(internal.telegramSend.sweepCases, {});
    const [msg] = called("sendMessage");
    expect(msg!.reply_markup).toEqual({ inline_keyboard: [[{ text: "Leave a review", url: reviewUrlWithRating(undefined, "telegram") }], [{ text: "Open the case", url: CASE_URL }]] });
    calls = [];
    await tap(t, { score: 5 });
    expect(await ratings(t)).toEqual([]);
    expect(calls).toEqual([]);
  });
});

describe("a tap on a rating button", () => {
  it("saves the rating once beside the email ratings, with no chat id, and stops the button's spin", async () => {
    // Arrange
    const t = createTestContext();
    await followed(t);
    // Act
    await tap(t, { score: 4 });
    // Assert: the row holds the kind, the score, the day and the channel, and nothing of the chat
    const rows = await ratings(t);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ channel: "telegram", kind: "case", score: 4, day: easternDay(Date.now()), clicks: [{ score: 4, via: "telegram" }] });
    expect(rows[0]!.email).toBeUndefined();
    expect(rows[0]!.caseNumber).toBeUndefined();
    expect(JSON.stringify(rows[0])).not.toContain(String(CHAT));
    expect(called("answerCallbackQuery")).toEqual([{ callback_query_id: expect.any(String), text: "Thanks for rating this alert." }]);
    // The rating row goes; the review button keeps its place, with the stars picked; the case's page stays.
    expect(called("editMessageReplyMarkup")).toEqual([
      {
        chat_id: CHAT,
        message_id: 77,
        reply_markup: { inline_keyboard: [[{ text: "Leave a review", url: reviewUrlWithRating(4, "telegram") }], [{ text: "Open the case", url: CASE_URL }]] },
      },
    ]);
    // Counted in the week's ratings, as the email's are.
    expect((await t.run((ctx) => ratingsSince(ctx, 0))).count).toBe(1);
  });

  it("changes nothing on a second tap of the same message", async () => {
    const t = createTestContext();
    await followed(t);
    await tap(t, { score: 4 });
    const before = await ratings(t);
    calls = [];
    await tap(t, { score: 1 });
    expect(await ratings(t)).toEqual(before);
    expect(called("answerCallbackQuery")[0]).toMatchObject({ text: "You've already rated this alert." });
  });

  it("keeps each message its own rating, so one chat's two decisions are two rows", async () => {
    const t = createTestContext();
    await followed(t);
    await tap(t, { score: 5, messageId: 1 });
    await tap(t, { score: 2, messageId: 2 });
    expect((await ratings(t)).map((r) => r.score).sort()).toEqual([2, 5]);
  });

  it("holds a chat to its hourly share of taps: past it nothing is saved or answered", async () => {
    const t = createTestContext();
    await followed(t);
    const limit = TELEGRAM_CHAT_RATING_LIMIT.limit;
    for (let i = 0; i < limit; i++) await tap(t, { messageId: 100 + i });
    expect(await ratings(t)).toHaveLength(limit);
    calls = [];
    await tap(t, { messageId: 999 });
    expect(await ratings(t)).toHaveLength(limit);
    expect(calls).toEqual([]);
  });

  it("saves nothing from a chat that never followed a case, or once the day's ratings are spent", async () => {
    const t = createTestContext();
    await tap(t);
    expect(await ratings(t)).toEqual([]);
    expect(called("answerCallbackQuery")[0]).toMatchObject({ text: "There's no alert here to rate." });
    expect(called("editMessageReplyMarkup")).toEqual([]);

    await followed(t);
    const action = TELEGRAM_RATINGS_DAY.key;
    await t.run(async (ctx) => {
      for (let i = 0; i < TELEGRAM_RATINGS_DAY.limit; i++) await ctx.db.insert("rateLimits", { identifier: "all", action, key: `${action}:all`, timestamp: Date.now() });
    });
    calls = [];
    await tap(t, { messageId: 5 });
    expect(await ratings(t)).toEqual([]);
    expect(called("answerCallbackQuery")[0]).toMatchObject({ text: "Ratings are paused for today. Thanks for trying." });
  });

  it("is refused without the webhook's secret header, like every update, and saves nothing", async () => {
    const t = createTestContext();
    await followed(t);
    expect((await tap(t, { secret: "" })).status).toBe(401);
    expect((await tap(t, { secret: "wrong" })).status).toBe(401);
    expect(await ratings(t)).toEqual([]);
    expect(calls).toEqual([]);
  });

  it("trusts nothing in a tap past its parsed shape: only our own pages come back as buttons", async () => {
    const t = createTestContext();
    await followed(t);
    await post(t, {
      callback_query: {
        id: "cb-forged",
        from: { id: CHAT, is_bot: false },
        data: "rate:5:case",
        message: {
          message_id: 501,
          date: 1,
          chat: { id: CHAT, type: "private" },
          reply_markup: { inline_keyboard: [[{ text: "Claim a prize", url: "https://evil.example/x" }], [{ text: "Open the case", url: CASE_URL }]] },
        },
      },
    });
    expect(await ratings(t)).toHaveLength(1);
    expect(called("editMessageReplyMarkup")[0]).toMatchObject({ reply_markup: { inline_keyboard: [[{ text: "Open the case", url: CASE_URL }]] } });
  });

  it("ignores a group's tap, a score outside 1 to 5, a kind it doesn't rate, and a button that isn't a rating", async () => {
    const t = createTestContext();
    await followed(t);
    await tap(t, { type: "group" });
    for (const data of ["rate:9:case", "rate:0:case", "rate:4:block", "rate:4", "something:else", "rate:4:case:extra"]) await tap(t, { data });
    expect(await ratings(t)).toEqual([]);
    expect(called("answerCallbackQuery").filter((b) => b.text === "Thanks for rating this alert.")).toEqual([]);
  });

  it("shows on the admin page with its channel and kind, and no person", async () => {
    const t = createTestContext();
    await followed(t);
    await tap(t, { score: 3 });
    const adminId = await t.run(async (ctx) => ctx.db.insert("users", { email: ADMIN }));
    const list = await t.withIdentity({ subject: adminId, email: ADMIN }).query(api.alertRatings.forAdmin, {});
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ channel: "telegram", kind: "case", email: null, caseNumber: null, score: 3, watch: null, review: null });
    expect(list[0]!.clicks[0]).toMatchObject({ via: "telegram", score: 3 });
  });
});

describe("the bot's webhook", () => {
  it("asks Telegram for button taps beside messages, and points again a webhook at another address or that doesn't ask for them", async () => {
    const t = createTestContext();
    webhookInfo = { url: "https://old.example/telegram/webhook", allowed_updates: ["message", "callback_query"] };
    expect(await t.action(internal.telegramSetup.connect, {})).toMatchObject({ ok: true, webhook: "set" });
    expect(called("setWebhook")[0]).toMatchObject({ url: `${SITE}/telegram/webhook`, secret_token: await webhookSecret(TOKEN) });

    calls = [];
    webhookInfo = { url: `${SITE}/telegram/webhook`, allowed_updates: ["message"] };
    expect(await t.action(internal.telegramSetup.connect, {})).toMatchObject({ ok: true, webhook: "set" });
    expect(called("setWebhook")[0]).toMatchObject({ allowed_updates: ["message", "callback_query"] });

    calls = [];
    webhookInfo = { url: `${SITE}/telegram/webhook`, allowed_updates: ["message", "callback_query"] };
    expect(await t.action(internal.telegramSetup.connect, {})).toMatchObject({ ok: true, webhook: "unchanged" });
    expect(called("setWebhook")).toEqual([]);
  });
});
