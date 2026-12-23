import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createTestContext } from "../../test-utils/convex";
import { settleScheduled, trackedTestContext } from "../../test-utils/convexSettle";
import { internal } from "../_generated/api";

/**
 * The watch's action: the switch, the recorded state, and the one scheduled
 * admin email. Its rules (judge, step) are tested in convex/lib/serverWatch.test.ts.
 */
const originalFetch = global.fetch;

function mirrorAnswers(row: { computed_at: number; json: string } | null) {
  global.fetch = (async () => {
    const cols = [{ name: "computed_at" }, { name: "json" }];
    const rows = row ? [[{ type: "integer", value: String(row.computed_at) }, { type: "text", value: row.json }]] : [];
    return new Response(
      JSON.stringify({ results: [{ type: "ok", response: { type: "execute", result: { cols, rows } } }, { type: "ok", response: { type: "close" } }] }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  }) as unknown as typeof fetch;
}

async function scheduledEmails(t: ReturnType<typeof createTestContext>) {
  const s = await t.run(async (ctx) => ctx.db.system.query("_scheduled_functions").collect());
  return s.filter((f) => f.name.includes("sendAdminNotificationEmail"));
}

beforeEach(() => {
  vi.stubEnv("DATABASE_URL", "https://example.turso.io");
  vi.stubEnv("DATABASE_AUTH_TOKEN", "stub-token");
});
afterEach(async () => {
  await settleScheduled();
  global.fetch = originalFetch;
  vi.unstubAllEnvs();
});

describe("the server watch", () => {
  it("does nothing where SERVER_WATCH isn't on", async () => {
    const t = trackedTestContext();
    mirrorAnswers(null);
    await t.action(internal.serverWatch.check, {});
    expect(await t.run(async (ctx) => ctx.db.query("serverWatch").collect())).toHaveLength(0);
    expect(await scheduledEmails(t)).toHaveLength(0);
  });

  it("emails once when the report goes stale, and not again 15 minutes later", async () => {
    vi.stubEnv("SERVER_WATCH", "on");
    const t = trackedTestContext();
    const stale = Date.now() - 2 * 60 * 60 * 1000;
    mirrorAnswers({ computed_at: stale, json: JSON.stringify({ at: new Date(stale).toISOString(), now: { diskPct: 40 } }) });
    await t.action(internal.serverWatch.check, {});
    expect(await scheduledEmails(t)).toHaveLength(1);
    const [row] = await t.run(async (ctx) => ctx.db.query("serverWatch").collect());
    expect(row?.down).toBe(true);
    await t.action(internal.serverWatch.check, {});
    expect(await scheduledEmails(t), "a second check inside the reminder window sends nothing").toHaveLength(1);
  });

  it("pushes to the phone beside the email: once, urgent, with no address in it", async () => {
    vi.stubEnv("SERVER_WATCH", "on");
    vi.stubEnv("NTFY_TOPIC", "test_topic_123456");
    const t = trackedTestContext();
    const stale = Date.now() - 2 * 60 * 60 * 1000;
    mirrorAnswers({ computed_at: stale, json: JSON.stringify({ at: new Date(stale).toISOString(), now: { diskPct: 40 } }) });
    const mirror = global.fetch;
    const pushes: { url: string; init?: RequestInit }[] = [];
    global.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
      if (String(url).startsWith("https://ntfy.sh/")) {
        pushes.push({ url: String(url), init });
        return new Response("{}", { status: 200 });
      }
      return mirror(url, init);
    }) as typeof fetch;
    await t.action(internal.serverWatch.check, {});
    expect(await scheduledEmails(t)).toHaveLength(1);
    expect(pushes).toHaveLength(1);
    expect(pushes[0]?.url).toBe("https://ntfy.sh/test_topic_123456");
    expect((pushes[0]?.init?.headers as Record<string, string>).Priority).toBe("urgent");
    expect(String(pushes[0]?.init?.body)).toMatch(/minutes old.*Since \w{3} \w{3} \d{1,2}, \d{1,2}:\d{2} [AP]M E[SD]T\./);
    await t.action(internal.serverWatch.check, {});
    expect(pushes, "no reminder push while it lasts").toHaveLength(1);
  });

  it("mails a database that doesn't answer only on the second check in a row", async () => {
    // Arrange
    vi.stubEnv("SERVER_WATCH", "on");
    const t = trackedTestContext();
    global.fetch = (async () => {
      throw new TypeError("fetch failed");
    }) as unknown as typeof fetch;
    // Act
    await t.action(internal.serverWatch.check, {});
    const afterOne = await scheduledEmails(t);
    await t.action(internal.serverWatch.check, {});
    // Assert
    expect(afterOne, "one miss is the morning report's, not an email").toHaveLength(0);
    expect(await scheduledEmails(t)).toHaveLength(1);
    const [row] = await t.run(async (ctx) => ctx.db.query("serverWatch").collect());
    expect(row?.down).toBe(true);
    expect(row?.pendingSince, "the mailed miss is no longer pending").toBeUndefined();
  });

  it("still emails when the push fails", async () => {
    vi.stubEnv("SERVER_WATCH", "on");
    vi.stubEnv("NTFY_TOPIC", "test_topic_123456");
    const t = trackedTestContext();
    const stale = Date.now() - 2 * 60 * 60 * 1000;
    mirrorAnswers({ computed_at: stale, json: JSON.stringify({ at: new Date(stale).toISOString(), now: { diskPct: 40 } }) });
    const mirror = global.fetch;
    global.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
      if (String(url).startsWith("https://ntfy.sh/")) throw new TypeError("fetch failed");
      return mirror(url, init);
    }) as typeof fetch;
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    await t.action(internal.serverWatch.check, {});
    expect(await scheduledEmails(t)).toHaveLength(1);
    expect(log.mock.calls.flat().join(" ")).toMatch(/push not sent: ntfy unreachable/);
    log.mockRestore();
  });
});

describe("the followed receipts' watch", () => {
  const MIN = 60_000;
  const checked = (t: ReturnType<typeof trackedTestContext>, minutesAgo: number, n = 10) =>
    t.run(async (ctx) => {
      for (const r of await ctx.db.query("uscisReceipts").collect()) await ctx.db.delete(r._id);
      for (let i = 0; i < n; i += 1) {
        await ctx.db.insert("uscisReceipts", { receipt: `LIN590000000${i}`, watchers: 1, status: "Case Was Received", checkedAt: Date.now() - minutesAgo * MIN });
      }
    });
  const alarms = async (t: ReturnType<typeof trackedTestContext>) => {
    const s = await t.run(async (ctx) => ctx.db.system.query("_scheduled_functions").collect());
    return s.filter((f) => f.name.includes("sendAdminNotificationEmail")).map((f) => f.args[0] as { subject: string; body: string; route: string });
  };

  it("hears a job that runs on time and sends nothing, once, and once more when it's fixed", async () => {
    vi.stubEnv("SERVER_WATCH", "on");
    const t = trackedTestContext();
    await checked(t, 168);
    // The job's posts keep arriving on time: one empty, one with a single receipt's answer. Neither is a round.
    await t.run(async (ctx) => {
      await ctx.db.insert("uscisWatchMeta", { key: "main", receipts: 10 });
    });
    await t.mutation(internal.uscisAlerts.recordResults, { results: [] });
    await t.mutation(internal.uscisAlerts.recordResults, {
      results: [{ receipt: "LIN5900000003", status: "Case Was Received", group: "waiting", form: null, checkedAt: Date.now() }],
    });

    await t.action(internal.serverWatch.checkReceipts, {});
    await t.action(internal.serverWatch.checkReceipts, {});
    const started = await alarms(t);
    expect(started.map((a) => [a.subject, a.route])).toEqual([["Receipt alerts: stopped updating", "watch.receipts"]]);
    expect(started[0]!.body).toMatch(/haven't been updated for 168 minutes.*The last round was \w{3} \w{3} \d{1,2}, \d{1,2}:\d{2} [AP]M E[SD]T/);
    expect(started[0]!.body).toContain("the log of the job that sends the answers");
    expect(started[0]!.body, "never a receipt number").not.toMatch(/[A-Z]{3}\d{10}/);

    await checked(t, 5);
    await t.action(internal.serverWatch.checkReceipts, {});
    await t.action(internal.serverWatch.checkReceipts, {});
    expect((await alarms(t)).map((a) => a.subject)).toEqual(["Receipt alerts: stopped updating", "Receipt alerts: updating again"]);
  });

  it("stays quiet at the hourly pace, and with nobody following", async () => {
    vi.stubEnv("SERVER_WATCH", "on");
    const t = trackedTestContext();
    await t.action(internal.serverWatch.checkReceipts, {});
    await checked(t, 75);
    await t.action(internal.serverWatch.checkReceipts, {});
    expect(await alarms(t)).toEqual([]);
  });

  it("keeps its state apart from the server's", async () => {
    vi.stubEnv("SERVER_WATCH", "on");
    const t = trackedTestContext();
    await checked(t, 168);
    await t.action(internal.serverWatch.checkReceipts, {});
    mirrorAnswers({ computed_at: Date.now(), json: JSON.stringify({ now: { diskPct: 40 } }) });
    await t.action(internal.serverWatch.check, {});
    const rows = await t.run(async (ctx) => ctx.db.query("serverWatch").collect());
    expect(Object.fromEntries(rows.map((r) => [r.key, r.down]))).toEqual({ receipts: true, server: false });
  });
});
