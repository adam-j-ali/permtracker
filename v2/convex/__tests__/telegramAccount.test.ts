import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * A Telegram chat linked to a PERM Tracker account (convex/telegramAccount.ts): the switch that keeps it off, the
 * one-time code from Settings (made once, kept as a hash, used once, a few tries a chat), /mine with the account's road
 * and alerts, /mine follow through the chat's own follows, and every way the link ends. Through the real webhook,
 * mocked at fetch (Telegram's Bot API, never called for real) and the public mirror.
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
const { api, internal } = await import("../_generated/api");
const { webhookSecret } = await import("../lib/telegramDelivery");
const { TELEGRAM_CHAT_LINK_LIMIT } = await import("../lib/alertBudgets");
const { menuCommands } = await import("../lib/telegramCommands");
const { nowStepLabel } = await import("../lib/road/caseRoadView");
const { buildDefaultProfile } = await import("../lib/userDefaults");
const words = await import("../lib/telegramWords");

type T = ReturnType<typeof createTestContext>;
type UserId = Awaited<ReturnType<typeof makeUser>>;

const TOKEN = "123456:test-token-not-real";
const CHAT = 5151;
const OTHER_CHAT = 6262;
const SITE = "https://example.convex.site";
const EMAIL = "waiting@example.com";
const PERM = "G-100-26059-671463";
const I140 = "IOE0000000012";
const K1 = "IOE0000000034";
const LCA = "I-200-26045-123456";

let calls: { method: string; body: Record<string, unknown> }[] = [];

function fakeFetch(input: string | URL | Request, init?: RequestInit): Promise<Response> {
  const url = String(input instanceof Request ? input.url : input);
  const m = /^https:\/\/api\.telegram\.org\/bot([^/]+)\/(\w+)$/.exec(url);
  if (!m) return Promise.reject(new Error(`unexpected fetch ${url}`));
  const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};
  calls.push({ method: m[2]!, body });
  if (m[2] === "getMe") return Promise.resolve(Response.json({ ok: true, result: { id: 1, is_bot: true, username: "PermTrackerTestBot" } }));
  return Promise.resolve(Response.json({ ok: true, result: true }));
}

/** What the bot sent to one chat, in order. */
const sentTo = (chat: number) => calls.filter((c) => c.method === "sendMessage" && c.body.chat_id === chat).map((c) => String(c.body.text));
const lastTo = (chat: number) => {
  const all = sentTo(chat);
  return all[all.length - 1] ?? "";
};
const links = (t: T) => t.run(async (ctx) => ctx.db.query("telegramAccounts").collect());
const follows = (t: T) => t.run(async (ctx) => (await ctx.db.query("telegramFollows").collect()).filter((f) => f.closedAt === undefined));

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

/** An account with its role from setup: someone waiting on their own case unless it says it manages cases. */
async function makeUser(t: T, email = EMAIL, verified = true, role = "Waiting on my own case") {
  return await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", { email });
    await ctx.db.insert("authAccounts", { userId, provider: "password", providerAccountId: email, ...(verified ? { emailVerified: email } : {}) });
    await ctx.db.insert("userProfiles", { ...buildDefaultProfile(userId), jobTitle: role });
    return userId;
  });
}
const as = (t: T, userId: UserId) => t.withIdentity({ subject: userId });

/** A code from Settings, as the page gets it. */
async function codeFor(t: T, userId: UserId): Promise<{ code: string; url: string }> {
  const made = await as(t, userId).action(api.telegramAccount.connect, {});
  if (!made.ok) throw new Error(made.message);
  return made;
}

/** A case of the person's own, as the case form saves one. */
const CASE_BASE = {
  employerName: "",
  positionTitle: "",
  caseStatus: "pwd",
  progressStatus: "working",
  rfiEntries: [],
  rfeEntries: [],
  notes: [],
  isProfessionalOccupation: false,
  isFavorite: false,
  priorityLevel: "normal",
  tags: [],
  calendarSyncEnabled: false,
  documents: [],
  recruitmentApplicantsCount: 0,
  additionalRecruitmentMethods: [],
};
async function addCase(t: T, userId: UserId, fields: Record<string, unknown>) {
  return await t.run(async (ctx) => ctx.db.insert("cases", { ...CASE_BASE, userId, createdAt: Date.now(), updatedAt: Date.now(), ...fields } as never));
}

beforeEach(() => {
  calls = [];
  vi.stubGlobal("fetch", vi.fn(fakeFetch));
  vi.stubEnv("TELEGRAM_BOT_TOKEN", TOKEN);
  vi.stubEnv("IP_HASH_SECRET", "test-ip-secret");
  vi.stubEnv("CONVEX_SITE_URL", SITE);
  vi.stubEnv("TELEGRAM_ACCOUNT_LINK", "on");
});

afterEach(async () => {
  await settleScheduled();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("the switch", () => {
  it("keeps linking off until it's on: no code, no Connect, /link and /mine say so, and the menu leaves them out", async () => {
    vi.stubEnv("TELEGRAM_ACCOUNT_LINK", "");
    const t = createTestContext();
    const u = await makeUser(t);
    expect(await as(t, u).query(api.telegramAccount.state, {})).toEqual({ on: false, linked: false, linkedAt: null });
    expect(await as(t, u).action(api.telegramAccount.connect, {})).toMatchObject({ ok: false });
    await chatSays(t, "/link ABCDE-FGHJK");
    expect(lastTo(CHAT)).toBe(words.ACCOUNT_OFF_REPLY);
    await chatSays(t, "/mine");
    expect(lastTo(CHAT)).toBe(words.ACCOUNT_OFF_REPLY);
    expect(await links(t)).toEqual([]);

    await t.action(internal.telegramSetup.connect, {});
    const menu = calls.find((c) => c.method === "setMyCommands")?.body.commands as { command: string }[];
    expect(menu.map((c) => c.command)).not.toContain("mine");
    expect(menu).toEqual(menuCommands({ account: false, month: false }));
  });

  it("puts the account commands in the menu once on", async () => {
    const t = createTestContext();
    await t.action(internal.telegramSetup.connect, {});
    const menu = calls.find((c) => c.method === "setMyCommands")?.body.commands as { command: string }[];
    expect(menu.map((c) => c.command)).toEqual(expect.arrayContaining(["mine", "link", "unlink"]));
  });
});

describe("linking a chat with a code from Settings", () => {
  it("links the chat that sends the code by the link's Start, once, keeping only the code's hash", async () => {
    const t = createTestContext();
    const u = await makeUser(t);
    expect(await as(t, u).query(api.telegramAccount.state, {})).toEqual({ on: true, linked: false, linkedAt: null });
    const { code, url } = await codeFor(t, u);
    expect(code).toMatch(/^[0-9A-Z]{5}-[0-9A-Z]{5}$/);
    expect(url).toBe(`https://t.me/PermTrackerTestBot?start=link_${code.replace("-", "")}`);
    const waiting = await links(t);
    expect(waiting).toHaveLength(1);
    expect(waiting[0]!.codeHash).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(waiting)).not.toContain(code.replace("-", ""));

    await chatSays(t, `/start link_${code.replace("-", "")}`);
    expect(lastTo(CHAT)).toBe(words.ACCOUNT_LINKED_REPLY);
    const [row] = await links(t);
    expect(row).toMatchObject({ userId: u, chatId: String(CHAT) });
    expect(row!.codeHash).toBeUndefined();
    expect(await as(t, u).query(api.telegramAccount.state, {})).toMatchObject({ on: true, linked: true });

    // Used: another chat sending it links nothing.
    await chatSays(t, `/link ${code}`, OTHER_CHAT);
    expect(lastTo(OTHER_CHAT)).toBe(words.LINK_EXPIRED_REPLY);
    expect((await links(t)).map((r) => r.chatId)).toEqual([String(CHAT)]);
  });

  it("takes a code typed in lower case with or without its dash, and a new link moves the account to the new chat", async () => {
    const t = createTestContext();
    const u = await makeUser(t);
    await chatSays(t, `/link ${(await codeFor(t, u)).code.toLowerCase()}`);
    expect(lastTo(CHAT)).toBe(words.ACCOUNT_LINKED_REPLY);
    await chatSays(t, `/link ${(await codeFor(t, u)).code.replace("-", " ")}`, OTHER_CHAT);
    expect(lastTo(OTHER_CHAT)).toBe(words.ACCOUNT_LINKED_REPLY);
    expect((await links(t)).map((r) => r.chatId)).toEqual([String(OTHER_CHAT)]);
    await chatSays(t, "/mine");
    expect(lastTo(CHAT)).toBe(words.NOT_LINKED_REPLY);
  });

  it("moves a chat linked to one account to the account whose code it sends", async () => {
    const t = createTestContext();
    const a = await makeUser(t, "a@example.com");
    const b = await makeUser(t, "b@example.com");
    await chatSays(t, `/link ${(await codeFor(t, a)).code}`);
    await chatSays(t, `/link ${(await codeFor(t, b)).code}`);
    const rows = await links(t);
    expect(rows.map((r) => [r.userId, r.chatId])).toEqual([[b, String(CHAT)]]);
    expect(await as(t, a).query(api.telegramAccount.state, {})).toMatchObject({ linked: false });
  });

  it("says how to link when /link has no code, and refuses an expired code", async () => {
    const t = createTestContext();
    const u = await makeUser(t);
    await chatSays(t, "/link");
    expect(lastTo(CHAT)).toBe(words.LINK_HOW_REPLY);
    const { code } = await codeFor(t, u);
    await t.run(async (ctx) => {
      const [row] = await ctx.db.query("telegramAccounts").collect();
      await ctx.db.patch(row!._id, { codeExpiresAt: Date.now() - 1 });
    });
    await chatSays(t, `/link ${code}`);
    expect(lastTo(CHAT)).toBe(words.LINK_EXPIRED_REPLY);
    expect((await links(t))[0]!.chatId).toBeUndefined();
  });

  it("charges each try to the chat, so past its few an hour even the right code is refused", async () => {
    const t = createTestContext();
    const u = await makeUser(t);
    const { code } = await codeFor(t, u);
    for (let i = 0; i < TELEGRAM_CHAT_LINK_LIMIT.limit; i++) {
      await chatSays(t, `/link ${String(i).padStart(10, "0")}`);
      expect(lastTo(CHAT)).toBe(words.LINK_EXPIRED_REPLY);
    }
    await chatSays(t, `/link ${code}`);
    expect(lastTo(CHAT)).toBe(words.LINK_TOO_MANY_REPLY);
    expect((await links(t))[0]!.chatId).toBeUndefined();
  });

  it("refuses the code of an account being deleted", async () => {
    const t = createTestContext();
    const u = await makeUser(t);
    const { code } = await codeFor(t, u);
    await t.run(async (ctx) => ctx.db.patch(u, { deletedAt: Date.now() + 86_400_000 }));
    await chatSays(t, `/link ${code}`);
    expect(lastTo(CHAT)).toBe(words.LINK_EXPIRED_REPLY);
    expect(await links(t)).toEqual([]);
    expect(await as(t, u).action(api.telegramAccount.connect, {})).toMatchObject({ ok: false });
  });
});

describe("/mine", () => {
  it("shows the road's step and numbers, the H-1B, the alerts emailed and what the chat follows, never the address", async () => {
    const t = createTestContext();
    const u = await makeUser(t);
    const road = await addCase(t, u, { ownRoad: true, caseNumber: PERM, i140ReceiptNumber: I140, caseStatus: "i140", ebCategory: "EB-2", countryOfBirth: "IN" });
    const visa = await addCase(t, u, { ownVisa: true, caseType: "h1b", lcaCaseNumber: LCA });
    await t.run(async (ctx) => {
      await ctx.db.insert("caseStatusAlerts", { email: EMAIL, caseNumber: PERM, createdAt: Date.now(), confirmedAt: Date.now() });
    });
    await chatSays(t, `/link ${(await codeFor(t, u)).code}`);
    await chatSays(t, "EAC3512345678 I-485");
    await chatSays(t, "/mine");
    const text = lastTo(CHAT);
    const step = nowStepLabel((await t.run(async (ctx) => ctx.db.get(road)))! as never);
    expect(step).toMatch(/^Now: /);
    expect(text.split("\n")).toEqual(
      expect.arrayContaining([
        "Your PERM Tracker account",
        `Your green card: ${step}`,
        `PERM case ${PERM}`,
        `I-140 receipt ${I140}`,
        "Visa bulletin line EB-2 India",
        `https://permtracker.app/cases/${road}`,
        "Your H-1B",
        `LCA ${LCA}`,
        `https://permtracker.app/cases/${visa}`,
        "Emailed to you:",
        `- ${PERM}`,
      ]),
    );
    expect(text).toContain("This chat follows one alert. /list shows them.");
    expect(text).not.toContain(EMAIL);
  });

  it("leaves the emailed alerts out while the account's address isn't proved, and says how to start an empty road", async () => {
    const t = createTestContext();
    const u = await makeUser(t, EMAIL, false);
    await t.run(async (ctx) => {
      await ctx.db.insert("caseStatusAlerts", { email: EMAIL, caseNumber: PERM, createdAt: Date.now(), confirmedAt: Date.now() });
    });
    await chatSays(t, `/link ${(await codeFor(t, u)).code}`);
    await chatSays(t, "/mine");
    const text = lastTo(CHAT);
    expect(text).toContain("Your account has no green card road yet.");
    expect(text).not.toContain("Emailed to you");
    expect(text).toContain("This chat doesn't follow anything yet.");
  });

  it("never shows a K-1 case or follows its numbers, beside the roads it does show", async () => {
    const t = createTestContext();
    const u = await makeUser(t);
    const k1 = await addCase(t, u, { ownRoad: true, caseBasis: "k1", caseStatus: "i140", k1ReceiptNumber: K1, k1FilingDate: "2026-10-01" });
    await addCase(t, u, { ownRoad: true, caseNumber: PERM, caseStatus: "i140" });
    await chatSays(t, `/link ${(await codeFor(t, u)).code}`);
    await chatSays(t, "/mine");
    expect(lastTo(CHAT)).toContain(PERM);
    expect(lastTo(CHAT)).not.toMatch(new RegExp(`${K1}|${k1}|K-1|I-129F|fianc`, "i"));
    await chatSays(t, "/mine follow");
    expect(lastTo(CHAT)).not.toContain(K1);
    expect((await follows(t)).map((r) => r.receipt ?? r.caseNumber)).toEqual([PERM]);
  });

  it("shows a case manager no road, since their cases are other people's, and follows none of them", async () => {
    const t = createTestContext();
    const u = await makeUser(t, EMAIL, true, "Immigration Attorney");
    await addCase(t, u, { caseNumber: PERM, employerName: "Client Co", positionTitle: "Engineer" });
    await chatSays(t, `/link ${(await codeFor(t, u)).code}`);
    await chatSays(t, "/mine");
    expect(lastTo(CHAT)).toContain("Your account manages cases for others, so there's no road of your own to show.");
    expect(lastTo(CHAT)).not.toContain(PERM);
    await chatSays(t, "/mine follow");
    expect(lastTo(CHAT)).toBe(words.MANAGING_MINE_REPLY);
    expect(await follows(t)).toHaveLength(0);
  });

  it("shows the priority date kept from an earlier I-140 only while its switch is on and the account allows it", async () => {
    const t = createTestContext();
    const u = await makeUser(t);
    await addCase(t, u, { ownRoad: true, caseNumber: PERM, caseStatus: "i140", ebCategory: "EB-2", countryOfBirth: "IN", eta9089FilingDate: "2024-05-01", retainedPriorityDate: "2019-03-03" });
    await chatSays(t, `/link ${(await codeFor(t, u)).code}`);
    await chatSays(t, "/mine");
    expect(lastTo(CHAT)).not.toContain("Priority date");
    vi.stubEnv("PRIORITY_DATE_OUTSIDE_OPEN", "on");
    await chatSays(t, "/mine");
    expect(lastTo(CHAT)).not.toContain("Priority date");
    await t.run((ctx) => ctx.db.patch(u, { savedFactUses: { priorityOutside: { yes: true, at: 1, version: "2026-12-24" } } }));
    await chatSays(t, "/mine");
    expect(lastTo(CHAT)).toContain("Priority date Mar 3, 2019, kept from an earlier approved I-140");
  });

  it("gives the last day to file the I-140 only while its switch is on and the account allows it", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-24T17:00:00Z"), toFake: ["Date"] });
    const t = createTestContext();
    const u = await makeUser(t);
    await addCase(t, u, { ownRoad: true, caseNumber: PERM, caseStatus: "i140", eta9089CertificationDate: "2026-10-01" });
    await chatSays(t, `/link ${(await codeFor(t, u)).code}`);
    const mine = async () => (await chatSays(t, "/mine"), lastTo(CHAT));
    expect(await mine()).not.toContain("to file the I-140");
    vi.stubEnv("FILING_DAY_OUTSIDE_OPEN", "on");
    expect(await mine()).not.toContain("to file the I-140");
    await t.run((ctx) => ctx.db.patch(u, { savedFactUses: { filingDayOutside: { yes: true, at: 1, version: "2026-12-27" } } }));
    expect(await mine()).toContain("Last day to file the I-140: March 29, 2027");
    vi.useRealTimers();
  });

  it("answers an unlinked chat with how to link", async () => {
    const t = createTestContext();
    await chatSays(t, "/mine");
    expect(lastTo(CHAT)).toBe(words.NOT_LINKED_REPLY);
  });

  it("follows each of the road's numbers here with /mine follow, through the chat's own follows, once", async () => {
    const t = createTestContext();
    const u = await makeUser(t);
    await addCase(t, u, { ownRoad: true, caseNumber: PERM, i140ReceiptNumber: I140, caseStatus: "i140", ebCategory: "EB-2", countryOfBirth: "IN" });
    await addCase(t, u, { ownVisa: true, caseType: "h1b", lcaCaseNumber: LCA });
    await chatSays(t, `/link ${(await codeFor(t, u)).code}`);
    await chatSays(t, "/mine follow");
    expect(lastTo(CHAT).split("\n").slice(0, 5)).toEqual([
      "Your road's numbers:",
      `- PERM case ${PERM}: now followed here`,
      `- I-140 receipt ${I140}: now followed here`,
      "- Visa bulletin line EB-2 India: now followed here",
      `- LCA ${LCA}: now followed here`,
    ]);
    const rows = await follows(t);
    expect(rows.map((r) => [r.kind, r.caseNumber ?? r.receipt ?? r.category, r.form ?? r.country ?? null])).toEqual([
      ["case", PERM, null],
      ["receipt", I140, "I-140"],
      ["bulletin", "EB2", "india"],
      ["case", LCA, null],
    ]);
    await chatSays(t, "/mine follow");
    expect(lastTo(CHAT)).toContain(`- PERM case ${PERM}: already followed here`);
    expect(await follows(t)).toHaveLength(4);
  });
});

describe("every way a link ends", () => {
  it("/unlink ends it and keeps the chat's follows; /stop ends both", async () => {
    const t = createTestContext();
    const u = await makeUser(t);
    await chatSays(t, `/link ${(await codeFor(t, u)).code}`);
    await chatSays(t, PERM);
    await chatSays(t, "/unlink");
    expect(lastTo(CHAT)).toBe(words.UNLINKED_REPLY);
    expect(await links(t)).toEqual([]);
    expect(await follows(t)).toHaveLength(1);
    await chatSays(t, "/unlink");
    expect(lastTo(CHAT)).toBe("This chat isn't linked to a PERM Tracker account.");

    await chatSays(t, `/link ${(await codeFor(t, u)).code}`);
    await chatSays(t, "/stop");
    expect(lastTo(CHAT)).toBe(`${words.STOPPED_REPLY} ${words.STOPPED_UNLINKED_LINE}`);
    expect(await links(t)).toEqual([]);
    expect(await follows(t)).toHaveLength(0);
  });

  it("Disconnect in Settings ends it, and /unlink works with the switch off", async () => {
    const t = createTestContext();
    const u = await makeUser(t);
    await chatSays(t, `/link ${(await codeFor(t, u)).code}`);
    expect(await as(t, u).mutation(api.telegramAccount.disconnect, {})).toMatchObject({ ok: true });
    expect(await links(t)).toEqual([]);

    await chatSays(t, `/link ${(await codeFor(t, u)).code}`);
    vi.stubEnv("TELEGRAM_ACCOUNT_LINK", "");
    // Off, Settings still shows the link so it can be disconnected there.
    expect(await as(t, u).query(api.telegramAccount.state, {})).toMatchObject({ on: false, linked: true });
    await chatSays(t, "/unlink");
    expect(lastTo(CHAT)).toBe(words.UNLINKED_REPLY);
    expect(await links(t)).toEqual([]);
  });

  it("a blocked bot ends it", async () => {
    const t = createTestContext();
    const u = await makeUser(t);
    await chatSays(t, `/link ${(await codeFor(t, u)).code}`);
    await t.mutation(internal.telegramAlerts.closeChat, { chatId: String(CHAT) });
    expect(await links(t)).toEqual([]);
  });

  it("deleting the account ends it", async () => {
    const t = createTestContext();
    const u = await makeUser(t);
    await chatSays(t, `/link ${(await codeFor(t, u)).code}`);
    await t.run(async (ctx) => ctx.db.patch(u, { deletedAt: Date.now() - 86_400_000 }));
    await t.action(internal.accountDeletion.cleanupAndPurge, { userId: u });
    expect(await links(t)).toEqual([]);
  });

  it("an unused code is cleared once its 15 minutes are up; a linked chat's row keeps its link", async () => {
    const t = createTestContext();
    const waiting = await makeUser(t, "w@example.com");
    const linked = await makeUser(t, "l@example.com");
    await codeFor(t, waiting);
    await chatSays(t, `/link ${(await codeFor(t, linked)).code}`);
    await codeFor(t, linked);
    await t.mutation(internal.retention.pruneOperationalLogs, { now: Date.now() + 16 * 60 * 1000 });
    const rows = await links(t);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ userId: linked, chatId: String(CHAT) });
    expect(rows[0]!.codeHash).toBeUndefined();
  });
});
