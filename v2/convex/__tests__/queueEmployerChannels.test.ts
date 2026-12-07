import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * DOL's queue reaching a month, and DOL moving one employer's cases, by browser notification and Telegram message
 * beside the email (convex/queuePushAlerts.ts, convex/employerPushAlerts.ts, convex/alertPushSend.ts, the "queue" and
 * "employer" kinds in convex/telegramAlerts.ts and convex/telegramSend.ts): the routes and their guards, the one
 * notification a month, the employer's name from our records, what the page already showed kept quiet, every claim
 * put back on a failure, and stop. Mocked at web-push, Telegram's Bot API (fetch) and the public mirror.
 */

const sendNotification = vi.fn();
vi.mock("web-push", () => ({ setVapidDetails: vi.fn(), sendNotification }));
const one = vi.fn();
const query = vi.fn();
vi.mock("../lib/publicMirror", () => ({ one, query, rows: vi.fn(), placeholders: (n: number) => (n > 0 ? new Array(n).fill("?").join(",") : null) }));

const { finishScheduledNow, settleScheduled, trackedTestContext: createTestContext } = await import("../../test-utils/convexSettle");
const { internal } = await import("../_generated/api");
const { easternDay } = await import("../lib/time");

type T = ReturnType<typeof createTestContext>;

const SUB = (n = 1) => JSON.stringify({ endpoint: `https://fcm.googleapis.com/fcm/send/${n}`, keys: { p256dh: "p".repeat(20), auth: "a".repeat(10) } });
const TOKEN = "123456:test-token-not-real";
const BOT = "PermTrackerTestBot";
const CHAT = 4242;
const SLUG = "adobe-inc";

const post = (t: T, path: string, body: unknown) =>
  t.fetch(path, { method: "POST", headers: { "Content-Type": "application/json", Origin: "https://permtracker.app" }, body: JSON.stringify(body) });

function isoMinus(days: number): string {
  const d = new Date(`${easternDay(Date.now())}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString().slice(0, 10);
}

/** The employer census the sweeps read, with the moves a test puts in it. */
let holdMoves: { date: string; name: string; slug: string; dir: "on" | "off"; to: string; n: number }[] = [];
const hold = (daysAgo: number, dir: "on" | "off" = "on", n = 215) => ({ date: isoMinus(daysAgo), name: "Adobe Inc.", slug: SLUG, dir, to: dir === "on" ? "APPLICATION ON HOLD" : "ANALYST REVIEW", n });
function census() {
  return {
    asOf: easternDay(Date.now()),
    pendingTotal: 250,
    nationwide: { "ANALYST REVIEW": 30, "APPLICATION ON HOLD": 216, "RECONSIDERATION APPEALS": 4 },
    minPending: 5,
    employers: [{ name: "Adobe Inc.", slug: SLUG, pending: 250, review: 220, share: 0.88, byStatus: { "ANALYST REVIEW": 30, "APPLICATION ON HOLD": 216 } }],
    logFrom: "2026-08-27",
    holdMoves,
    decisionMoves: [],
  };
}

type Call = { method: string; body: Record<string, unknown> };
let telegram: Call[] = [];
function telegramFetch(input: string | URL | Request, init?: RequestInit): Promise<Response> {
  const url = String(input instanceof Request ? input.url : input);
  const m = /^https:\/\/api\.telegram\.org\/bot[^/]+\/(\w+)$/.exec(url);
  if (!m) return Promise.reject(new Error(`unexpected fetch ${url}`));
  telegram.push({ method: m[1]!, body: init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {} });
  if (m[1] === "getMe") return Promise.resolve(Response.json({ ok: true, result: { id: 1, is_bot: true, username: BOT } }));
  return Promise.resolve(Response.json({ ok: true, result: true }));
}
const messages = () => telegram.filter((c) => c.method === "sendMessage").map((c) => String(c.body.text));

/** Ask a form's route for a link and start the chat with its code, as the person would. */
async function linkAndStart(t: T, path: string, body: Record<string, string>) {
  const res = await post(t, path, body);
  const out = (await res.json()) as { ok: boolean; url?: string; message?: string };
  expect(res.status, out.message).toBe(200);
  const code = /start=([A-Za-z0-9_-]{32})$/.exec(out.url ?? "")![1]!;
  const { webhookSecret } = await import("../lib/telegramDelivery");
  await t.fetch("/telegram/webhook", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Telegram-Bot-Api-Secret-Token": await webhookSecret(TOKEN) },
    body: JSON.stringify({ update_id: 1, message: { message_id: 1, date: 1, text: `/start ${code}`, chat: { id: CHAT, type: "private" } } }),
  });
  await finishScheduledNow(t);
}

beforeEach(() => {
  sendNotification.mockReset();
  sendNotification.mockResolvedValue({ statusCode: 201 });
  holdMoves = [];
  one.mockReset();
  one.mockImplementation(async (sql: string) => {
    if (sql.includes("FROM perm_docs")) return { json: JSON.stringify(census()), computed_at: Date.now() };
    if (sql.includes("FROM perm_entities")) return { name: "Adobe Inc." };
    return null;
  });
  query.mockReset();
  query.mockResolvedValue([]);
  telegram = [];
  vi.stubGlobal("fetch", vi.fn(telegramFetch));
  vi.stubEnv("NEXT_PUBLIC_VAPID_PUBLIC_KEY", "pub");
  vi.stubEnv("VAPID_PRIVATE_KEY", "priv");
  vi.stubEnv("TELEGRAM_BOT_TOKEN", TOKEN);
  vi.stubEnv("IP_HASH_SECRET", "test-ip-secret");
  vi.stubEnv("CONVEX_SITE_URL", "https://example.convex.site");
});

afterEach(async () => {
  await settleScheduled();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const queueRows = (t: T) => t.run(async (ctx) => ctx.db.query("queuePushAlerts").collect());
const employerRows = (t: T) => t.run(async (ctx) => ctx.db.query("employerPushAlerts").collect());
const follows = (t: T) => t.run(async (ctx) => ctx.db.query("telegramFollows").collect());
const reached = (frontier: string, queue: "perm" | "pwd-oews" = "perm") => ({ frontier, asOf: "2026-12-04", queue, source: "check" as const });

describe("a browser watching the month it filed", () => {
  it("subscribes under the queue route, and refuses a month or queue that isn't one before charging anything", async () => {
    const t = createTestContext();
    const ok = await post(t, "/queue-alert/push", { queue: "perm", filingMonth: "2025-07", subscription: SUB() });
    expect(ok.status).toBe(200);
    expect(((await ok.json()) as { message: string }).message).toBe("This browser will be notified once, when DOL's PERM analyst-review queue reaches July 2025.");
    expect((await post(t, "/queue-alert/push", { queue: "perm", filingMonth: "", subscription: SUB(2) })).status).toBe(400);
    expect((await post(t, "/queue-alert/push", { queue: "h-1b", filingMonth: "2025-07", subscription: SUB(3) })).status).toBe(400);
    const charged = await t.run(async (ctx) => (await ctx.db.query("rateLimits").collect()).filter((r) => r.action === "queue-push-subscribe-global"));
    expect(charged).toHaveLength(1);
    expect(await queueRows(t)).toHaveLength(1);
  });

  it("is told once when DOL's queue reaches its month, and never about a later month", async () => {
    const t = createTestContext();
    await post(t, "/queue-alert/push", { queue: "perm", filingMonth: "2025-07", subscription: SUB(1) });
    await post(t, "/queue-alert/push", { queue: "perm", filingMonth: "2025-11", subscription: SUB(2) });

    const out = await t.action(internal.alertPushSend.sendForQueue, reached("2025-09"));

    expect(out.sent).toBe(1);
    const payload = JSON.parse(String(sendNotification.mock.calls[0]![1])) as { title: string; body: string };
    expect(payload.title).toBe("DOL has reached September 2025 in the PERM queue");
    expect(payload.body).toContain("July 2025");
    const rows = await queueRows(t);
    expect(rows.find((r) => r.filingMonth === "2025-07")?.closedAt, "one notification, then done").toBeTypeOf("number");
    expect(rows.find((r) => r.filingMonth === "2025-11")?.closedAt).toBeUndefined();
    await t.action(internal.alertPushSend.sendForQueue, reached("2025-09"));
    expect(sendNotification).toHaveBeenCalledTimes(1);
  });

  it("holds one month a queue: a new month replaces the old", async () => {
    const t = createTestContext();
    await post(t, "/queue-alert/push", { queue: "perm", filingMonth: "2025-07", subscription: SUB() });
    await post(t, "/queue-alert/push", { queue: "perm", filingMonth: "2025-10", subscription: SUB() });
    const rows = await queueRows(t);
    expect(rows.map((r) => r.filingMonth)).toEqual(["2025-10"]);
  });

  it("is told at once when DOL's latest figure already passed the month", async () => {
    const t = createTestContext();
    await t.run(async (ctx) =>
      ctx.db.insert("dolProcessingTimes", {
        permAsOf: "2026-12-01",
        pwdAsOf: "2026-12-01",
        permQueues: [],
        permAverageDays: [],
        pwdQueues: [{ program: "PERM", oewsReceiptDate: "2026-05", nonOewsReceiptDate: "2026-02" }],
        pwdPermBacklog: [],
        sourceUrl: "https://flag.dol.gov/processingtimes",
        fetchedAt: Date.now(),
        contentHash: "h",
      }),
    );
    await post(t, "/queue-alert/push", { queue: "pwd-oews", filingMonth: "2026-04", subscription: SUB() });
    await finishScheduledNow(t);
    expect(sendNotification).toHaveBeenCalledTimes(1);
    expect(JSON.parse(String(sendNotification.mock.calls[0]![1])).title).toBe("DOL has reached May 2026 in the prevailing-wage queue");
  });

  it("puts a failed notification back for the next run", async () => {
    const t = createTestContext();
    await post(t, "/queue-alert/push", { queue: "perm", filingMonth: "2025-07", subscription: SUB() });
    sendNotification.mockRejectedValueOnce(Object.assign(new Error("push service down"), { statusCode: 503 }));
    expect((await t.action(internal.alertPushSend.sendForQueue, reached("2025-09"))).failed).toBe(1);
    expect((await queueRows(t))[0]?.closedAt).toBeUndefined();
    expect((await t.action(internal.alertPushSend.sendForQueue, reached("2025-09"))).sent).toBe(1);
  });

  it("stops with the stop route, whatever the switch says", async () => {
    const t = createTestContext();
    await post(t, "/queue-alert/push", { queue: "perm", filingMonth: "2025-07", subscription: SUB() });
    const res = await post(t, "/queue-alert/push/stop", { endpoint: "https://fcm.googleapis.com/fcm/send/1" });
    expect(((await res.json()) as { closed: number }).closed).toBe(1);
    expect((await t.action(internal.alertPushSend.sendForQueue, reached("2025-09"))).sent).toBe(0);
  });
});

describe("a Telegram chat watching the month it filed", () => {
  it("gets one message when DOL's queue reaches it, charged first, and the follow ends", async () => {
    const t = createTestContext();
    await linkAndStart(t, "/queue-alert/telegram", { queue: "perm", filingMonth: "2025-07" });
    expect(messages()[0]).toContain("once, when DOL's PERM analyst-review queue reaches July 2025");
    telegram = [];

    const out = await t.action(internal.telegramSend.sendForQueue, reached("2025-09"));

    expect(out.sent).toBe(1);
    expect(messages()[0]).toContain("The Department of Labor's PERM analyst-review queue has reached September 2025.");
    expect(messages()[0]).toContain("our daily check of DOL's case status");
    expect((await follows(t))[0]?.closedAt).toBeTypeOf("number");
    await t.action(internal.telegramSend.sendForQueue, reached("2025-09"));
    expect(messages()).toHaveLength(1);
  });

  it("refuses a link for a month that isn't one", async () => {
    const t = createTestContext();
    expect((await post(t, "/queue-alert/telegram", { queue: "perm", filingMonth: "July" })).status).toBe(400);
  });
});

describe("a browser following an employer", () => {
  it("subscribes under our name for the employer, never the form's, and keeps the page's moves quiet", async () => {
    const t = createTestContext();
    holdMoves = [hold(1)];
    const res = await post(t, "/employer-alert/push", { slug: SLUG, subscription: SUB(), employerName: "Someone Else LLC" });
    expect(((await res.json()) as { message: string }).message).toBe("This browser will be notified on a day DOL moves the PERM cases at Adobe Inc. as a group.");
    await finishScheduledNow(t);
    const [row] = await employerRows(t);
    expect(row?.employerName).toBe("Adobe Inc.");
    expect(row?.toldMoves, "the move the page already showed").toHaveLength(1);

    expect((await t.action(internal.alertPushSend.sendForEmployers, {})).sent).toBe(0);
  });

  it("refuses an employer we don't hold", async () => {
    const t = createTestContext();
    one.mockImplementation(async () => null);
    expect((await post(t, "/employer-alert/push", { slug: "no-such-employer", subscription: SUB() })).status).toBe(400);
    expect(await employerRows(t)).toHaveLength(0);
  });

  it("is told each new move once, in the email's words", async () => {
    const t = createTestContext();
    await post(t, "/employer-alert/push", { slug: SLUG, subscription: SUB() });
    await finishScheduledNow(t);
    holdMoves = [hold(0)];

    expect((await t.action(internal.alertPushSend.sendForEmployers, {})).sent).toBe(1);
    const payload = JSON.parse(String(sendNotification.mock.calls[0]![1])) as { title: string; body: string; url: string };
    expect(payload.title).toContain("Adobe Inc.");
    expect(payload.body).toMatch(/^Recorded /);
    expect(payload.url).toBe(`https://permtracker.app/perm-employers/${SLUG}`);

    await t.action(internal.alertPushSend.sendForEmployers, {});
    expect(sendNotification).toHaveBeenCalledTimes(1);
  });

  it("puts a failed notification's moves back for the next sweep", async () => {
    const t = createTestContext();
    await post(t, "/employer-alert/push", { slug: SLUG, subscription: SUB() });
    await finishScheduledNow(t);
    holdMoves = [hold(0)];
    sendNotification.mockRejectedValueOnce(Object.assign(new Error("push service down"), { statusCode: 503 }));
    expect((await t.action(internal.alertPushSend.sendForEmployers, {})).failed).toBe(1);
    expect((await employerRows(t))[0]?.toldMoves).toEqual([]);
    expect((await t.action(internal.alertPushSend.sendForEmployers, {})).sent).toBe(1);
  });
});

describe("a Telegram chat following an employer", () => {
  it("is linked under our name for the employer, the page's moves kept quiet, and told each new move once", async () => {
    const t = createTestContext();
    holdMoves = [hold(1)];
    await linkAndStart(t, "/employer-alert/telegram", { employer: SLUG, employerName: "Someone Else LLC" });
    expect(messages()[0]).toContain("the PERM cases at Adobe Inc. as a group");
    const [f] = await follows(t);
    expect(f?.employerName).toBe("Adobe Inc.");
    telegram = [];

    expect((await t.action(internal.telegramSend.sweepEmployers, {})).sent, "the move the page already showed").toBe(0);
    holdMoves = [hold(1), hold(0, "off", 40)];
    expect((await t.action(internal.telegramSend.sweepEmployers, {})).sent).toBe(1);
    expect(messages()[0]).toContain("Adobe Inc., an employer you follow on PERM Tracker:");
    await t.action(internal.telegramSend.sweepEmployers, {});
    expect(messages()).toHaveLength(1);
  });

  it("refuses a link for an employer we don't hold", async () => {
    const t = createTestContext();
    one.mockImplementation(async () => null);
    expect((await post(t, "/employer-alert/telegram", { employer: "no-such-employer" })).status).toBe(400);
  });
});
