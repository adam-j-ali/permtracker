import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The Telegram bot's commands (convex/lib/telegramCommands.ts): one list that the webhook's reader answers and the
 * bot's menu shows, so the two can't drift; Telegram's own limits on the menu; and the follow commands through the
 * real webhook, each run through the same checks and limits as a number sent on its own. Mocked at fetch (Telegram's
 * Bot API) and the public mirror.
 */

vi.mock("../../src/lib/alertChannels", () => ({
  USCIS_PUSH_ON: false,
  MATCH_CHANNELS_ON: true,
  TELEGRAM_ON: true,
  QUEUE_CHANNELS_ON: true,
  EMPLOYER_CHANNELS_ON: true,
  TELEGRAM_RATINGS_ON: false,
}));
vi.mock("../lib/publicMirror", () => ({ one: vi.fn(), query: vi.fn(), rows: vi.fn(), placeholders: () => null }));

const { settleScheduled, finishScheduledNow, trackedTestContext: createTestContext } = await import("../../test-utils/convexSettle");
const { internal } = await import("../_generated/api");
const { webhookSecret } = await import("../lib/telegramDelivery");
const { ANSWERED_COMMANDS, readUpdate } = await import("../lib/telegramRoutes");
const { BOT_COMMANDS, MENU_COMMANDS } = await import("../lib/telegramCommands");
const { FOLLOW_HOW, HELP_REPLY } = await import("../lib/telegramWords");
const { SITE_URL } = await import("../lib/links");

type T = ReturnType<typeof createTestContext>;
const TOKEN = "123456:test-token-not-real";
const CHAT = 7373;
const SITE = "https://example.convex.site";
const CASE = "G-100-26100-111111";
const RECEIPT = "IOE0000000011";
const BLOCK = "IOE09366";

let calls: { method: string; body: Record<string, unknown> }[] = [];
let answer: (method: string) => { status: number; json: unknown } = () => ({ status: 200, json: { ok: true, result: true } });

function fakeFetch(input: string | URL | Request, init?: RequestInit): Promise<Response> {
  const url = String(input instanceof Request ? input.url : input);
  const m = /^https:\/\/api\.telegram\.org\/bot([^/]+)\/(\w+)$/.exec(url);
  if (!m) return Promise.reject(new Error(`unexpected fetch ${url}`));
  const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};
  calls.push({ method: m[2]!, body });
  if (m[2] === "getMe") return Promise.resolve(Response.json({ ok: true, result: { id: 1, is_bot: true, username: "PermTrackerTestBot" } }));
  const a = answer(m[2]!);
  return Promise.resolve(new Response(JSON.stringify(a.json), { status: a.status, headers: { "Content-Type": "application/json" } }));
}

const sent = () => calls.filter((c) => c.method === "sendMessage").map((c) => String(c.body.text));
const lastSent = () => {
  const all = sent();
  return all[all.length - 1];
};
const follows = (t: T) => t.run(async (ctx) => ctx.db.query("telegramFollows").collect());
const ask = (text: string) => readUpdate({ message: { chat: { id: CHAT, type: "private" }, text } });

let updateId = 1;
async function chatSays(t: T, text: string) {
  const update = { update_id: updateId++, message: { message_id: 1, date: 1, text, chat: { id: CHAT, type: "private" }, from: { id: CHAT, is_bot: false } } };
  await t.fetch("/telegram/webhook", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Telegram-Bot-Api-Secret-Token": await webhookSecret(TOKEN) },
    body: JSON.stringify(update),
  });
  await finishScheduledNow(t);
}

beforeEach(() => {
  calls = [];
  answer = () => ({ status: 200, json: { ok: true, result: true } });
  vi.stubGlobal("fetch", vi.fn(fakeFetch));
  vi.stubEnv("TELEGRAM_BOT_TOKEN", TOKEN);
  vi.stubEnv("IP_HASH_SECRET", "test-ip-secret");
  vi.stubEnv("CONVEX_SITE_URL", SITE);
});

afterEach(async () => {
  await settleScheduled();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("one list of commands for the reader and the menu", () => {
  it("answers exactly the commands in the list, and shows all but /start and /employer in the menu, follows first", () => {
    expect([...ANSWERED_COMMANDS].sort()).toEqual(BOT_COMMANDS.map((c) => c.command).sort());
    expect(MENU_COMMANDS.map((c) => c.command)).toEqual(["case", "uscis", "block", "bulletin", "queue", "today", "daily", "list", "help", "stop"]);
    expect(BOT_COMMANDS.filter((c) => c.menu === null).map((c) => c.command)).toEqual(["start", "employer"]);
  });

  it("reads every menu command as its own ask, never the help an unknown command gets", () => {
    expect(ask("/nosuchcommand")).toMatchObject({ act: "help" });
    for (const { command } of MENU_COMMANDS) {
      const got = ask(`/${command}`);
      expect(got, command).not.toBeNull();
      if (command === "help") expect(got).toMatchObject({ act: "help" });
      else expect(got!.act, command).not.toBe("help");
    }
  });

  it("stays inside Telegram's limits: 1 to 32 lowercase letters, digits or underscores, 1 to 256 characters a description, 100 commands", () => {
    expect(MENU_COMMANDS.length).toBeLessThanOrEqual(100);
    for (const c of BOT_COMMANDS) expect(c.command).toMatch(/^[a-z0-9_]{1,32}$/);
    for (const c of MENU_COMMANDS) {
      expect(c.description.length, c.command).toBeGreaterThanOrEqual(1);
      expect(c.description.length, c.command).toBeLessThanOrEqual(256);
      expect(c.description, c.command).not.toMatch(/[—!]/);
    }
  });

  it("names each menu command in the help", () => {
    for (const { command } of MENU_COMMANDS) if (command !== "help") expect(HELP_REPLY, command).toContain(`/${command}`);
    expect(HELP_REPLY).toContain("/daily now");
  });

  it("keeps the old forms: /start with a code, a bot's name after a command, and the help for a command with words it takes none of", () => {
    const code = "A".repeat(32);
    expect(ask(`/start ${code}`)).toMatchObject({ act: "start", code });
    expect(ask("/start not-a-code")).toMatchObject({ act: "help" });
    expect(ask("/STOP")).toMatchObject({ act: "stop" });
    expect(ask("/stop@PermTrackerTestBot")).toMatchObject({ act: "stop" });
    expect(ask("/list everything")).toMatchObject({ act: "help" });
    expect(ask("/daily +lca")).toMatchObject({ act: "daily", text: "+lca" });
    expect(ask("/today uscis perm")).toMatchObject({ act: "daily", text: "now uscis perm" });
    expect(ask("/today")).toMatchObject({ act: "daily", text: "now" });
  });
});

describe("the follow commands in a chat", () => {
  it("follow a case, a receipt, a block with or without a form, a bulletin line and a queue month", async () => {
    const t = createTestContext();
    for (const text of [`/case ${CASE}`, `/uscis ${RECEIPT}`, `/block ${BLOCK}`, `/block ${BLOCK} I-485`, "/bulletin EB-2 India", "/queue PERM 2025-11", "/queue oews November 2025"]) {
      await chatSays(t, text);
    }
    const rows = await follows(t);
    expect(rows.map((r) => [r.kind, r.caseNumber ?? r.receipt ?? r.block ?? r.category ?? r.queue, r.form ?? r.country ?? r.filingMonth ?? null])).toEqual([
      ["case", CASE, null],
      ["receipt", RECEIPT, null],
      ["block", BLOCK, null],
      ["block", BLOCK, "I-485"],
      ["bulletin", "EB2", "india"],
      ["queue", "perm", "2025-11"],
      ["queue", "pwd-oews", "2025-11"],
    ]);
    expect(lastSent()).toMatch(/^Done\./);
  });

  it("say how to use them when the words after don't fit, and follow nothing", async () => {
    const t = createTestContext();
    await chatSays(t, "/case");
    expect(lastSent()).toBe(FOLLOW_HOW.case);
    await chatSays(t, `/case ${RECEIPT}`);
    expect(lastSent()).toBe(FOLLOW_HOW.case);
    await chatSays(t, `/uscis ${CASE}`);
    expect(lastSent()).toBe(FOLLOW_HOW.receipt);
    await chatSays(t, "/block");
    expect(lastSent()).toBe(FOLLOW_HOW.block);
    await chatSays(t, "/bulletin India");
    expect(lastSent()).toBe(FOLLOW_HOW.bulletin);
    // The form's own check: a month outside the years DOL's queue can be at is refused.
    await chatSays(t, "/queue PERM 2019-01");
    expect(lastSent()).toBe(FOLLOW_HOW.queue);
    await chatSays(t, "/queue 2025-11");
    expect(lastSent()).toBe(FOLLOW_HOW.queue);
    expect(await follows(t)).toEqual([]);
  });

  it("answer /employer with how to follow one from its page, since the chat can't look an employer up", async () => {
    const t = createTestContext();
    await chatSays(t, "/employer Acme Corp");
    expect(lastSent()).toBe(FOLLOW_HOW.employer);
    expect(FOLLOW_HOW.employer).toContain(`${SITE_URL}/perm-employers`);
    expect(await follows(t)).toEqual([]);
  });

  it("are words a person can read: no em dash, no exclamation mark", () => {
    for (const line of Object.values(FOLLOW_HOW)) expect(line).not.toMatch(/[—!]/);
    expect(HELP_REPLY).not.toMatch(/[—!]/);
  });
});

describe("the menu Telegram is given", () => {
  it("is the list's menu, sent on every setup run, the webhook already right or not", async () => {
    const t = createTestContext();
    answer = (method) =>
      method === "getWebhookInfo"
        ? { status: 200, json: { ok: true, result: { url: `${SITE}/telegram/webhook`, allowed_updates: ["message", "callback_query"] } } }
        : { status: 200, json: { ok: true, result: true } };
    const out = await t.action(internal.telegramSetup.connect, {});
    expect(out).toMatchObject({ ok: true, webhook: "unchanged" });
    const menu = calls.find((c) => c.method === "setMyCommands");
    expect(menu?.body).toEqual({ commands: MENU_COMMANDS.map((c) => ({ command: c.command, description: c.description })) });
  });
});
