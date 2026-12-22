import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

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
