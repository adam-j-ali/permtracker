import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createTestContext, fillRateWindow } from "../../test-utils/convex";
import { api, internal } from "../_generated/api";
import { GLOBAL_BUDGET, IP_HASH_KEEP_MS, PER_IP, PER_POST_PER_IP } from "../consularReports";
import { EXTRAS_CLOSED, PETITION_CLOSED } from "../lib/consularReport";

/**
 * Consulate reports: the save path's refusals and limits (each refusal leaves no charge and no row), that a
 * person can read, edit and remove only their own report, the three-report floor on every public figure,
 * that a hidden report leaves every figure, and that the address hash is cleared about a day later. The
 * budget tests fill until the endpoint says no and THROW if it never does, so an unexhausted limit can't pass.
 */

type T = ReturnType<typeof createTestContext>;

const POST = "mumbai";
const KEY = "1".repeat(64);
const IP_A = "a".repeat(64);
const IP_B = "b".repeat(64);
const ADMIN = "admin@consular-test.com";

/** A recent interview, so every report lands in the windows whatever day the suite runs. */
const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);

beforeEach(() => {
  vi.stubEnv("ADMIN_EMAIL", ADMIN);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

const save = (over: Record<string, unknown> = {}, who: { key?: string; ip?: string; post?: string } = {}) => ({
  post: who.post ?? POST,
  editKeyHash: who.key ?? KEY,
  ipHash: who.ip ?? IP_A,
  input: { category: "employment", outcome: "issued", interviewOn: daysAgo(2), ...over },
});

const rows = (t: T) => t.run((ctx) => ctx.db.query("consularReports").take(1000));
const charges = (t: T) => t.run((ctx) => ctx.db.query("rateLimits").take(5000));
const hex = (i: number) => i.toString(16).padStart(64, "0");

async function adminAuth(t: T) {
  const id = await t.run(async (ctx) => ctx.db.insert("users", { email: ADMIN }));
  return t.withIdentity({ subject: id, email: ADMIN });
}

describe("consularReports.save", () => {
  it("records a report, and the owner reads it back by key; nobody else can", async () => {
    const t = createTestContext();
    const r = await t.mutation(internal.consularReports.save, save({ nvcCompleteMonth: "2026-03" }));
    expect(r.ok).toBe(true);
    const mine = await t.query(internal.consularReports.mine, { post: POST, editKeyHash: KEY });
    expect(mine).toMatchObject({ category: "employment", outcome: "issued", nvcCompleteMonth: "2026-03" });
    expect(await t.query(internal.consularReports.mine, { post: POST, editKeyHash: "2".repeat(64) })).toBeNull();
    // The key is scoped to its consulate.
    expect(await t.query(internal.consularReports.mine, { post: "manila", editKeyHash: KEY })).toBeNull();
  });

  it("keeps every detail a stamping report carries, and reads them back", async () => {
    const t = createTestContext();
    const details = {
      category: "h1b",
      mode: "interview",
      interviewOn: daysAgo(10),
      outcome: "221g",
      slipColor: "white",
      askedToEmailDocs: "yes",
      holdReason: "admin",
      resolvedOn: daysAgo(3),
    };
    const r = await t.mutation(internal.consularReports.save, save(details));
    expect(r.ok).toBe(true);
    expect(await t.query(internal.consularReports.mine, { post: POST, editKeyHash: KEY })).toEqual(details);
  });

  it("keeps the exact category and who cancelled, and reads them back", async () => {
    const t = createTestContext();
    const details = { category: "family", line: "f2a", scheduledOn: daysAgo(20), interviewOn: daysAgo(2), outcome: "cancelled", cancelledBy: "consulate" };
    expect((await t.mutation(internal.consularReports.save, save(details))).ok).toBe(true);
    expect(await t.query(internal.consularReports.mine, { post: POST, editKeyHash: KEY })).toEqual(details);
    // An exact category from another kind of visa is refused and nothing changes.
    const bad = await t.mutation(internal.consularReports.save, save({ ...details, line: "eb2" }));
    expect(bad.ok).toBe(false);
    expect(await t.query(internal.consularReports.mine, { post: POST, editKeyHash: KEY })).toEqual(details);
  });

  it("an edit replaces every field, so a cleared date is really cleared, and keeps one row", async () => {
    const t = createTestContext();
    await t.mutation(internal.consularReports.save, save({ scheduledOn: daysAgo(20) }));
    const again = await t.mutation(internal.consularReports.save, save({ scheduledOn: null, outcome: "221g" }));
    expect(again.message).toMatch(/updated/);
    const all = await rows(t);
    expect(all).toHaveLength(1);
    expect(all[0]!.scheduledOn).toBeUndefined();
    expect(all[0]!.outcome).toBe("221g");
  });

  it.each([
    ["a post that isn't a slug", save({}, { post: "Mumbai!" })],
    ["a malformed key hash", save({}, { key: "short" })],
    ["a malformed address hash", save({}, { ip: "nope" })],
    ["no date", save({ interviewOn: null })],
    ["a date in the future", save({ interviewOn: "2099-01-01" })],
    ["a date before 2020", save({ interviewOn: "2019-06-01" })],
    ["a category off the list", save({ category: "eb5" })],
    ["a refusal ground without a refusal", save({ refusalGround: "public-charge" })],
  ])("refuses %s, and writes and charges nothing", async (_, args) => {
    const t = createTestContext();
    const r = await t.mutation(internal.consularReports.save, args as never);
    expect(r.ok).toBe(false);
    expect(await rows(t)).toHaveLength(0);
    expect(await charges(t)).toHaveLength(0);
  });

  it("rejects a field the form doesn't have, such as a name or a case number", async () => {
    const t = createTestContext();
    const args = save();
    (args.input as Record<string, unknown>).name = "Pat";
    await expect(t.mutation(internal.consularReports.save, args as never)).rejects.toThrow();
    expect(await rows(t)).toHaveLength(0);
  });

  it("caps reports per consulate per address BEFORE charging any limit", async () => {
    const t = createTestContext();
    for (let i = 0; i < PER_POST_PER_IP; i++) {
      const r = await t.mutation(internal.consularReports.save, save({}, { key: hex(i + 10) }));
      expect(r.ok).toBe(true);
    }
    const before = await charges(t);
    const next = await t.mutation(internal.consularReports.save, save({}, { key: hex(99) }));
    expect(next).toMatchObject({ ok: false, throttled: true });
    expect((await charges(t)).length).toBe(before.length);
    expect(await rows(t)).toHaveLength(PER_POST_PER_IP);
    // Another consulate from the same address is still open.
    const elsewhere = await t.mutation(internal.consularReports.save, save({}, { key: hex(99), post: "manila" }));
    expect(elsewhere.ok).toBe(true);
  });

  it("the per-address hourly limit refuses", async () => {
    const t = createTestContext();
    await fillRateWindow(t, IP_A, "consular-report-save", PER_IP.limit);
    const r = await t.mutation(internal.consularReports.save, save());
    expect(r).toMatchObject({ ok: false, throttled: true });
    expect(await rows(t)).toHaveLength(0);
  });

  it("the global daily budget refuses new reports across rotating addresses, and a refusal charges the address nothing", async () => {
    const t = createTestContext();
    const LEFT = 3;
    await fillRateWindow(t, "all", "consular-report-global", GLOBAL_BUDGET.limit - LEFT);
    let refusedAt = -1;
    for (let i = 0; i < LEFT + 20 && refusedAt < 0; i++) {
      const r = await t.mutation(internal.consularReports.save, save({}, { key: hex(i + 1), ip: hex(i + 1000), post: `post-${i}` }));
      if (!r.ok) {
        expect(r.throttled).toBe(true);
        refusedAt = i;
      }
    }
    if (refusedAt < 0) throw new Error(`${LEFT + 20} new reports were never refused`);
    expect(refusedAt).toBe(LEFT);
    // The refused address was never charged: budget before the write, and no trace of a success.
    const refusedIp = hex(refusedAt + 1000);
    const charged = (await charges(t)).filter((c) => c.identifier === refusedIp);
    expect(charged).toHaveLength(0);
    expect(await rows(t)).toHaveLength(LEFT);
  }, 30_000);

  it("an edit isn't charged to the daily budget", async () => {
    const t = createTestContext();
    await t.mutation(internal.consularReports.save, save());
    await fillRateWindow(t, "all", "consular-report-global", GLOBAL_BUDGET.limit);
    const edit = await t.mutation(internal.consularReports.save, save({ outcome: "221g" }));
    expect(edit.ok).toBe(true);
  });
});

describe("consularReports.remove", () => {
  it("removes the owner's report and only the owner's", async () => {
    const t = createTestContext();
    await t.mutation(internal.consularReports.save, save());
    await t.mutation(internal.consularReports.save, save({}, { key: "2".repeat(64), ip: IP_B }));
    const wrong = await t.mutation(internal.consularReports.remove, { post: POST, editKeyHash: "3".repeat(64) });
    expect(wrong.ok).toBe(false);
    const right = await t.mutation(internal.consularReports.remove, { post: POST, editKeyHash: KEY });
    expect(right.ok).toBe(true);
    expect((await rows(t)).map((r) => r.editKeyHash)).toEqual(["2".repeat(64)]);
  });
});

describe("what reaches the figures", () => {
  // Every figure is the server's summary (scripts/lib_reported_summary.py report_view, tested there, floor included):
  // these hold what Convex hands it.
  it("hands over every shown report and its choices, never a hash or a key", async () => {
    const t = createTestContext();
    await t.mutation(internal.consularReports.save, save());
    await t.mutation(internal.consularReports.save, save({ outcome: "221g" }, { key: "2".repeat(64), ip: IP_B }));
    await t.mutation(internal.consularReports.save, save({}, { key: hex(9), ip: hex(9), post: "manila" }));
    const got = await t.query(internal.consularReports.exportReports, {});
    expect(got.map((r) => r.post).sort()).toEqual(["manila", POST, POST].sort());
    expect(got.map((r) => r.outcome).sort()).toEqual(["221g", "issued", "issued"]);
    const text = JSON.stringify(got);
    expect(text).not.toContain(KEY);
    expect(text).not.toContain(IP_A);
    expect(text).not.toContain("editKeyHash");
  });

  it("a hidden report leaves the figures, and an admin can put it back", async () => {
    const t = createTestContext();
    for (let i = 0; i < 3; i++) {
      await t.mutation(internal.consularReports.save, save({}, { key: hex(i + 1), ip: hex(i + 50) }));
    }
    const [first] = await rows(t);
    const admin = await adminAuth(t);
    await admin.mutation(api.consularReports.setHiddenForAdmin, { id: first!._id, hidden: true });
    expect(await t.query(internal.consularReports.exportReports, {})).toHaveLength(2);
    const listed = await admin.query(api.consularReports.listForAdmin, {});
    expect(listed.find((r) => r.id === first!._id)?.hidden).toBe(true);
    await admin.mutation(api.consularReports.setHiddenForAdmin, { id: first!._id, hidden: false });
    expect(await t.query(internal.consularReports.exportReports, {})).toHaveLength(3);
  });

  it("the admin list and hide refuse anyone but the admin", async () => {
    const t = createTestContext();
    await t.mutation(internal.consularReports.save, save());
    const [row] = await rows(t);
    const someone = await t.run(async (ctx) => ctx.db.insert("users", { email: "someone@example.com" }));
    const them = t.withIdentity({ subject: someone, email: "someone@example.com" });
    await expect(them.query(api.consularReports.listForAdmin, {})).rejects.toThrow();
    await expect(them.mutation(api.consularReports.setHiddenForAdmin, { id: row!._id, hidden: true })).rejects.toThrow();
    expect((await rows(t))[0]!.hidden).toBeUndefined();
  });

  it("the CLI hide mirrors the timelines' one", async () => {
    const t = createTestContext();
    await t.mutation(internal.consularReports.save, save());
    const [row] = await rows(t);
    await t.mutation(internal.consularReports.hide, { id: row!._id, hidden: true });
    expect(await t.query(internal.consularReports.exportReports, {})).toEqual([]);
  });
});

describe("an open slot and an expedite request, behind CONSULAR_REPORT_EXTRAS_OPEN", () => {
  const open = (on: boolean) => vi.stubEnv("CONSULAR_REPORT_EXTRAS_OPEN", on ? "on" : "");
  const EXTRAS = { slotSeenOn: daysAgo(6), expediteAskedOn: daysAgo(20), expediteAnswer: "approved" };

  it.each([
    ["an open slot", { slotSeenOn: daysAgo(6) }],
    ["an expedite request", { expediteAskedOn: daysAgo(20), expediteAnswer: "pending" }],
    ["an expedite answer alone", { expediteAnswer: "refused" }],
  ])("refuses %s while the switch is off, in a plain sentence, and writes and charges nothing", async (_, extra) => {
    open(false);
    const t = createTestContext();
    const r = await t.mutation(internal.consularReports.save, save(extra));
    expect(r).toEqual({ ok: false, message: EXTRAS_CLOSED });
    expect(await rows(t)).toHaveLength(0);
    expect(await charges(t)).toHaveLength(0);
    expect(await t.query(api.consularReports.extrasOpen, {})).toBe(false);
  });

  it("a report without them saves and reads back the same with the switch off or on", async () => {
    const plain = { category: "family", line: "f2a", nvcCompleteMonth: "2026-03", interviewOn: daysAgo(2), outcome: "issued" };
    const read: unknown[] = [];
    for (const on of [false, true]) {
      open(on);
      const t = createTestContext();
      expect((await t.mutation(internal.consularReports.save, save({ ...plain, slotSeenOn: null, expediteAnswer: "" }))).ok).toBe(true);
      read.push(await t.query(internal.consularReports.mine, { post: POST, editKeyHash: KEY }));
      const [row] = await rows(t);
      expect(Object.keys(row!).filter((k) => k.startsWith("slot") || k.startsWith("expedite"))).toEqual([]);
    }
    expect(read[0]).toEqual(plain);
    expect(read[1]).toEqual(plain);
  });

  it("while on, keeps them for the owner and the figures; switched off, they leave both and an edit clears them", async () => {
    open(true);
    const t = createTestContext();
    expect(await t.query(api.consularReports.extrasOpen, {})).toBe(true);
    expect((await t.mutation(internal.consularReports.save, save(EXTRAS))).ok).toBe(true);
    expect(await t.query(internal.consularReports.mine, { post: POST, editKeyHash: KEY })).toMatchObject(EXTRAS);
    expect((await t.query(internal.consularReports.exportReports, {}))[0]).toMatchObject(EXTRAS);

    open(false);
    const mine = await t.query(internal.consularReports.mine, { post: POST, editKeyHash: KEY });
    expect(mine).toMatchObject({ category: "employment", outcome: "issued" });
    expect(mine).not.toHaveProperty("slotSeenOn");
    expect(mine).not.toHaveProperty("expediteAnswer");
    const exported = (await t.query(internal.consularReports.exportReports, {}))[0]!;
    expect(Object.keys(exported).filter((k) => k.startsWith("slot") || k.startsWith("expedite"))).toEqual([]);
    // The form sends what it shows, so an edit while off keeps none of them.
    expect((await t.mutation(internal.consularReports.save, save({ outcome: "221g" }))).ok).toBe(true);
    const [row] = await rows(t);
    expect([row!.slotSeenOn, row!.expediteAskedOn, row!.expediteAnswer]).toEqual([undefined, undefined, undefined]);
  });

  it("takes an expedite answer only with the day it was asked, and the reverse", async () => {
    open(true);
    const t = createTestContext();
    expect((await t.mutation(internal.consularReports.save, save({ expediteAnswer: "approved" }))).ok).toBe(false);
    expect((await t.mutation(internal.consularReports.save, save({ expediteAskedOn: daysAgo(4) }))).ok).toBe(false);
    expect((await t.mutation(internal.consularReports.save, save({ expediteAnswer: "maybe", expediteAskedOn: daysAgo(4) }))).ok).toBe(false);
    expect(await rows(t)).toHaveLength(0);
  });
});

describe("a K-1's I-129F, behind K1_PETITION_DATES_OPEN", () => {
  const open = (on: boolean) => vi.stubEnv("K1_PETITION_DATES_OPEN", on ? "on" : "");
  const PETITION = { petitionFiledOn: daysAgo(400), petitionApprovedOn: daysAgo(90) };
  const K1 = { category: "k1", interviewOn: daysAgo(4), outcome: "issued", line: null, ...PETITION };

  it("refuses the days while the switch is off, and writes nothing", async () => {
    open(false);
    const t = createTestContext();
    expect(await t.query(api.consularReports.petitionOpen, {})).toBe(false);
    expect(await t.mutation(internal.consularReports.save, save(K1))).toEqual({ ok: false, message: PETITION_CLOSED });
    expect(await rows(t)).toHaveLength(0);
  });

  it("keeps them while on, and leaves the form and the figures once it's off again", async () => {
    open(true);
    const t = createTestContext();
    expect((await t.mutation(internal.consularReports.save, save(K1))).ok).toBe(true);
    expect((await t.query(internal.consularReports.exportReports, {}))[0]).toMatchObject(PETITION);
    open(false);
    expect(await t.query(internal.consularReports.mine, { post: POST, editKeyHash: KEY })).not.toHaveProperty("petitionFiledOn");
    expect((await t.query(internal.consularReports.exportReports, {}))[0]).not.toHaveProperty("petitionApprovedOn");
  });

  it("takes them on a K-1 only, in order", async () => {
    open(true);
    const t = createTestContext();
    expect((await t.mutation(internal.consularReports.save, save({ ...K1, category: "immediate" }))).message).toBe("The I-129F's dates go with a K-1.");
    expect((await t.mutation(internal.consularReports.save, save({ ...K1, petitionFiledOn: daysAgo(30) }))).message).toBe("The I-129F's approval is dated before the I-129F's filing.");
    expect((await t.mutation(internal.consularReports.save, save({ ...K1, petitionApprovedOn: daysAgo(1) }))).message).toBe("The interview is dated before the I-129F's approval.");
    expect(await rows(t)).toHaveLength(0);
  });
});

describe("the address hash", () => {
  it("is cleared about a day after the report is saved, and the per-post cap opens with it", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-05T12:00:00Z"));
    const t = createTestContext();
    for (let i = 0; i < PER_POST_PER_IP; i++) {
      await t.mutation(internal.consularReports.save, save({ interviewOn: "2026-11-02" }, { key: hex(i + 10) }));
    }
    expect(await t.mutation(internal.consularReports.clearIpHashes, {})).toBe(0);
    expect((await rows(t)).every((r) => r.ipHash === IP_A)).toBe(true);

    vi.setSystemTime(new Date(Date.parse("2026-11-05T12:00:00Z") + IP_HASH_KEEP_MS + 60_000));
    expect(await t.mutation(internal.consularReports.clearIpHashes, {})).toBe(PER_POST_PER_IP);
    const after = await rows(t);
    expect(after.every((r) => r.ipHash === undefined && r.ipHashUntil === undefined)).toBe(true);
    // The rows themselves stay, and the same connection can report again.
    expect(after).toHaveLength(PER_POST_PER_IP);
    const again = await t.mutation(internal.consularReports.save, save({ interviewOn: "2026-11-02" }, { key: hex(77) }));
    expect(again.ok).toBe(true);
  });
});

describe("the HTTP routes", () => {
  const post = (t: T, path: string, body: unknown) =>
    t.fetch(path, { method: "POST", headers: { "x-forwarded-for": "203.0.113.7" }, body: JSON.stringify(body) });
  // Every save checks its consulate against the mirror first: answer that check with the test's consulate, so no
  // route test reaches for a database (the tests below that are about the check set their own answers).
  const routesFetch = global.fetch;
  beforeEach(() => {
    vi.stubEnv("DATABASE_URL", "libsql://example.turso.io");
    vi.stubEnv("DATABASE_AUTH_TOKEN", "stub-token");
    global.fetch = (async (_url: unknown, init?: { body?: string }) => {
      const body = JSON.parse(init?.body ?? "{}") as { requests: { type: string; stmt?: { sql: string } }[] };
      const results = body.requests.map((req) => {
        if (req.type !== "execute" || !req.stmt) return { type: "ok", response: { type: "close" } };
        const scheduling = req.stmt.sql.includes("FROM iv_scheduling");
        const cols = scheduling ? ["post_key", "post"] : ["group_key", "key"];
        const rows = scheduling ? [[{ type: "text", value: POST }, { type: "text", value: "Mumbai (Bombay)" }]] : [];
        return { type: "ok", response: { type: "execute", result: { cols: cols.map((name) => ({ name })), rows } } };
      });
      return new Response(JSON.stringify({ results }), { status: 200 });
    }) as unknown as typeof fetch;
  });
  afterEach(() => {
    global.fetch = routesFetch;
  });

  it("saves, reads back and removes by the browser's key, which is never stored as sent", async () => {
    const t = createTestContext();
    const key = "c".repeat(64);
    const saved = await post(t, "/consular-report/save", { post: POST, key, category: "h1b", outcome: "waiting", scheduledOn: daysAgo(3) });
    expect(saved.status).toBe(200);
    const [row] = await rows(t);
    expect(row!.editKeyHash).toMatch(/^[0-9a-f]{64}$/);
    expect(row!.editKeyHash).not.toBe(key);
    const mine = (await (await post(t, "/consular-report/mine", { post: POST, key })).json()) as { mine: { category: string } | null };
    expect(mine.mine?.category).toBe("h1b");
    const removed = await post(t, "/consular-report/remove", { post: POST, key });
    expect(removed.status).toBe(200);
    expect(await rows(t)).toHaveLength(0);
  });

  it("with the form's check on, takes a report beside a full-length token and refuses one whose check fails", async () => {
    vi.stubEnv("FORM_CHECK_OPEN", "on");
    vi.stubEnv("TURNSTILE_SECRET_KEY", "secret");
    const lists = global.fetch;
    let good = true;
    global.fetch = (async (url: unknown, init?: RequestInit) =>
      String(url).includes("siteverify")
        ? new Response(JSON.stringify(good ? { success: true, action: "consular-report" } : { success: false }))
        : lists(url as string, init)) as unknown as typeof fetch;
    const t = createTestContext();
    const report = (key: string, turnstile?: string) => post(t, "/consular-report/save", { post: POST, key: key.repeat(64), category: "h1b", outcome: "waiting", scheduledOn: daysAgo(3), turnstile });
    expect((await report("c", "x".repeat(2_048))).status).toBe(200);
    expect((await report("d")).status).toBe(200);
    good = false;
    expect((await report("e", "bad")).status).toBe(400);
    expect((await rows(t)).map((r) => r.unchecked)).toEqual([undefined, true]);
    vi.unstubAllEnvs();
  });

  it("refuses an oversized or malformed body before anything else runs", async () => {
    const t = createTestContext();
    const big = await post(t, "/consular-report/save", { post: POST, key: "c".repeat(64), outcome: "x".repeat(5_000) });
    expect(big.status).toBe(400);
    const badKey = await post(t, "/consular-report/save", { post: POST, key: "nope", category: "h1b", outcome: "waiting" });
    expect(badKey.status).toBe(400);
    const longField = await post(t, "/consular-report/save", { post: POST, key: "c".repeat(64), category: "x".repeat(40), outcome: "waiting" });
    expect(longField.status).toBe(400);
    expect(await rows(t)).toHaveLength(0);
    expect(await charges(t)).toHaveLength(0);
  });

  describe("the consulate the report names", () => {
    const originalFetch = global.fetch;
    const cell = (v: string) => ({ type: "text", value: v });
    /** The mirror's two post tables: the scheduling tool's names and the issuance tables' names. */
    function stubPosts(answer: "ok" | "down") {
      global.fetch = (async (_url: unknown, init?: { body?: string }) => {
        if (answer === "down") return new Response("down", { status: 502 });
        const body = JSON.parse(init?.body ?? "{}") as { requests: { type: string; stmt?: { sql: string } }[] };
        const results = body.requests.map((req) => {
          if (req.type !== "execute" || !req.stmt) return { type: "ok", response: { type: "close" } };
          const scheduling = req.stmt.sql.includes("FROM iv_scheduling");
          const cols = scheduling ? ["post_key", "post"] : ["group_key", "key"];
          const found = scheduling ? [["mumbai", "Mumbai (Bombay)"]] : [["rio de janeiro", "Rio de Janeiro"]];
          return {
            type: "ok",
            response: { type: "execute", result: { cols: cols.map((name) => ({ name })), rows: found.map((r) => r.map(cell)) } },
          };
        });
        return new Response(JSON.stringify({ results }), { status: 200 });
      }) as unknown as typeof fetch;
    }
    beforeEach(() => {
      vi.stubEnv("DATABASE_URL", "libsql://example.turso.io");
      vi.stubEnv("DATABASE_AUTH_TOKEN", "stub-token");
    });
    afterEach(() => {
      global.fetch = originalFetch;
    });
    const report = (post: string) => ({ post, key: "c".repeat(64), category: "h1b", outcome: "waiting", scheduledOn: daysAgo(3) });

    it("refuses a consulate this site doesn't list, before anything is stored or charged", async () => {
      const t = createTestContext();
      stubPosts("ok");
      const res = await post(t, "/consular-report/save", report("made-up-post"));
      expect(res.status).toBe(400);
      expect(await res.json()).toMatchObject({ ok: false, message: "That isn't a consulate this site lists." });
      expect(await rows(t)).toHaveLength(0);
      expect(await charges(t)).toHaveLength(0);
    });

    it("takes a consulate named by either of State's tables", async () => {
      const t = createTestContext();
      stubPosts("ok");
      expect((await post(t, "/consular-report/save", report("mumbai"))).status).toBe(200);
      expect((await post(t, "/consular-report/save", { ...report("rio-de-janeiro"), key: "d".repeat(64) })).status).toBe(200);
      expect((await rows(t)).map((r) => r.post).sort()).toEqual(["mumbai", "rio-de-janeiro"]);
    });

    it("lets the report through when the list can't be read, and records the failed read", async () => {
      // Reports post at once and are moderated after: a lost report is worse than a junk slug removed later.
      const t = createTestContext();
      stubPosts("down");
      expect((await post(t, "/consular-report/save", report("made-up-post"))).status).toBe(200);
      expect(await rows(t)).toHaveLength(1);
      const recorded = await t.run(async (ctx) =>
        (await ctx.db.system.query("_scheduled_functions").collect()).filter((j) => j.name.includes("systemErrors")),
      );
      expect(recorded).toHaveLength(1);
    });
  });

  it("answers a refusal by a limit with 429", async () => {
    const t = createTestContext();
    await fillRateWindow(t, "all", "consular-report-global", GLOBAL_BUDGET.limit);
    const res = await post(t, "/consular-report/save", { post: POST, key: "c".repeat(64), category: "h1b", outcome: "waiting", scheduledOn: daysAgo(3) });
    expect(res.status).toBe(429);
  });
});

describe("consularReports.emailOwnerDaily", () => {
  const OWNER = "owner@example.com";
  const WORKER = "https://mail.example.com/owner";

  function stubWorker() {
    vi.stubEnv("SECURITY_ALERT_EMAIL", OWNER);
    vi.stubEnv("OWNER_MAIL_URL", WORKER);
    vi.stubEnv("OWNER_MAIL_KEY", "key");
    vi.stubEnv("AUTH_RESEND_KEY", "re_test");
    const calls = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => new Response(JSON.stringify({ ok: true }), { status: 200 }));
    vi.stubGlobal("fetch", calls);
    return calls;
  }

  const report = (post: string, createdAt: number, updatedAt: number, outcome = "221g") => ({
    post,
    category: "h1b" as const,
    outcome: outcome as "221g",
    editKeyHash: KEY,
    createdAt,
    updatedAt,
  });

  it("sends nothing on a day with no reports", async () => {
    const calls = stubWorker();
    const t = createTestContext();
    const old = Date.now() - 3 * 86_400_000;
    await t.run((ctx) => ctx.db.insert("consularReports", report("manila", old, old)));
    await t.action(internal.consularReports.emailOwnerDaily, {});
    expect(calls).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it("lists the day's new and edited reports, once, through the Worker, and leaves older ones out", async () => {
    const calls = stubWorker();
    const t = createTestContext();
    const now = Date.now();
    const old = now - 3 * 86_400_000;
    await t.run(async (ctx) => {
      await ctx.db.insert("consularReports", report("manila", now - 60_000, now - 60_000));
      await ctx.db.insert("consularReports", report("ciudad-juarez", old, now - 120_000, "refused"));
      await ctx.db.insert("consularReports", report("mumbai", old, old));
    });
    await t.action(internal.consularReports.emailOwnerDaily, {});
    const sends = calls.mock.calls.filter(([u]) => String(u) === WORKER);
    expect(sends).toHaveLength(1);
    const body = JSON.parse(String(sends[0]![1]?.body)) as { to: string; subject: string; text: string };
    expect(body.to).toBe(OWNER);
    expect(body.subject).toBe("Consulate reports today: 2 reports");
    expect(body.text).toContain("1 new, 1 edited");
    expect(body.text).toContain("Manila, H-1B");
    expect(body.text).toContain("Ciudad Juarez, H-1B: Refused");
    expect(body.text).not.toContain("Mumbai");
    expect(body.text).toContain("/admin#reviews");
    vi.unstubAllGlobals();
  });
});
