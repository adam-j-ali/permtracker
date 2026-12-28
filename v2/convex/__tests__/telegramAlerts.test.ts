import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Telegram alerts beside email (convex/telegramAlerts.ts, convex/telegramSend.ts, convex/telegramSetup.ts,
 * convex/lib/telegramRoutes.ts): the switch that keeps them off, the one-time link and its guards in the order the
 * public-endpoint checklist wants, the webhook's secret header, the two things a chat can do (start with a code, and
 * /stop), every kind's send through the one sender with its budget charged first, and every way a follow ends.
 * Mocked at fetch (Telegram's Bot API) and the public mirror; the switch is flipped per test.
 */

const flag = vi.hoisted(() => ({ on: true }));
vi.mock("../../src/lib/alertChannels", () => ({
  USCIS_PUSH_ON: false,
  MATCH_CHANNELS_ON: true,
  get TELEGRAM_ON() {
    return flag.on;
  },
  TELEGRAM_RATINGS_ON: false,
}));
const one = vi.fn();
const query = vi.fn();
vi.mock("../lib/publicMirror", () => ({ one, query, rows: vi.fn(), placeholders: (n: number) => (n > 0 ? new Array(n).fill("?").join(",") : null) }));

const { settleScheduled, finishScheduledNow, trackedTestContext: createTestContext } = await import("../../test-utils/convexSettle");
const { internal } = await import("../_generated/api");
const { FOLLOWS_PER_CHAT, TELEGRAM_BUDGETS, TELEGRAM_CHAT_REPLY_LIMIT } = await import("../lib/alertBudgets");
const { WATCHED_RECEIPTS_CAP } = await import("../lib/uscisWatch");
const { webhookSecret } = await import("../lib/telegramDelivery");
const { EXPIRED_REPLY, HELP_REPLY, STOPPED_REPLY, STOP_LINE, UNKNOWN_REPLY } = await import("../lib/telegramWords");
const { parseChatText } = await import("../telegramAlerts");
const { TELEGRAM_CHAT_FOLLOW_LIMIT } = await import("../lib/alertBudgets");

type T = ReturnType<typeof createTestContext>;

const TOKEN = "123456:test-token-not-real";
const BOT = "PermTrackerTestBot";
const R = "EAC3512345678";
const R2 = "IOE0000000011";
const BLOCK = "IOE09366";
const CASE = "G-100-26100-111111";
const CHAT = 4242;
const SITE = "https://example.convex.site";

type Call = { method: string; body: Record<string, unknown> };
let calls: Call[] = [];
/** What Telegram answers each method with; a test swaps one out to make it fail. */
let answer: (method: string, body: Record<string, unknown>) => { status: number; json: unknown } = () => ({ status: 200, json: { ok: true, result: true } });

function telegramFetch(input: string | URL | Request, init?: RequestInit): Promise<Response> {
  const url = String(input instanceof Request ? input.url : input);
  const m = /^https:\/\/api\.telegram\.org\/bot([^/]+)\/(\w+)$/.exec(url);
  if (!m) return Promise.reject(new Error(`unexpected fetch ${url}`));
  // eslint-disable-next-line security/detect-possible-timing-attacks -- a test fake choosing its answer by the token it was handed
  if (m[1] !== TOKEN) return Promise.resolve(new Response(JSON.stringify({ ok: false, error_code: 401, description: "Unauthorized" }), { status: 401 }));
  const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};
  calls.push({ method: m[2]!, body });
  if (m[2] === "getMe") return Promise.resolve(Response.json({ ok: true, result: { id: 1, is_bot: true, username: BOT } }));
  const a = answer(m[2]!, body);
  return Promise.resolve(new Response(JSON.stringify(a.json), { status: a.status, headers: { "Content-Type": "application/json" } }));
}

const sent = () => calls.filter((c) => c.method === "sendMessage").map((c) => c.body as { chat_id: number; text: string; reply_markup?: unknown });
/** The newest message sent (no `Array.prototype.at`: Convex's tsconfig stops at ES2021). */
const lastSent = () => {
  const all = sent();
  return all[all.length - 1]!;
};
const follows = (t: T) =>t.run(async (ctx) => ctx.db.query("telegramFollows").collect());
const links = (t: T) => t.run(async (ctx) => ctx.db.query("telegramLinks").collect());
const held = (t: T, receipt = R) =>
  t.run(async (ctx) => ctx.db.query("uscisReceipts").withIndex("by_receipt", (q) => q.eq("receipt", receipt)).first());
/** A pool's charges: the limiter stores the pool's name as `action` (its `key` is `action:identifier`). */
const budgetRows = (t: T, action: string) => t.run(async (ctx) => (await ctx.db.query("rateLimits").collect()).filter((x) => x.action === action));
const spend = (t: T, action: string, n: number) =>
  t.run(async (ctx) => {
    for (let i = 0; i < n; i++) await ctx.db.insert("rateLimits", { identifier: "all", action, key: `${action}:all`, timestamp: Date.now() });
  });

const post = (t: T, path: string, body: unknown) =>
  t.fetch(path, { method: "POST", headers: { "Content-Type": "application/json", Origin: "https://permtracker.app" }, body: JSON.stringify(body) });

/** Ask for a link the way the form does; returns the one-time code from the t.me address. */
async function linkCode(t: T, path: string, body: Record<string, string>): Promise<string> {
  const res = await post(t, path, body);
  expect(res.status).toBe(200);
  const out = (await res.json()) as { ok: boolean; url: string };
  const m = /^https:\/\/t\.me\/PermTrackerTestBot\?start=([A-Za-z0-9_-]{32})$/.exec(out.url);
  expect(m, out.url).not.toBeNull();
  return m![1]!;
}

let updateId = 1;
async function chatSays(t: T, text: string, opts: { chat?: number; type?: string; secret?: string | null } = {}) {
  const secret = opts.secret === undefined ? await webhookSecret(TOKEN) : opts.secret;
  const update = {
    update_id: updateId++,
    message: {
      message_id: 1,
      date: 1,
      text,
      chat: { id: opts.chat ?? CHAT, type: opts.type ?? "private", first_name: "Jane", username: "jane_example" },
      from: { id: opts.chat ?? CHAT, is_bot: false, first_name: "Jane", username: "jane_example" },
    },
  };
  const res = await t.fetch("/telegram/webhook", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(secret ? { "X-Telegram-Bot-Api-Secret-Token": secret } : {}) },
    body: JSON.stringify(update),
  });
  await finishScheduledNow(t);
  return res;
}

const result = (receipt: string, status: string, group: "waiting" | "approved" | "none" = "waiting", checkedAt = Date.now()) => ({
  receipt,
  status,
  group,
  form: "I-485",
  checkedAt,
});

/** A chat following receipt R2, linked through the form and the bot. */
async function followReceipt(t: T, receipt = R2, chat = CHAT) {
  const code = await linkCode(t, "/uscis-alert/telegram", { receipt });
  await chatSays(t, `/start ${code}`, { chat });
}

beforeEach(() => {
  flag.on = true;
  calls = [];
  answer = () => ({ status: 200, json: { ok: true, result: true } });
  vi.stubGlobal("fetch", vi.fn(telegramFetch));
  vi.stubEnv("TELEGRAM_BOT_TOKEN", TOKEN);
  vi.stubEnv("IP_HASH_SECRET", "test-ip-secret");
  vi.stubEnv("CONVEX_SITE_URL", SITE);
  one.mockReset();
  query.mockReset();
});

afterEach(async () => {
  await settleScheduled();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("the link a form makes", () => {
  it("is refused while the switch is off, before anything is written", async () => {
    flag.on = false;
    const t = createTestContext();
    expect((await post(t, "/uscis-alert/telegram", { receipt: R })).status).toBe(404);
    expect((await post(t, "/case-alert/telegram", { caseNumber: CASE })).status).toBe(404);
    expect(await links(t)).toHaveLength(0);
    expect(await t.run(async (ctx) => ctx.db.query("rateLimits").take(5))).toHaveLength(0);
  });

  it("carries a one-time code and never what it follows, and keeps only the code's hash", async () => {
    const t = createTestContext();
    const code = await linkCode(t, "/uscis-alert/telegram", { receipt: R });
    const rows = await links(t);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ kind: "receipt", receipt: R });
    expect(rows[0]!.codeHash).toHaveLength(64);
    expect(JSON.stringify(rows[0])).not.toContain(code);
    expect(rows[0]!.expiresAt - rows[0]!.createdAt).toBe(60 * 60 * 1000);
  });

  it("is made for every kind that can push", async () => {
    const t = createTestContext();
    await linkCode(t, "/case-alert/telegram", { caseNumber: CASE });
    await linkCode(t, "/block-alert/telegram", { block: BLOCK, form: "I-765" });
    await linkCode(t, "/bulletin-alert/telegram", { category: "EB2", country: "india" });
    expect((await links(t)).map((l) => l.kind).sort()).toEqual(["block", "bulletin", "case"]);
  });

  it("refuses a bad number, block or line before charging any limit", async () => {
    const t = createTestContext();
    expect((await post(t, "/uscis-alert/telegram", { receipt: "hello" })).status).toBe(400);
    expect((await post(t, "/case-alert/telegram", { caseNumber: "nope" })).status).toBe(400);
    expect((await post(t, "/block-alert/telegram", { block: "XYZ" })).status).toBe(400);
    expect((await post(t, "/bulletin-alert/telegram", { category: "EB9", country: "india" })).status).toBe(400);
    expect((await post(t, "/uscis-alert/telegram", { receipt: "x".repeat(41) })).status).toBe(400);
    expect(await t.run(async (ctx) => ctx.db.query("rateLimits").take(5))).toHaveLength(0);
    expect(await links(t)).toHaveLength(0);
  });

  it("refuses a new receipt when the beta is full, spending nothing", async () => {
    const t = createTestContext();
    await t.run(async (ctx) => ctx.db.insert("uscisWatchMeta", { key: "main", receipts: WATCHED_RECEIPTS_CAP }));
    const res = await post(t, "/uscis-alert/telegram", { receipt: R2 });
    expect(res.status).toBe(503);
    expect(await links(t)).toHaveLength(0);
    expect(await budgetRows(t, TELEGRAM_BUDGETS.link.key)).toHaveLength(0);
  });

  it("charges the day's link budget last, so a refusal leaves no link behind", async () => {
    const t = createTestContext();
    await spend(t, TELEGRAM_BUDGETS.link.key, TELEGRAM_BUDGETS.link.limit);
    const res = await post(t, "/uscis-alert/telegram", { receipt: R });
    expect(res.status).toBe(429);
    expect(await links(t)).toHaveLength(0);
  });
});

describe("the bot's webhook", () => {
  it("answers 404 without a token and 401 without its secret header, doing nothing", async () => {
    const t = createTestContext();
    const code = await linkCode(t, "/uscis-alert/telegram", { receipt: R2 });
    expect((await chatSays(t, `/start ${code}`, { secret: null })).status).toBe(401);
    expect((await chatSays(t, `/start ${code}`, { secret: "wrong" })).status).toBe(401);
    vi.stubEnv("TELEGRAM_BOT_TOKEN", "");
    expect((await chatSays(t, `/start ${code}`, { secret: "anything" })).status).toBe(404);
    expect(await follows(t)).toHaveLength(0);
    expect(sent()).toHaveLength(0);
  });

  it("links the chat to what the code follows, once, and drops the name Telegram sends", async () => {
    const t = createTestContext();
    const code = await linkCode(t, "/uscis-alert/telegram", { receipt: R2 });
    expect((await chatSays(t, `/start ${code}`)).status).toBe(200);
    const rows = await follows(t);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ kind: "receipt", receipt: R2, chatId: String(CHAT) });
    expect(JSON.stringify(rows[0])).not.toMatch(/Jane|jane_example/);
    expect(await links(t)).toHaveLength(0);
    // Held for the checker like an email watch.
    expect((await held(t, R2))?.watchers).toBe(1);
    expect(sent()).toHaveLength(1);
    expect(sent()[0]!.chat_id).toBe(CHAT);
    expect(sent()[0]!.text).toContain(`when USCIS changes the status of ${R2}`);
    expect(sent()[0]!.text).toContain(STOP_LINE);

    // The same link again finds nothing to use.
    await chatSays(t, `/start ${code}`);
    expect(await follows(t)).toHaveLength(1);
    expect(lastSent().text).toBe(EXPIRED_REPLY);
  });

  it("refuses a code past its hour", async () => {
    const t = createTestContext();
    const code = await linkCode(t, "/case-alert/telegram", { caseNumber: CASE });
    await t.run(async (ctx) => {
      const l = await ctx.db.query("telegramLinks").first();
      await ctx.db.patch(l!._id, { expiresAt: Date.now() - 1 });
    });
    await chatSays(t, `/start ${code}`);
    expect(await follows(t)).toHaveLength(0);
    expect(sent()[0]!.text).toBe(EXPIRED_REPLY);
  });

  it("answers a question the site has a page for with that page, and follows nothing", async () => {
    const t = createTestContext();
    await chatSays(t, "do we get the premium fee back after 15 business days?");
    expect(lastSent().text).toContain("https://permtracker.app/guides/i140-processing-times-and-premium#");
    // A line named inside a question isn't a line to follow.
    await chatSays(t, "when will EB-2 India become current?");
    expect(lastSent().text).toContain("https://permtracker.app/visa-bulletin");
    expect(await follows(t)).toHaveLength(0);
  });

  it("ignores a group, answers a bare start or any other command with the help, and anything unreadable with both", async () => {
    const t = createTestContext();
    const code = await linkCode(t, "/case-alert/telegram", { caseNumber: CASE });
    expect((await chatSays(t, `/start ${code}`, { type: "group" })).status).toBe(200);
    expect(sent()).toHaveLength(0);
    expect((await chatSays(t, "/start")).status).toBe(200);
    expect(lastSent().text).toBe(HELP_REPLY);
    await chatSays(t, "/help");
    expect(lastSent().text).toBe(HELP_REPLY);
    await chatSays(t, "/start not-a-code");
    expect(lastSent().text).toBe(HELP_REPLY);
    await chatSays(t, "hello there");
    expect(lastSent().text).toBe(UNKNOWN_REPLY);
    expect(await follows(t)).toHaveLength(0);
    expect(await links(t)).toHaveLength(1);
  });

  it("follows what a chat sends: a case, a receipt, a block with or without a form, a bulletin line", async () => {
    const t = createTestContext();
    for (const text of [CASE, R2, BLOCK, `${BLOCK} I-485`, "EB-2 India"]) await chatSays(t, text);
    const rows = await follows(t);
    expect(rows.map((r) => [r.kind, r.caseNumber ?? r.receipt ?? r.block ?? r.category, r.form ?? r.country ?? null])).toEqual([
      ["case", CASE, null],
      ["receipt", R2, null],
      ["block", BLOCK, null],
      ["block", BLOCK, "I-485"],
      ["bulletin", "EB2", "india"],
    ]);
    expect(rows.every((r) => r.chatId === String(CHAT) && r.closedAt === undefined)).toBe(true);
    expect((await held(t, R2))?.watchers).toBe(1);
    expect(lastSent().text).toMatch(/^Done\. You'll get a message here when EB-2 .*India/);
    // Sending one again says it's already on and adds nothing.
    await chatSays(t, CASE);
    expect(lastSent().text).toMatch(/already/);
    expect(await follows(t)).toHaveLength(5);
  });

  it("lists what the chat follows, and says how to start when it follows nothing", async () => {
    const t = createTestContext();
    await chatSays(t, "/list");
    expect(lastSent().text).toMatch(/^This chat doesn't follow anything yet/);
    await chatSays(t, CASE);
    await chatSays(t, BLOCK);
    await chatSays(t, "/list");
    expect(lastSent().text.split("\n").slice(0, 3)).toEqual(["This chat follows 2 alerts:", `- DOL case ${CASE}`, `- receipt block ${BLOCK}`]);
    await chatSays(t, "/stop");
    await chatSays(t, "/list");
    expect(lastSent().text).toMatch(/^This chat doesn't follow anything yet/);
  });

  it("charges a chat's hourly share and the day's link budget for what it sends, and refuses past either", async () => {
    const t = createTestContext();
    await spend(t, TELEGRAM_BUDGETS.link.key, TELEGRAM_BUDGETS.link.limit);
    await chatSays(t, CASE);
    expect(await follows(t)).toHaveLength(0);
    expect(lastSent().text).toMatch(/paused for today/);
    const t2 = createTestContext();
    for (let i = 0; i < TELEGRAM_CHAT_FOLLOW_LIMIT.limit; i++) await chatSays(t2, `IOE${String(9100 + i).padStart(5, "0")}`);
    await chatSays(t2, "EB-3 Mexico");
    expect((await follows(t2)).filter((f) => f.kind === "bulletin")).toHaveLength(0);
  });

  it("follows nothing from a chat's message while the switch is off", async () => {
    const t = createTestContext();
    flag.on = false;
    await chatSays(t, CASE);
    await chatSays(t, "/list");
    await chatSays(t, "/help");
    expect(await follows(t)).toHaveLength(0);
    expect(sent()).toHaveLength(0);
  });

  it("links nothing while the switch is off, and /stop still works", async () => {
    const t = createTestContext();
    await followReceipt(t);
    const code = await linkCode(t, "/case-alert/telegram", { caseNumber: CASE });
    flag.on = false;
    await chatSays(t, `/start ${code}`);
    expect((await follows(t)).filter((f) => f.kind === "case")).toHaveLength(0);
    await chatSays(t, "/stop");
    expect((await follows(t))[0]?.closedAt).toBeTypeOf("number");
    expect(await held(t, R2)).toBeNull();
    expect(lastSent().text).toBe(STOPPED_REPLY);
  });

  it("stops every alert of the chat on /stop, and only that chat's", async () => {
    const t = createTestContext();
    await followReceipt(t, R2, CHAT);
    await followReceipt(t, R2, 777);
    await linkCode(t, "/case-alert/telegram", { caseNumber: CASE }).then((c) => chatSays(t, `/start ${c}`));
    await chatSays(t, "/stop");
    const rows = await follows(t);
    expect(rows.filter((f) => f.chatId === String(CHAT)).every((f) => f.closedAt !== undefined)).toBe(true);
    expect(rows.filter((f) => f.chatId === "777").every((f) => f.closedAt === undefined)).toBe(true);
    expect((await held(t, R2))?.watchers).toBe(1);
  });

  it("says a repeat is already on, and holds one chat to its allowance", async () => {
    const t = createTestContext();
    await followReceipt(t);
    await followReceipt(t);
    expect(await follows(t)).toHaveLength(1);
    expect(lastSent().text).toMatch(/already/);
    await t.run(async (ctx) => {
      for (let i = 1; i < FOLLOWS_PER_CHAT; i++) {
        await ctx.db.insert("telegramFollows", { chatId: String(CHAT), kind: "bulletin", category: "EB2", country: `x${i}`, createdAt: Date.now(), failures: 0 });
      }
    });
    const code = await linkCode(t, "/case-alert/telegram", { caseNumber: CASE });
    await chatSays(t, `/start ${code}`);
    expect((await follows(t)).filter((f) => f.kind === "case")).toHaveLength(0);
    expect(lastSent().text).toContain(String(FOLLOWS_PER_CHAT));
  });

  it("goes quiet once a chat has had its replies for the hour", async () => {
    const t = createTestContext();
    for (let i = 0; i < TELEGRAM_CHAT_REPLY_LIMIT.limit + 3; i++) await chatSays(t, "/stop");
    expect(sent()).toHaveLength(TELEGRAM_CHAT_REPLY_LIMIT.limit);
  });
});

describe("a receipt's messages", () => {
  it("are silent on the first status, then one per move, once, with the budget charged first", async () => {
    const t = createTestContext();
    await followReceipt(t);
    calls = [];
    await t.mutation(internal.uscisAlerts.recordResults, { results: [result(R2, "Case Was Received")] });
    await finishScheduledNow(t);
    expect(sent()).toHaveLength(0);

    await t.mutation(internal.uscisAlerts.recordResults, { results: [result(R2, "Interview Was Scheduled")] });
    await finishScheduledNow(t);
    expect(sent()).toHaveLength(1);
    expect(sent()[0]!.text).toBe(
      [`USCIS changed the status of receipt ${R2}.`, "", `${R2} (I-485)`, "Was: Case Was Received", "Now: Interview Was Scheduled", "", STOP_LINE].join("\n"),
    );
    expect(sent()[0]!.reply_markup).toEqual({ inline_keyboard: [[{ text: "Open the receipt", url: `https://permtracker.app/uscis-case-status?receipt=${R2}` }]] });
    // The link reply and this message, each charged before it went.
    expect(await budgetRows(t, TELEGRAM_BUDGETS.send.key)).toHaveLength(2);

    await t.mutation(internal.uscisAlerts.recordResults, { results: [result(R2, "Interview Was Scheduled")] });
    await finishScheduledNow(t);
    expect(sent()).toHaveLength(1);
  });

  it("schedules nothing while the switch is off", async () => {
    const t = createTestContext();
    await followReceipt(t);
    await t.mutation(internal.uscisAlerts.recordResults, { results: [result(R2, "Case Was Received")] });
    flag.on = false;
    calls = [];
    await t.mutation(internal.uscisAlerts.recordResults, { results: [result(R2, "Case Was Approved", "approved")] });
    const jobs = await t.run(async (ctx) => (await ctx.db.system.query("_scheduled_functions").collect()).filter((j) => j.name.includes("telegramSend")));
    expect(jobs.filter((j) => j.state.kind === "pending")).toHaveLength(0);
    await finishScheduledNow(t);
    expect(sent()).toHaveLength(0);
  });

  it("waits, unclaimed, when the day's message budget is spent", async () => {
    const t = createTestContext();
    await followReceipt(t);
    await t.mutation(internal.uscisAlerts.recordResults, { results: [result(R2, "Case Was Received")] });
    await spend(t, TELEGRAM_BUDGETS.send.key, TELEGRAM_BUDGETS.send.limit);
    calls = [];
    await t.mutation(internal.uscisAlerts.recordResults, { results: [result(R2, "Case Was Approved", "approved")] });
    await finishScheduledNow(t);
    expect(sent()).toHaveLength(0);
    expect((await follows(t))[0]?.lastSeenStatus).toBe("Case Was Received");
  });

  it("ends every follow of a chat that blocked the bot, and lets go of the receipt", async () => {
    const t = createTestContext();
    await followReceipt(t);
    await t.mutation(internal.uscisAlerts.recordResults, { results: [result(R2, "Case Was Received")] });
    answer = (method) =>
      method === "sendMessage" ? { status: 403, json: { ok: false, error_code: 403, description: "Forbidden: bot was blocked by the user" } } : { status: 200, json: { ok: true } };
    await t.mutation(internal.uscisAlerts.recordResults, { results: [result(R2, "Case Was Approved", "approved")] });
    await finishScheduledNow(t);
    expect((await follows(t))[0]?.closedAt).toBeTypeOf("number");
    expect(await held(t, R2)).toBeNull();
  });

  it("puts a failed send back for the next check, and ends after five failures in a row", async () => {
    const t = createTestContext();
    await followReceipt(t);
    await t.mutation(internal.uscisAlerts.recordResults, { results: [result(R2, "Case Was Received")] });
    await t.run(async (ctx) => {
      const h = await ctx.db.query("uscisReceipts").first();
      await ctx.db.patch(h!._id, { status: "Case Was Approved" });
    });
    answer = () => ({ status: 500, json: { ok: false, error_code: 500, description: "Internal Server Error" } });
    for (let i = 1; i <= 5; i++) {
      const r = await t.action(internal.telegramSend.sendForReceipts, { receipts: [R2] });
      expect(r.failed, `run ${i}`).toBe(1);
      const row = (await follows(t))[0]!;
      expect(row.lastSeenStatus).toBe("Case Was Received");
      expect(row.failures).toBe(i);
      if (i < 5) expect(row.closedAt).toBeUndefined();
      else expect(row.closedAt).toBeTypeOf("number");
    }
  });

  it("counts each run's sends, failures and early stops for the morning report", async () => {
    const t = createTestContext();
    await followReceipt(t);
    await t.mutation(internal.uscisAlerts.recordResults, { results: [result(R2, "Case Was Received")] });
    const moveTo = (status: string) =>
      t.run(async (ctx) => {
        const h = await ctx.db.query("uscisReceipts").first();
        await ctx.db.patch(h!._id, { status });
      });
    const today = async () =>
      t.run(async (ctx) => (await ctx.db.query("channelSendDays").collect()).filter((r) => r.channel === "telegram"));

    await moveTo("Case Was Approved");
    answer = () => ({ status: 500, json: { ok: false, error_code: 500, description: "Internal Server Error" } });
    await t.action(internal.telegramSend.sendForReceipts, { receipts: [R2] });
    answer = () => ({ status: 200, json: { ok: true, result: {} } });
    await t.action(internal.telegramSend.sendForReceipts, { receipts: [R2] });
    await moveTo("Card Was Mailed To Me");
    await spend(t, TELEGRAM_BUDGETS.send.key, TELEGRAM_BUDGETS.send.limit);
    await t.action(internal.telegramSend.sendForReceipts, { receipts: [R2] });

    const rows = await today();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ sent: 1, failed: 1, closed: 0, held: 1 });
  });

  it("ends with the receipt's email watches a year after a final decision", async () => {
    const t = createTestContext();
    await followReceipt(t);
    const yearAgo = Date.now() - 400 * 24 * 60 * 60 * 1000;
    await t.mutation(internal.uscisAlerts.recordResults, { results: [result(R2, "Case Was Approved", "approved", yearAgo)] });
    await t.mutation(internal.uscisAlerts.recordResults, { results: [result(R2, "Case Was Approved", "approved")] });
    await finishScheduledNow(t);
    expect((await follows(t))[0]?.closedAt).toBeTypeOf("number");
    expect(await held(t, R2)).toBeNull();
  });
});

describe("a receipt block's messages", () => {
  const counts = (approved: number) => ({ total: 400, approved, denied: 10, rfe: 20, waiting: 370 - approved });
  const load = (t: T, approved: number) =>
    t.mutation(internal.blockAlerts.recordUpdate, { asOf: "2026-11-29", blocks: [{ block: BLOCK, every: false, checked: 400, byForm: { "I-765": counts(approved) } }] });

  it("marks what the page already showed as told, then sends each new piece of news once", async () => {
    const t = createTestContext();
    await load(t, 110);
    await finishScheduledNow(t);
    const code = await linkCode(t, "/block-alert/telegram", { block: BLOCK, form: "I-765" });
    await chatSays(t, `/start ${code}`);
    expect((await follows(t))[0]?.toldKeys).toEqual(["m25:I-765"]);
    calls = [];

    await load(t, 210);
    await finishScheduledNow(t);
    expect(sent()).toHaveLength(1);
    expect(sent()[0]!.text.startsWith(`${BLOCK} passed 50% approved`)).toBe(true);

    await load(t, 215);
    await finishScheduledNow(t);
    expect(sent()).toHaveLength(1);
  });
});

describe("a DOL case's messages", () => {
  async function followCase(t: T) {
    const code = await linkCode(t, "/case-alert/telegram", { caseNumber: CASE });
    await chatSays(t, `/start ${code}`);
    calls = [];
  }

  it("join the 5-minute watched list", async () => {
    const t = createTestContext();
    await followCase(t);
    const list = await t.query(internal.watchedCases.watchedCaseNumbers, {});
    expect(list.caseNumbers).toContain(CASE);
  });

  it("are silent on the first status, then one per move, and end with DOL's decision, as the Privacy Policy says", async () => {
    const t = createTestContext();
    await followCase(t);
    query.mockResolvedValue([[{ case_number: CASE, current_status: "ANALYST REVIEW", is_final: 0 }]]);
    expect((await t.action(internal.telegramSend.sweepCases, {})).seeded).toBe(1);
    expect(sent()).toHaveLength(0);

    query.mockResolvedValue([[{ case_number: CASE, current_status: "CERTIFIED", is_final: 1 }]]);
    const out = await t.action(internal.telegramSend.sweepCases, {});
    expect(out.sent).toBe(1);
    expect(sent()[0]!.text).toContain("Was: ANALYST REVIEW\nNow: CERTIFIED");
    expect(sent()[0]!.text).toContain("this is the last message about it");
    expect((await follows(t))[0]?.closedAt).toBeTypeOf("number");

    await t.action(internal.telegramSend.sweepCases, {});
    expect(sent()).toHaveLength(1);
  });

  it("wait six hours between two messages about one case, then tell the newest status", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-01T00:00:00Z"), shouldAdvanceTime: true });
    const t = createTestContext();
    await followCase(t);
    const at = async (hours: number, status: string) => {
      vi.setSystemTime(new Date(Date.UTC(2026, 11, 1) + hours * 3_600_000));
      query.mockResolvedValue([[{ case_number: CASE, current_status: status, is_final: 0 }]]);
      await t.action(internal.telegramSend.sweepCases, {});
    };
    await at(0, "ANALYST REVIEW");
    await at(0.5, "RFI ISSUED");
    await at(2, "ANALYST REVIEW");
    expect(sent()).toHaveLength(1);

    await at(2.5, "ON HOLD");
    expect(sent()).toHaveLength(1);
    await at(7, "ON HOLD");
    expect(sent()).toHaveLength(2);
    expect(sent()[1]!.text).toContain("Was: RFI ISSUED\nNow: ON HOLD");
    vi.useRealTimers();
  });

  it("end a follow a year-long watch kept open after its decision, at the next sweep, without a message", async () => {
    const t = createTestContext();
    await followCase(t);
    await t.run(async (ctx) => {
      const f = await ctx.db.query("telegramFollows").first();
      await ctx.db.patch(f!._id, { lastSeenStatus: "DENIED", decidedAt: Date.now() - 3_600_000 });
    });
    query.mockResolvedValue([[{ case_number: CASE, current_status: "DENIED", is_final: 1 }]]);
    await t.action(internal.telegramSend.sweepCases, {});
    expect(sent()).toHaveLength(0);
    expect((await follows(t))[0]?.closedAt).toBeTypeOf("number");
  });

  it("end a follow made after DOL decided the case at its first check, with nothing to tell", async () => {
    const t = createTestContext();
    await followCase(t);
    query.mockResolvedValue([[{ case_number: CASE, current_status: "DENIED", is_final: 1 }]]);
    const out = await t.action(internal.telegramSend.sweepCases, {});
    expect(out).toMatchObject({ seeded: 0, closed: 1, sent: 0 });
    expect(sent()).toHaveLength(0);
    expect((await follows(t))[0]?.closedAt).toBeTypeOf("number");
  });

  it("never tell a certification lapsing on its own clock", async () => {
    const t = createTestContext();
    await followCase(t);
    // A follow holding CERTIFIED and still open: one whose decision message went but whose close didn't record. (A
    // follow first seen certified ends at its first check: there's nothing to tell.)
    await t.run(async (ctx) => {
      const f = await ctx.db.query("telegramFollows").first();
      await ctx.db.patch(f!._id, { lastSeenStatus: "CERTIFIED" });
    });
    query.mockResolvedValue([[{ case_number: CASE, current_status: "CERTIFIED - EXPIRED", is_final: 1 }]]);
    await t.action(internal.telegramSend.sweepCases, {});
    expect(sent()).toHaveLength(0);
    expect((await follows(t))[0]?.lastSeenStatus).toBe("CERTIFIED - EXPIRED");
  });

  it("sends nothing while the switch is off", async () => {
    const t = createTestContext();
    await followCase(t);
    flag.on = false;
    query.mockResolvedValue([[{ case_number: CASE, current_status: "CERTIFIED", is_final: 1 }]]);
    expect((await t.action(internal.telegramSend.sweepCases, {})).checked).toBe(0);
    expect(query).not.toHaveBeenCalled();
  });
});

describe("a visa bulletin line's messages", () => {
  it("are silent on the bulletin in hand and on a line that held, and tell a move in the email's words", async () => {
    const t = createTestContext();
    const code = await linkCode(t, "/bulletin-alert/telegram", { category: "EB2", country: "india" });
    await chatSays(t, `/start ${code}`);
    calls = [];
    one.mockResolvedValue({ bulletin_month: "2026-11", final_action: JSON.stringify({ EB2: { india: "01JAN13" } }) });
    expect((await t.action(internal.telegramSend.sweepBulletin, {})).seeded).toBe(1);
    one.mockResolvedValue({ bulletin_month: "2026-12", final_action: JSON.stringify({ EB2: { india: "01JAN13" } }) });
    await t.action(internal.telegramSend.sweepBulletin, {});
    expect(sent()).toHaveLength(0);
    expect((await follows(t))[0]?.lastSeenBulletin).toBe("2026-12");

    one.mockResolvedValue({ bulletin_month: "2027-01", final_action: JSON.stringify({ EB2: { india: "15MAR13" } }) });
    expect((await t.action(internal.telegramSend.sweepBulletin, {})).sent).toBe(1);
    expect(sent()[0]!.text.split("\n")[0]).toBe("The State Department's January 2027 visa bulletin changed the final-action cutoff for EB-2 India.");
    await t.action(internal.telegramSend.sweepBulletin, {});
    expect(sent()).toHaveLength(1);
  });
});

describe("a family line by Telegram", () => {
  it("is told when the family chart moves it, with the family page to open", async () => {
    const t = createTestContext();
    await chatSays(t, `/start ${await linkCode(t, "/bulletin-alert/telegram", { category: "F4", country: "india" })}`);
    calls = [];
    const chart = (month: string, f4: string) => ({
      bulletin_month: month,
      final_action: JSON.stringify({ EB2: { india: "01JAN13" } }),
      family_final_action: JSON.stringify({ F4: { india: f4 } }),
    });
    one.mockResolvedValue(chart("2026-11", "01NOV06"));
    expect((await t.action(internal.telegramSend.sweepBulletin, {})).seeded).toBe(1);
    // The family chart isn't in yet: the line waits, and nothing is said.
    one.mockResolvedValue({ bulletin_month: "2026-12", final_action: JSON.stringify({ EB2: { india: "15MAR13" } }), family_final_action: null });
    expect((await t.action(internal.telegramSend.sweepBulletin, {})).sent).toBe(0);
    expect((await follows(t))[0]?.lastSeenBulletin).toBe("2026-11");
    one.mockResolvedValue(chart("2026-12", "15DEC06"));
    expect((await t.action(internal.telegramSend.sweepBulletin, {})).sent).toBe(1);
    expect(sent()[0]!.text).toContain("final-action cutoff for F4 India");
    expect(JSON.stringify(sent())).toContain("/visa-bulletin/categories/f4-india");
  });
});

describe("setting the bot up", () => {
  it("does nothing while the switch is off", async () => {
    flag.on = false;
    const t = createTestContext();
    const out = await t.action(internal.telegramSetup.connect, {});
    expect(out.ok).toBe(false);
    expect(calls).toHaveLength(0);
  });

  it("points the bot's webhook at this deployment with the secret header, and names /stop", async () => {
    const t = createTestContext();
    answer = (method) => (method === "getWebhookInfo" ? { status: 200, json: { ok: true, result: { url: "", pending_update_count: 0 } } } : { status: 200, json: { ok: true, result: true } });
    const out = await t.action(internal.telegramSetup.connect, {});
    expect(out).toMatchObject({ ok: true, username: BOT, webhook: "set" });
    const set = calls.find((c) => c.method === "setWebhook")!;
    expect(set.body).toMatchObject({ url: `${SITE}/telegram/webhook`, secret_token: await webhookSecret(TOKEN), allowed_updates: ["message", "callback_query"] });
    expect((calls.find((c) => c.method === "setMyCommands")!.body as { commands: { command: string }[] }).commands.map((c) => c.command)).toEqual([
      "case",
      "uscis",
      "block",
      "bulletin",
      "queue",
      "today",
      "daily",
      "office",
      "nvc",
      "consulate", "wages", "premium", "h1b", "approvals", "court", "records", "tps", "refusals",
      "list",
      "help",
      "stop",
    ]);
    expect(calls.some((c) => c.method === "setMyDescription")).toBe(true);
  });

  it("leaves a webhook that's already right alone", async () => {
    const t = createTestContext();
    answer = (method) =>
      method === "getWebhookInfo"
        ? { status: 200, json: { ok: true, result: { url: `${SITE}/telegram/webhook`, allowed_updates: ["message", "callback_query"] } } }
        : { status: 200, json: { ok: true, result: true } };
    const out = await t.action(internal.telegramSetup.connect, {});
    expect(out).toMatchObject({ ok: true, webhook: "unchanged" });
    expect(calls.some((c) => c.method === "setWebhook")).toBe(false);
  });

  it("tells the owner once a day when the switch is on and the token isn't set", async () => {
    vi.stubEnv("TELEGRAM_BOT_TOKEN", "");
    const t = createTestContext();
    expect((await t.action(internal.telegramSetup.connect, {})).ok).toBe(false);
    await t.action(internal.telegramSetup.connect, {});
    const alarms = await t.run(async (ctx) => (await ctx.db.query("rateLimits").collect()).filter((r) => r.action === "alarm:telegram.tokenMissing"));
    expect(alarms).toHaveLength(1);
  });
});

describe("what's kept, and for how long", () => {
  it("deletes a stopped follow 90 days on, and a code past its hour", async () => {
    const t = createTestContext();
    const now = Date.now();
    await t.run(async (ctx) => {
      await ctx.db.insert("telegramFollows", { chatId: "1", kind: "case", caseNumber: CASE, createdAt: 0, failures: 0, closedAt: now - 91 * 86_400_000 });
      await ctx.db.insert("telegramFollows", { chatId: "1", kind: "case", caseNumber: CASE, createdAt: 0, failures: 0 });
      await ctx.db.insert("telegramLinks", { codeHash: "a".repeat(64), kind: "case", caseNumber: CASE, createdAt: now - 7_200_000, expiresAt: now - 3_600_000 });
      await ctx.db.insert("telegramLinks", { codeHash: "b".repeat(64), kind: "case", caseNumber: CASE, createdAt: now, expiresAt: now + 3_600_000 });
    });
    await t.mutation(internal.retention.pruneOperationalLogs, { now });
    expect(await follows(t)).toHaveLength(1);
    expect((await links(t)).map((l) => l.codeHash)).toEqual(["b".repeat(64)]);
  });
});

describe("reading what a chat sends", () => {
  it("reads each kind the way the forms do, and nothing else", () => {
    expect(parseChatText(` ${CASE.toLowerCase()} `)).toEqual({ kind: "case", caseNumber: CASE });
    expect(parseChatText("ioe0000000011")).toEqual({ kind: "receipt", receipt: R2 });
    expect(parseChatText("ioe09366")).toEqual({ kind: "block", block: BLOCK });
    expect(parseChatText("IOE09366 i-485")).toEqual({ kind: "block", block: BLOCK, form: "I-485" });
    expect(parseChatText("IOE09366 hello")).toBeNull();
    expect(parseChatText("EB2 india")).toEqual({ kind: "bulletin", category: "EB2", country: "india" });
    expect(parseChatText("eb-3  other workers   Philippines")).toEqual({ kind: "bulletin", category: "EW3", country: "philippines" });
    expect(parseChatText("EB-1 rest of the world")).toEqual({ kind: "bulletin", category: "EB1", country: "worldwide" });
    expect(parseChatText("F2A mexico")).toEqual({ kind: "bulletin", category: "F2A", country: "mexico" });
    expect(parseChatText("f-2b Philippines")).toEqual({ kind: "bulletin", category: "F2B", country: "philippines" });
    expect(parseChatText("F1 india")).toEqual({ kind: "bulletin", category: "F1", country: "india" });
    expect(parseChatText("f4 rest of world")).toEqual({ kind: "bulletin", category: "F4", country: "worldwide" });
    expect(parseChatText("EB-5 rural China")).toEqual({ kind: "bulletin", category: "EB5R", country: "china" });
    expect(parseChatText("EB5 high unemployment india")).toEqual({ kind: "bulletin", category: "EB5HU", country: "india" });
    expect(parseChatText("EB5 india")).toEqual({ kind: "bulletin", category: "EB5", country: "india" });
    expect(parseChatText("EB-4 religious workers Mexico")).toEqual({ kind: "bulletin", category: "CRW", country: "mexico" });
    // The student status, and an F2 that names neither line.
    expect(parseChatText("F1 visa india")).toBeNull();
    expect(parseChatText("I'm on F1 OPT from India")).toBeNull();
    expect(parseChatText("F2 mexico")).toBeNull();
    expect(parseChatText("EB-2")).toBeNull();
    expect(parseChatText("India")).toBeNull();
    expect(parseChatText("hello")).toBeNull();
    expect(parseChatText("x".repeat(500))).toBeNull();
  });
});
