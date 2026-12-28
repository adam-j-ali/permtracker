import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The two browser-push sweeps' quiet stops: a push that went is never sent again because the record after it
 * failed, and a deployment without its push keys tells the owner, once a day. Mocked at web-push and the mirror.
 */

const sendNotification = vi.fn();
vi.mock("web-push", () => ({ setVapidDetails: vi.fn(), sendNotification }));
const one = vi.fn();
const query = vi.fn();
vi.mock("../lib/publicMirror", () => ({ one, query, rows: vi.fn(), placeholders: (n: number) => (n > 0 ? new Array(n).fill("?").join(",") : null) }));

const { createTestContext } = await import("../../test-utils/convex");
const { internal } = await import("../_generated/api");

type T = ReturnType<typeof createTestContext>;
const SUB = JSON.stringify({ endpoint: "https://fcm.googleapis.com/fcm/send/1", keys: { p256dh: "p".repeat(20), auth: "a".repeat(10) } });
const CASE = "G-100-26100-111111";

const recorded = (t: T) =>
  t.run(async (ctx) => (await ctx.db.system.query("_scheduled_functions").collect()).filter((j) => j.name.includes("systemErrors")));

/** Make one internal mutation throw while `run` runs, as a transient failure would. */
async function failing<R>(mod: Record<string, unknown>, name: string, run: () => Promise<R>): Promise<R> {
  const fn = mod[name] as { _handler: (...a: unknown[]) => unknown };
  const real = fn._handler;
  fn._handler = async () => {
    throw new Error("stubbed record failure");
  };
  try {
    return await run();
  } finally {
    fn._handler = real;
  }
}

beforeEach(() => {
  sendNotification.mockReset();
  sendNotification.mockResolvedValue({ statusCode: 201 });
  one.mockReset();
  one.mockResolvedValue({ bulletin_month: "2026-11", final_action: JSON.stringify({ EB2: { india: "01MAR13" } }) });
  query.mockReset();
  query.mockResolvedValue([[{ case_number: CASE, current_status: "CERTIFIED", is_final: 0 }]]);
  vi.stubEnv("NEXT_PUBLIC_VAPID_PUBLIC_KEY", "pub");
  vi.stubEnv("VAPID_PRIVATE_KEY", "priv");
});

afterEach(() => {
  vi.unstubAllEnvs();
});

const bulletinRow = (t: T) =>
  t.run(async (ctx) =>
    ctx.db.insert("bulletinPushAlerts", {
      category: "EB2",
      country: "india",
      subscription: SUB,
      endpointHash: "0".repeat(64),
      lastSeenBulletin: "2026-10",
      lastSeenCutoff: "01JAN13",
      createdAt: Date.now(),
      failures: 0,
    }),
  );

const caseRow = (t: T) =>
  t.run(async (ctx) =>
    ctx.db.insert("caseStatusPushAlerts", {
      caseNumber: CASE,
      subscription: SUB,
      endpointHash: "0".repeat(64),
      lastSeenStatus: "ANALYST REVIEW",
      createdAt: Date.now(),
      failures: 0,
    }),
  );

describe("the bulletin push sweep", () => {
  it("doesn't push again when the push went but recording it failed", async () => {
    const t = createTestContext();
    const id = await bulletinRow(t);
    const mod = (await import("../bulletinPushAlerts")) as unknown as Record<string, unknown>;
    const res = await failing(mod, "delivered", () => t.action(internal.bulletinPushAlertsSweep.sweep, {}));
    expect(res.sent).toBe(1);
    expect((await t.run(async (ctx) => ctx.db.get(id)))?.lastSeenBulletin, "the claim stays: the push went").toBe("2026-11");
    await t.action(internal.bulletinPushAlertsSweep.sweep, {});
    expect(sendNotification).toHaveBeenCalledTimes(1);
  });

  it("sends nothing for a line that didn't move, and moves the row to the new bulletin", async () => {
    // Arrange: the row last saw 01MAR13, and the new bulletin holds the same date
    const t = createTestContext();
    const id = await bulletinRow(t);
    await t.run(async (ctx) => ctx.db.patch(id, { lastSeenCutoff: "01MAR13" }));
    // Act
    const res = await t.action(internal.bulletinPushAlertsSweep.sweep, {});
    // Assert
    expect(sendNotification).not.toHaveBeenCalled();
    expect(res.sent).toBe(0);
    expect(res.unmoved).toBe(1);
    const row = await t.run(async (ctx) => ctx.db.get(id));
    expect(row?.lastSeenBulletin).toBe("2026-11");
    expect(row?.lastSeenCutoff).toBe("01MAR13");
  });

  it("tells the owner once a day when the push keys aren't set", async () => {
    vi.stubEnv("VAPID_PRIVATE_KEY", "");
    const t = createTestContext();
    await bulletinRow(t);
    await t.action(internal.bulletinPushAlertsSweep.sweep, {});
    await t.action(internal.bulletinPushAlertsSweep.sweep, {});
    expect(sendNotification).not.toHaveBeenCalled();
    expect(await recorded(t)).toHaveLength(1);
  });
});

describe("the case push sweep", () => {
  it("doesn't push again when the push went but recording it failed", async () => {
    const t = createTestContext();
    const id = await caseRow(t);
    const mod = (await import("../casePushAlerts")) as unknown as Record<string, unknown>;
    const res = await failing(mod, "markSeen", () => t.action(internal.casePushAlertsSweep.sweep, {}));
    expect(res.sent).toBe(1);
    expect((await t.run(async (ctx) => ctx.db.get(id)))?.lastSeenStatus, "the claim stays: the push went").toBe("CERTIFIED");
    await t.action(internal.casePushAlertsSweep.sweep, {});
    expect(sendNotification).toHaveBeenCalledTimes(1);
  });

  it("tells the owner once a day when the push keys aren't set", async () => {
    vi.stubEnv("VAPID_PRIVATE_KEY", "");
    const t = createTestContext();
    await caseRow(t);
    await t.action(internal.casePushAlertsSweep.sweep, {});
    await t.action(internal.casePushAlertsSweep.sweep, {});
    expect(sendNotification).not.toHaveBeenCalled();
    expect(await recorded(t)).toHaveLength(1);
  });
});

describe("a case that goes back and forth", () => {
  const HOUR = 3_600_000;
  afterEach(() => {
    vi.useRealTimers();
  });

  /** One sweep with DOL saying `status`, `hours` after the start. */
  async function at(t: T, hours: number, status: string) {
    vi.setSystemTime(new Date(Date.UTC(2026, 11, 1) + hours * HOUR));
    query.mockResolvedValue([[{ case_number: CASE, current_status: status, is_final: 0 }]]);
    await t.action(internal.casePushAlertsSweep.sweep, {});
  }
  const told = () => sendNotification.mock.calls.map((c) => String(c[1]));

  it("sends one notification for a move and its return inside the wait, then the newest after it", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-01T00:00:00Z") });
    const t = createTestContext();
    await caseRow(t);
    await at(t, 0, "RFI ISSUED");
    await at(t, 1, "ANALYST REVIEW");
    await at(t, 5, "RFI ISSUED");
    expect(told()).toHaveLength(1);

    // Held, not lost: two hours on, a third status waits, then goes once the wait is over.
    await at(t, 5.5, "ON HOLD");
    expect(told()).toHaveLength(1);
    await at(t, 6.1, "ON HOLD");
    expect(told()).toHaveLength(2);
    expect(told()[1]).toContain("ON HOLD");
  });
});

describe("a case's browser notifications after DOL decides", () => {
  const status = (current_status: string, is_final: 0 | 1) => query.mockResolvedValue([[{ case_number: CASE, current_status, is_final }]]);
  const row = (t: T, id: Awaited<ReturnType<typeof caseRow>>) => t.run(async (ctx) => ctx.db.get(id));

  it("end when DOL decides the case, as the Privacy Policy's Section 10 says, after telling the decision", async () => {
    const t = createTestContext();
    const id = await caseRow(t);
    status("CERTIFIED", 1);
    await t.action(internal.casePushAlertsSweep.sweep, {});
    expect(sendNotification).toHaveBeenCalledTimes(1);
    expect((await row(t, id))?.closedAt).toBeTypeOf("number");
    status("ANALYST REVIEW", 0);
    await t.action(internal.casePushAlertsSweep.sweep, {});
    expect(sendNotification, "a stopped notification is never used again").toHaveBeenCalledTimes(1);
  });

  it("end a row a year-long watch kept open after its decision, at the next sweep, without a notification", async () => {
    const t = createTestContext();
    const id = await t.run(async (ctx) =>
      ctx.db.insert("caseStatusPushAlerts", {
        caseNumber: CASE, subscription: SUB, endpointHash: "2".repeat(64), lastSeenStatus: "DENIED", decidedAt: Date.now() - 3_600_000, createdAt: Date.now(), failures: 0,
      }),
    );
    status("DENIED", 1);
    await t.action(internal.casePushAlertsSweep.sweep, {});
    expect(sendNotification).not.toHaveBeenCalled();
    expect((await row(t, id))?.closedAt).toBeTypeOf("number");
  });

  it("never tell a certification lapsing on its own clock", async () => {
    const t = createTestContext();
    const id = await t.run(async (ctx) =>
      ctx.db.insert("caseStatusPushAlerts", { caseNumber: CASE, subscription: SUB, endpointHash: "1".repeat(64), lastSeenStatus: "CERTIFIED", createdAt: Date.now(), failures: 0 }),
    );
    status("CERTIFIED - EXPIRED", 1);
    await t.action(internal.casePushAlertsSweep.sweep, {});
    expect(sendNotification).not.toHaveBeenCalled();
    expect((await row(t, id))?.lastSeenStatus).toBe("CERTIFIED - EXPIRED");
  });
});

describe("what a case's browser notification says", () => {
  it("is the shared sentence the email and Telegram open with", async () => {
    const t = createTestContext();
    await caseRow(t);
    query.mockResolvedValue([[{ case_number: CASE, current_status: "RFI ISSUED", is_final: 0 }]]);
    await t.action(internal.casePushAlertsSweep.sweep, {});
    const payload = JSON.parse(String(sendNotification.mock.calls[0]![1])) as { body: string };
    expect(payload.body).toBe("DOL's status changed from ANALYST REVIEW to RFI ISSUED. Tap to open the case.");
    expect(payload.body, "the title already names the case").not.toContain(CASE);
  });
});
