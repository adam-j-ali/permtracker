import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { approvalQuestion, readApprovalsAsk } from "../lib/telegramApprovals";

/**
 * The Telegram bot's lookups (/office, /nvc, /consulate) through the real webhook: the cheap checks answered with how
 * to ask and nothing spent, the chat's hourly share and the day's own pool charged before the site is asked, the
 * site's answer checked and sent in Telegram's HTML, the names it could be offered as commands, and a failed or
 * malformed read told as one, never as a place it doesn't know. Mocked at fetch: Telegram's Bot API and the site's
 * /api/telegram-lookup.
 */

vi.mock("../../src/lib/alertChannels", () => ({ USCIS_PUSH_ON: false, MATCH_CHANNELS_ON: true, TELEGRAM_ON: true, TELEGRAM_RATINGS_ON: false }));
vi.mock("../lib/publicMirror", () => ({ one: vi.fn(), query: vi.fn(), rows: vi.fn(), placeholders: () => null }));

const { settleScheduled, finishScheduledNow, trackedTestContext: createTestContext } = await import("../../test-utils/convexSettle");
const { TELEGRAM_BUDGETS, TELEGRAM_LOOKUP_CHAT_LIMIT } = await import("../lib/alertBudgets");
const { webhookSecret } = await import("../lib/telegramDelivery");
const { LOOKUP_HOW, LOOKUP_PAUSED_REPLY, LOOKUP_UNREAD_REPLY, lookupMessage, readLookupAnswer } = await import("../lib/telegramLookup");
const { SITE_URL } = await import("../lib/links");

type T = ReturnType<typeof createTestContext>;
const TOKEN = "123456:test-token-not-real";
const CHAT = 8484;
const SITE = "https://example.convex.site";

const HARTFORD = {
  found: true,
  title: "Hartford, Connecticut",
  lines: ["USCIS posts 8 months for employment-based I-485s at every field office, as of December 9, 2026."],
  link: { label: "I-485s at the Hartford field office", path: "/i485-by-field-office/hartford-connecticut" },
};

let calls: { method: string; body: Record<string, unknown> }[] = [];
let asked: { secret: string | undefined; body: unknown }[] = [];
let site: () => Response = () => Response.json({ answer: HARTFORD });

function fakeFetch(input: string | URL | Request, init?: RequestInit): Promise<Response> {
  const url = String(input instanceof Request ? input.url : input);
  if (url.endsWith("/api/telegram-lookup")) {
    asked.push({ secret: (init?.headers as Record<string, string> | undefined)?.["x-revalidate-secret"], body: JSON.parse(String(init?.body)) });
    return Promise.resolve(site());
  }
  const m = /^https:\/\/api\.telegram\.org\/bot([^/]+)\/(\w+)$/.exec(url);
  if (!m) return Promise.reject(new Error(`unexpected fetch ${url}`));
  const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};
  calls.push({ method: m[2]!, body });
  if (m[2] === "getMe") return Promise.resolve(Response.json({ ok: true, result: { id: 1, is_bot: true, username: "PermTrackerTestBot" } }));
  return Promise.resolve(Response.json({ ok: true, result: true }));
}

const sent = () => calls.filter((c) => c.method === "sendMessage");
const last = () => sent()[sent().length - 1];
const lastText = () => String(last()?.body.text);
const pool = (t: T, key: string) => t.run(async (ctx) => (await ctx.db.query("rateLimits").collect()).filter((r) => r.action === key).length);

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

beforeEach(() => {
  calls = [];
  asked = [];
  site = () => Response.json({ answer: HARTFORD });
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

describe("a lookup in a chat", () => {
  it("asks the site with its secret and the words, and sends the place's figures with its page, keeping nothing", async () => {
    // Arrange
    const t = createTestContext();
    // Act
    await chatSays(t, "/office  Hartford ");
    // Assert
    expect(asked).toEqual([{ secret: "site-secret", body: { kind: "office", q: "Hartford" } }]);
    expect(sent()).toHaveLength(1);
    expect(sent()[0]!.body.parse_mode).toBe("HTML");
    expect(lastText()).toBe(
      "<b>Hartford, Connecticut</b>\n" +
        "USCIS posts <u>8 months</u> for employment-based I-485s at every field office, as of December 9, 2026.\n" +
        `<a href="${SITE_URL}/i485-by-field-office/hartford-connecticut">I-485s at the Hartford field office</a>`,
    );
    expect(await t.run(async (ctx) => ctx.db.query("telegramFollows").collect())).toEqual([]);
    expect(await pool(t, TELEGRAM_BUDGETS.lookup.key)).toBe(1);
  });

  it("asks /nvc with no words, and /consulate with its words", async () => {
    const t = createTestContext();
    await chatSays(t, "/nvc");
    await chatSays(t, "/consulate Ciudad Juarez");
    expect(asked.map((a) => a.body)).toEqual([{ kind: "nvc", q: "" }, { kind: "consulate", q: "Ciudad Juarez" }]);
  });

  it("answers words that can't name a place with how to ask, asking the site nothing and spending no lookup", async () => {
    const t = createTestContext();
    await chatSays(t, "/office");
    expect(lastText()).toBe(LOOKUP_HOW.office);
    await chatSays(t, "/consulate 12345");
    expect(lastText()).toBe(LOOKUP_HOW.consulate);
    await chatSays(t, `/office ${"a".repeat(61)}`);
    expect(lastText()).toBe(LOOKUP_HOW.office);
    expect(asked).toEqual([]);
    expect(await pool(t, TELEGRAM_BUDGETS.lookup.key)).toBe(0);
  });

  it("offers the names it could be, each a command to copy, and where every one is listed", async () => {
    const t = createTestContext();
    site = () =>
      Response.json({
        answer: { found: false, why: "several", asked: "Portland", choices: ["Portland, Maine", "Portland, Oregon"], more: 0, index: { label: "I-485 by field office", path: "/i485-by-field-office" } },
      });
    await chatSays(t, "/office Portland");
    expect(lastText()).toBe('"Portland" could be more than one USCIS office. Which one?\n<code>/office Portland, Maine</code>\n<code>/office Portland, Oregon</code>');
  });

  it("says a failed read couldn't be read, never that the place is unknown", async () => {
    const t = createTestContext();
    site = () => Response.json({ error: "The figures couldn't be read just now." }, { status: 503 });
    await chatSays(t, "/consulate Mumbai");
    expect(lastText()).toBe(LOOKUP_UNREAD_REPLY);
    expect(last()!.body.parse_mode).toBeUndefined();
  });

  it("sends nothing the site answers that isn't an answer: a page off the site is refused", async () => {
    const t = createTestContext();
    site = () => Response.json({ answer: { ...HARTFORD, link: { label: "Elsewhere", path: "https://elsewhere.example/x" } } });
    await chatSays(t, "/office Hartford");
    expect(lastText()).toBe(LOOKUP_UNREAD_REPLY);
  });

  it("answers a chat a dozen times an hour, then says when to ask again, before the site is asked", async () => {
    const t = createTestContext();
    for (let i = 0; i < TELEGRAM_LOOKUP_CHAT_LIMIT.limit; i++) await chatSays(t, "/nvc");
    expect(asked).toHaveLength(TELEGRAM_LOOKUP_CHAT_LIMIT.limit);
    await chatSays(t, "/nvc");
    expect(asked).toHaveLength(TELEGRAM_LOOKUP_CHAT_LIMIT.limit);
    expect(lastText()).toMatch(/^You've looked up 12 things in the last hour\. You can ask again in \d+ minutes?\.$/);
  });

  it("pauses for the day once the lookups' own pool is spent, apart from every other pool", async () => {
    const t = createTestContext();
    const action = TELEGRAM_BUDGETS.lookup.key;
    await t.run(async (ctx) => {
      for (let i = 0; i < TELEGRAM_BUDGETS.lookup.limit; i++) await ctx.db.insert("rateLimits", { identifier: "all", action, key: `${action}:all`, timestamp: Date.now() });
    });
    await chatSays(t, "/office Hartford");
    expect(lastText()).toBe(LOOKUP_PAUSED_REPLY);
    expect(asked).toEqual([]);
  });
});

describe("which cases USCIS is approving", () => {
  const APPROVALS = { found: true, title: "I-485 approvals in December 2026", lines: ["USCIS approved at least 24,346 I-485s in December 2026, counted through December 21, 2026."], link: { label: "Every filing month of the I-485", path: "/uscis-decisions/i-485#whose-turn" } };

  it("answers the command and the question typed out with one message each, both charged, keeping nothing", async () => {
    const t = createTestContext();
    site = () => Response.json({ answer: APPROVALS });
    await chatSays(t, "/approvals I-485");
    await chatSays(t, "which I-485s are being approved this month?");
    expect(asked.map((a) => a.body)).toEqual([
      { kind: "approvals", q: "I-485" },
      { kind: "approvals", q: "which I-485s are being approved this month?" },
    ]);
    expect(sent()).toHaveLength(2);
    expect(lastText()).toContain(`${SITE_URL}/uscis-decisions/i-485#whose-turn`);
    expect(await pool(t, TELEGRAM_BUDGETS.lookup.key)).toBe(2);
    expect(await t.run(async (ctx) => ctx.db.query("telegramFollows").collect())).toEqual([]);
  });

  it("spends no lookup on a command that names no form, or two", async () => {
    const t = createTestContext();
    for (const words of ["/approvals", "/approvals this month", "/approvals I-485 and I-140"]) {
      await chatSays(t, words);
      expect(lastText(), words).toBe(LOOKUP_HOW.approvals);
    }
    expect(asked).toEqual([]);
    expect(await pool(t, TELEGRAM_BUDGETS.lookup.key)).toBe(0);
  });

  it("holds the typed question to the chat's hourly share and the day's pool, as the command is", async () => {
    const t = createTestContext();
    for (let i = 0; i < TELEGRAM_LOOKUP_CHAT_LIMIT.limit + 1; i++) await chatSays(t, "how many I-140s were approved in October?");
    expect(asked).toHaveLength(TELEGRAM_LOOKUP_CHAT_LIMIT.limit);
    expect(lastText()).toMatch(/^You've looked up 12 things/);
    const other = createTestContext();
    const action = TELEGRAM_BUDGETS.lookup.key;
    await other.run(async (ctx) => {
      for (let i = 0; i < TELEGRAM_BUDGETS.lookup.limit; i++) await ctx.db.insert("rateLimits", { identifier: "all", action, key: `${action}:all`, timestamp: Date.now() });
    });
    asked = [];
    await chatSays(other, "how many I-140s were approved in October?");
    expect(lastText()).toBe(LOOKUP_PAUSED_REPLY);
    expect(asked).toEqual([]);
  });

  it("leaves someone's own case, a receipt number and other questions to their own answers", () => {
    const today = "2026-12-22";
    for (const line of [
      "why was my I-485 not approved this month?",
      "how long after I-140 approval can I file?",
      "what does I-485J approved mean now?",
      "is IOE0000000000 I-485 approved now?",
      "I-485",
      "EB-2 India",
      "is USCIS approving more I-485s this week?",
    ]) expect(approvalQuestion(line, today), line).toBe(false);
    for (const line of ["which I-485s are being approved this month", "Which filing months is USCIS approving for the I-765?", "how many I-140s approved in october 2026", "what 485 months are they approving now"]) {
      expect(approvalQuestion(line, today), line).toBe(true);
    }
  });

  it("reads the form, the time and the filing month asked about", () => {
    const read = (w: string) => readApprovalsAsk(w, "2026-12-22");
    expect(read("i485")).toEqual({ form: "I-485", time: null, filed: null, byFiling: false });
    expect(read("I-821D this month")).toMatchObject({ form: "I-821D", time: null });
    expect(read("all last 3 months")).toMatchObject({ form: "all", time: "3" });
    expect(read("I-140 October")).toMatchObject({ time: "2026-10" });
    expect(read("I-140 last month")).toMatchObject({ time: "2026-11" });
    expect(read("I-765 2026-10 to 2026-11")).toMatchObject({ time: "2026-10-01..2026-11-30" });
    expect(read("I-765 from November to January 2026")).toMatchObject({ time: "2025-11-01..2026-01-31" });
    expect(read("I-130 December 1 to December 15, 2026")).toMatchObject({ time: "2026-12-01..2026-12-15" });
    expect(read("I-130 since October")).toMatchObject({ time: "2026-10-01..2026-12-22" });
    expect(read("which I-485s may be approved now")).toMatchObject({ time: null });
    expect(read("I-485 may 2026")).toMatchObject({ time: "2026-05" });
    expect(read("I-485 filed in November 2025")).toEqual({ form: "I-485", time: null, filed: { from: "2025-11", to: "2025-11" }, byFiling: true });
    expect(read("I-485 filed October to December 2025 approved in November")).toMatchObject({ time: "2026-11", filed: { from: "2025-10", to: "2025-12" } });
    expect(read("I-485 and I-140")).toBeNull();
  });
});

describe("the answer's words", () => {
  const index = { label: "Consulates", path: "/consular-posts" };

  it("say when nothing is close, and where every one is listed", () => {
    expect(lookupMessage("consulate", { found: false, why: "none", asked: "Atlantis <b>", choices: [], more: 0, index })).toBe(
      `I don't know a consulate called "Atlantis &lt;b&gt;".\nEvery consulate is listed on <a href="${SITE_URL}/consular-posts">Consulates</a>.`,
    );
  });

  it("count the close names left out", () => {
    const msg = lookupMessage("office", { found: false, why: "near", asked: "San", choices: ["San Jose, California"], more: 7, index: { label: "I-485 by field office", path: "/i485-by-field-office" } });
    expect(msg).toBe(
      `I don't know a USCIS office called "San". Did you mean one of these?\n<code>/office San Jose, California</code>\n7 more on <a href="${SITE_URL}/i485-by-field-office">I-485 by field office</a>.`,
    );
  });

  it("are checked field by field before anything is sent", () => {
    expect(readLookupAnswer({ answer: HARTFORD })).toEqual(HARTFORD);
    expect(readLookupAnswer({ answer: { ...HARTFORD, lines: [] } })).toBeNull();
    expect(readLookupAnswer({ answer: { ...HARTFORD, lines: ["x".repeat(501)] } })).toBeNull();
    expect(readLookupAnswer({ answer: { found: false, why: "maybe", asked: "x", choices: [], more: 0, index } })).toBeNull();
    expect(readLookupAnswer(null)).toBeNull();
  });

  it("carry no em dash and no exclamation mark", () => {
    for (const line of Object.values(LOOKUP_HOW)) expect(line).not.toMatch(/[—!]/);
    expect(LOOKUP_UNREAD_REPLY + LOOKUP_PAUSED_REPLY).not.toMatch(/[—!]/);
  });
});

describe("a form and a filing month sent on their own", () => {
  const NOVEMBER = { found: true, title: "I-485 cases filed in November 2025 (IOE numbers)", lines: ["Approved: 40%"], link: { label: "I-485s filed in November 2025", path: "/uscis-processing-times/i-485/2025-11" } };

  it("is answered with that month's figures, and followed by nothing", async () => {
    vi.stubEnv("TELEGRAM_MONTH_OPEN", "on");
    site = () => Response.json({ answer: NOVEMBER });
    const t = createTestContext();
    for (const words of ["I-485 November 2025", "nov 2025 i485", "I-485 2025-11"]) await chatSays(t, words);
    expect(asked.map((a) => a.body)).toEqual(Array(3).fill({ kind: "month", q: "I-485 2025-11" }));
    expect(lastText()).toContain("I-485 cases filed in November 2025 (IOE numbers)");
    expect(await t.run((ctx) => ctx.db.query("telegramFollows").collect())).toEqual([]);
  });

  it("asks the site nothing while /month is off, or for a form whose months we don't count", async () => {
    const t = createTestContext();
    vi.stubEnv("TELEGRAM_MONTH_OPEN", "");
    await chatSays(t, "I-485 November 2025");
    const off = lastText();
    vi.stubEnv("TELEGRAM_MONTH_OPEN", "on");
    await chatSays(t, "I-589 November 2025");
    await chatSays(t, "I-485 November");
    expect(asked).toEqual([]);
    expect(off).not.toContain("November 2025");
  });
});
