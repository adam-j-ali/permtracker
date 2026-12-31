import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { clearNotifications, createTestContext, finishScheduledFunctions } from "../../test-utils/convex";
import { api } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { accountBesideFirm } from "../lib/accountBesideFirm";
import { USCIS_READING_CONSENT_VERSION } from "../lib/uscisAccountReads";
import { dropQueued } from "../lib/alertOutboxStore";
import { notificationRef } from "../lib/notificationHelpers";
import { sha256Hex } from "../lib/bytes";

// The person's own USCIS account, saved through one path. Off until Convex's switch is on; nothing without the yes;
// a held receipt finds its case; an empty field on the one open case is filled and given back on delete; a changed
// status raises the case's alert. Receipt numbers are the site's own examples, never a real case.

type T = ReturnType<typeof createTestContext>;
const EXT = "abcdefghijklmnopabcdefghijklmnop";
const R1 = "IOE0000000000";
const R2 = "EAC3512345678";

async function makeUser(t: T, email: string): Promise<Id<"users">> {
  return await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", { email });
    await ctx.db.insert("authAccounts", { userId, provider: "password", providerAccountId: email, emailVerified: email });
    return userId;
  });
}
const as = (t: T, userId: Id<"users">) => t.withIdentity({ subject: userId });

/** A case the server marked as the person's own road (convex/myRoad.ts), at the stage given. */
async function ownRoadAt(t: T, userId: Id<"users">, caseStatus: "pwd" | "i140" | "i485"): Promise<Id<"cases">> {
  const caseId = await as(t, userId).mutation(api.cases.create, { employerName: "Acme", positionTitle: "Engineer" });
  await t.run((ctx) => ctx.db.patch(caseId, { ownRoad: true, caseStatus }));
  return caseId;
}

async function signIn(t: T, userId: Id<"users">): Promise<string> {
  const r = await as(t, userId).action(api.extensionLink.connect, { extensionId: EXT });
  if (!r.ok) throw new Error(r.message);
  return await sha256Hex(r.token);
}

const read = (receipt: string, status: string, more: Record<string, unknown> = {}) => ({
  receipt,
  form: "I-485",
  status,
  receivedOn: "2026-03-01",
  updates: [{ on: "2026-03-04", code: "IAF" }],
  ...more,
});

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubEnv("EXTENSION_IDS", EXT);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

describe("reading a USCIS account", () => {
  it("refuses everything while the switch is off", async () => {
    const t = createTestContext();
    const a = await makeUser(t, "a@example.com");
    const hash = await signIn(t, a);
    expect(await t.mutation(api.uscisAccountReads.consentFromExtension, { tokenHash: hash, version: USCIS_READING_CONSENT_VERSION })).toMatchObject({ ok: false });
    expect(await t.mutation(api.uscisAccountReads.saveFromExtension, { tokenHash: hash, reads: [read(R1, "Case Was Received")] })).toMatchObject({ ok: false });
    expect(await t.run((ctx) => ctx.db.query("uscisAccountReads").collect())).toEqual([]);
    expect((await t.query(api.extensionLink.account, { tokenHash: hash }))?.uscisReading).toMatchObject({ open: false, on: false });
  });

  it("saves nothing before the yes, and records the yes with its version", async () => {
    vi.stubEnv("USCIS_ACCOUNT_READING", "on");
    const t = createTestContext();
    const a = await makeUser(t, "a@example.com");
    const hash = await signIn(t, a);
    expect((await t.mutation(api.uscisAccountReads.saveFromExtension, { tokenHash: hash, reads: [read(R1, "Case Was Received")] })).ok).toBe(false);
    expect((await t.mutation(api.uscisAccountReads.consentFromExtension, { tokenHash: hash, version: "1999-01-01" })).ok).toBe(false);
    expect((await t.mutation(api.uscisAccountReads.consentFromExtension, { tokenHash: hash, version: USCIS_READING_CONSENT_VERSION })).ok).toBe(true);
    const consents = await t.run((ctx) => ctx.db.query("uscisReadingConsents").collect());
    expect(consents).toHaveLength(1);
    expect(consents[0]).toMatchObject({ userId: a, version: USCIS_READING_CONSENT_VERSION });
  });

  it("keeps whether reading goes on with the tab closed and whether USCIS said signed in, only while reading is on", async () => {
    vi.stubEnv("USCIS_ACCOUNT_READING", "on");
    const t = createTestContext();
    const a = await makeUser(t, "a@example.com");
    const hash = await signIn(t, a);
    // Before the yes there's nothing to keep it on.
    expect((await t.mutation(api.uscisAccountReads.sessionFromExtension, { tokenHash: hash, background: true, signedIn: true })).ok).toBe(true);
    expect(await t.run((ctx) => ctx.db.query("uscisReadingConsents").collect())).toEqual([]);
    await t.mutation(api.uscisAccountReads.consentFromExtension, { tokenHash: hash, version: USCIS_READING_CONSENT_VERSION });
    await t.mutation(api.uscisAccountReads.sessionFromExtension, { tokenHash: hash, background: true, signedIn: false });
    const shown = (await t.query(api.extensionLink.account, { tokenHash: hash }))?.uscisReading;
    expect(shown).toMatchObject({ on: true, background: true, signedIn: false });
    expect(typeof shown?.sessionCheckedAt).toBe("number");
    // A signed-out browser's token reaches nothing.
    expect((await t.mutation(api.uscisAccountReads.sessionFromExtension, { tokenHash: "nope", background: true, signedIn: true })).ok).toBe(false);
  });

  it("fills the person's own road's empty receipt and date, raises its alert on a change, and gives both back on delete", async () => {
    vi.stubEnv("USCIS_ACCOUNT_READING", "on");
    const t = createTestContext();
    const a = await makeUser(t, "a@example.com");
    const caseId = await ownRoadAt(t, a, "i140");
    await finishScheduledFunctions(t);
    await clearNotifications(t);
    const hash = await signIn(t, a);
    await t.mutation(api.uscisAccountReads.consentFromExtension, { tokenHash: hash, version: USCIS_READING_CONSENT_VERSION });

    expect((await t.mutation(api.uscisAccountReads.saveFromExtension, { tokenHash: hash, reads: [read(R1, "Case Was Received")] })).ok).toBe(true);
    let c = await t.run((ctx) => ctx.db.get(caseId));
    expect([c?.i485ReceiptNumber, c?.i485ReceiptDate]).toEqual([R1, "2026-03-01"]);
    // A receipt seen for the first time starts its receipt alert, by the account's address. With RECEIPT_ALERT_ONE_CLICK
    // on, an address the account proved starts it at once, with no confirmation email.
    const watches = await t.run((ctx) => ctx.db.query("uscisWatches").collect());
    expect(watches.map((w) => [w.email, w.receipt, w.source, w.confirmedAt ?? null])).toEqual([["a@example.com", R1, "account", expect.any(Number)]]);

    const r = await t.mutation(api.uscisAccountReads.saveFromExtension, {
      tokenHash: hash,
      reads: [read(R1, "Interview Was Scheduled", { updates: [{ on: "2026-06-01", code: "FTA0" }] })],
    });
    expect(r.message).toMatch(/1 status changed/);
    await finishScheduledFunctions(t);
    const row = await t.run((ctx) => ctx.db.query("uscisAccountReads").first());
    expect(row).toMatchObject({ status: "Interview Was Scheduled", previousStatus: "Case Was Received", caseId });
    expect(row?.updates.map((u) => u.code)).toEqual(["IAF", "FTA0"]);
    const notes = await t.run((ctx) => ctx.db.query("notifications").collect());
    expect(notes.map((n) => [n.type, n.title])).toEqual([["status_change", "Your USCIS account shows a change"]]);
    expect(notes[0]!.message).not.toContain(R1);

    const seen = (await t.query(api.extensionLink.account, { tokenHash: hash }))?.uscisReading;
    expect(seen).toMatchObject({ open: true, on: true, reads: [{ receipt: R1, status: "Interview Was Scheduled", onCase: true }] });

    expect((await t.mutation(api.uscisAccountReads.turnOffFromExtension, { tokenHash: hash, deleteSaved: true })).message).toMatch(/deleted 1 receipt/);
    c = await t.run((ctx) => ctx.db.get(caseId));
    expect([c?.i485ReceiptNumber, c?.i485ReceiptDate]).toEqual([undefined, undefined]);
    expect(await t.run((ctx) => ctx.db.query("uscisAccountReads").collect())).toEqual([]);
    // Off now: the next save refuses, and the yes stays on record, marked off.
    expect((await t.mutation(api.uscisAccountReads.saveFromExtension, { tokenHash: hash, reads: [read(R1, "x y")] })).ok).toBe(false);
    expect((await t.run((ctx) => ctx.db.query("uscisReadingConsents").first()))?.offAt).toBeTypeOf("number");
  });

  it("never overwrites what the person typed, finds a case by the receipt it holds, and keeps no identifier", async () => {
    vi.stubEnv("USCIS_ACCOUNT_READING", "on");
    const t = createTestContext();
    const a = await makeUser(t, "a@example.com");
    const held = await as(t, a).mutation(api.cases.create, { employerName: "Acme", positionTitle: "Engineer", eadReceiptNumber: R2 });
    await as(t, a).mutation(api.cases.create, { employerName: "Other", positionTitle: "Analyst", i485ReceiptNumber: "EAC3512312345" });
    await finishScheduledFunctions(t);
    const hash = await signIn(t, a);
    await t.mutation(api.uscisAccountReads.consentFromExtension, { tokenHash: hash, version: USCIS_READING_CONSENT_VERSION });

    await t.mutation(api.uscisAccountReads.saveFromExtension, { tokenHash: hash,
      reads: [
        read(R2, "Card Was Mailed To Me, call 555-010-0199", { form: "I-765" }),
        // Two open cases: an unheld receipt fills neither.
        read(R1, "Case Was Received"),
        { receipt: "not a receipt", updates: [] },
      ],
    });
    const rows = await t.run((ctx) => ctx.db.query("uscisAccountReads").collect());
    expect(rows.map((r) => [r.receipt, r.caseId ?? null]).sort()).toEqual([[R1, null], [R2, held]].sort());
    expect(JSON.stringify(rows)).not.toContain("555-010-0199");
    const cases = await t.run((ctx) => ctx.db.query("cases").collect());
    expect(cases.map((c) => c.i485ReceiptNumber ?? null).sort()).toEqual(["EAC3512312345", null].sort());
  });
});

describe("a case's notices and the office holding it", () => {
  // Receipts from the IOE00000000xx family only.
  const R = "IOE0000000001";
  const notices = [
    { on: "2026-06-03", title: "Account Acceptance Notice" },
    { on: "2026-06-19", title: "Appointment Scheduled", form: null },
  ];

  async function ready(opts: { consent?: boolean; office?: string } = {}) {
    const t = createTestContext();
    const a = await makeUser(t, "a@example.com");
    const caseId = await ownRoadAt(t, a, "i140");
    if (opts.office) await t.run((ctx) => ctx.db.patch(caseId, { i485FieldOffice: opts.office }));
    await finishScheduledFunctions(t);
    await clearNotifications(t);
    const hash = await signIn(t, a);
    if (opts.consent !== false) await t.mutation(api.uscisAccountReads.consentFromExtension, { tokenHash: hash, version: USCIS_READING_CONSENT_VERSION });
    const save = (more: Record<string, unknown>) => t.mutation(api.uscisAccountReads.saveFromExtension, { tokenHash: hash, reads: [read(R, "Case Was Received", more)] });
    const theCase = () => t.run((ctx) => ctx.db.get(caseId));
    const row = () => t.run((ctx) => ctx.db.query("uscisAccountReads").first());
    return { t, a, hash, caseId, save, theCase, row };
  }

  it("keeps each notice as a dated event on the person's case, and gives them back by case for its road", async () => {
    vi.stubEnv("USCIS_ACCOUNT_READING", "on");
    vi.stubEnv("USCIS_ACCOUNT_NOTICES", "on");
    const { t, a, caseId, save, row } = await ready();
    expect((await save({ notices })).ok).toBe(true);
    expect((await row())?.notices).toEqual([
      { on: "2026-06-03", title: "Account Acceptance Notice" },
      { on: "2026-06-19", title: "Appointment Scheduled" },
    ]);
    // A later read adds what's new and keeps what was there; a notice already kept isn't kept twice.
    await save({ notices: [{ on: "2026-08-01", title: "I-765 C09 Standalone Approval", form: "I-765" }, notices[1]] });
    expect((await row())?.notices?.map((n) => n.title)).toEqual(["Account Acceptance Notice", "Appointment Scheduled", "I-765 C09 Standalone Approval"]);
    expect(await as(t, a).query(api.uscisAccountReads.noticesMine, {})).toEqual([
      {
        caseId,
        notices: [
          { on: "2026-06-03", title: "Account Acceptance Notice", form: "I-485" },
          { on: "2026-06-19", title: "Appointment Scheduled", form: "I-485" },
          { on: "2026-08-01", title: "I-765 C09 Standalone Approval", form: "I-765" },
        ],
      },
    ]);
    // Nobody else's.
    const b = await makeUser(t, "b@example.com");
    expect(await as(t, b).query(api.uscisAccountReads.noticesMine, {})).toEqual([]);
  });

  it("fills an empty field office from an I-485's office, follows a move, and gives it back on delete", async () => {
    vi.stubEnv("USCIS_ACCOUNT_READING", "on");
    vi.stubEnv("USCIS_ACCOUNT_NOTICES", "on");
    const { t, hash, save, theCase, row } = await ready();
    await save({ office: "NBC" });
    expect((await theCase())?.i485FieldOffice).toBe("NBC");
    expect(await row()).toMatchObject({ office: "NBC", filled: expect.arrayContaining(["i485FieldOffice"]) });
    // USCIS moved the case, and the field still holds what this reading put there: it follows.
    await save({ office: "NSC" });
    expect((await theCase())?.i485FieldOffice).toBe("NSC");
    // An office USCIS writes that the list doesn't hold changes nothing.
    await save({ office: "FOD" });
    expect((await theCase())?.i485FieldOffice).toBe("NSC");
    await t.mutation(api.uscisAccountReads.turnOffFromExtension, { tokenHash: hash, deleteSaved: true });
    expect((await theCase())?.i485FieldOffice).toBeUndefined();
  });

  it("never overwrites a field office the person typed, before or after", async () => {
    vi.stubEnv("USCIS_ACCOUNT_READING", "on");
    vi.stubEnv("USCIS_ACCOUNT_NOTICES", "on");
    const typed = await ready({ office: "HAR" });
    await typed.save({ office: "NBC" });
    expect((await typed.theCase())?.i485FieldOffice).toBe("HAR");
    expect((await typed.row())?.filled ?? []).not.toContain("i485FieldOffice");

    // Filled by the reading, then changed by the person: theirs stays, and delete leaves it.
    const changed = await ready();
    await changed.save({ office: "NBC" });
    await changed.t.run((ctx) => ctx.db.patch(changed.caseId, { i485FieldOffice: "HAR" }));
    await changed.save({ office: "NSC" });
    expect((await changed.theCase())?.i485FieldOffice).toBe("HAR");
    await changed.t.mutation(api.uscisAccountReads.turnOffFromExtension, { tokenHash: changed.hash, deleteSaved: true });
    expect((await changed.theCase())?.i485FieldOffice).toBe("HAR");

    // An I-765's office is never the I-485's field office.
    const ead = await ready();
    await ead.save({ form: "I-765", office: "NBC" });
    expect((await ead.theCase())?.i485FieldOffice).toBeUndefined();
  });

  it("keeps nothing without the yes, and no notice or office while their own switch is off", async () => {
    vi.stubEnv("USCIS_ACCOUNT_READING", "on");
    vi.stubEnv("USCIS_ACCOUNT_NOTICES", "on");
    const noYes = await ready({ consent: false });
    expect((await noYes.save({ notices, office: "NBC" })).ok).toBe(false);
    expect(await noYes.row()).toBeNull();
    expect((await noYes.theCase())?.i485FieldOffice).toBeUndefined();

    vi.stubEnv("USCIS_ACCOUNT_NOTICES", "");
    const off = await ready();
    expect((await off.save({ notices, office: "NBC" })).ok).toBe(true);
    const row = await off.row();
    expect(row?.receipt).toBe(R);
    expect(row?.notices).toBeUndefined();
    expect(row?.office).toBeUndefined();
    expect((await off.theCase())?.i485FieldOffice).toBeUndefined();
    expect(await as(off.t, off.a).query(api.uscisAccountReads.noticesMine, {})).toEqual([]);
  });
});

describe("turning reading off and deleting what it saved", () => {
  it("revokes the active yes however many times reading was turned on and off before", async () => {
    vi.stubEnv("USCIS_ACCOUNT_READING", "on");
    const t = createTestContext();
    const a = await makeUser(t, "a@example.com");
    const hash = await signIn(t, a);
    // 60 earlier yeses, each already turned off, then today's yes: the newest is the one that counts.
    await t.run(async (ctx) => {
      for (let i = 0; i < 60; i++) {
        await ctx.db.insert("uscisReadingConsents", { userId: a, version: USCIS_READING_CONSENT_VERSION, consentedAt: i, offAt: i + 1 });
      }
    });
    expect((await t.mutation(api.uscisAccountReads.consentFromExtension, { tokenHash: hash, version: USCIS_READING_CONSENT_VERSION })).ok).toBe(true);
    expect((await t.mutation(api.uscisAccountReads.turnOffFromExtension, { tokenHash: hash, deleteSaved: false })).ok).toBe(true);
    // Off means off: a save from the same browser is refused.
    expect((await t.mutation(api.uscisAccountReads.saveFromExtension, { tokenHash: hash, reads: [read(R1, "Case Was Received")] })).ok).toBe(false);
    const open = await t.run((ctx) => ctx.db.query("uscisReadingConsents").collect());
    expect(open.filter((c) => c.offAt === undefined)).toEqual([]);
  });

  it("deletes every row it saved, not only the first page", async () => {
    vi.stubEnv("USCIS_ACCOUNT_READING", "on");
    const t = createTestContext();
    const a = await makeUser(t, "a@example.com");
    await t.run(async (ctx) => {
      for (let i = 0; i < 130; i++) {
        await ctx.db.insert("uscisAccountReads", { userId: a, receipt: `IOE${String(i).padStart(10, "0")}`, updates: [], firstReadAt: i, readAt: i });
      }
    });
    const r = await as(t, a).mutation(api.uscisAccountReads.turnOffMine, { deleteSaved: true });
    expect(r.message).toContain("130 receipts");
    expect(await t.run((ctx) => ctx.db.query("uscisAccountReads").collect())).toEqual([]);
  });

  it("takes the in-app notes reading raised, and a note's waiting email, and no one else's notes", async () => {
    vi.stubEnv("USCIS_ACCOUNT_READING", "on");
    const t = createTestContext();
    const a = await makeUser(t, "a@example.com");
    const b = await makeUser(t, "b@example.com");
    const note = (userId: Id<"users">, message: string) =>
      t.run((ctx) =>
        ctx.db.insert("notifications", { userId, type: "status_change", title: "t", message, priority: "normal", isRead: false, emailSent: false, createdAt: 1, updatedAt: 1 }),
      );
    await ownRoadAt(t, a, "i485");
    const hash = await signIn(t, a);
    await t.mutation(api.uscisAccountReads.consentFromExtension, { tokenHash: hash, version: USCIS_READING_CONSENT_VERSION });
    await t.mutation(api.uscisAccountReads.saveFromExtension, { tokenHash: hash, reads: [read(R1, "Case Was Received")] });
    await t.mutation(api.uscisAccountReads.saveFromExtension, { tokenHash: hash, reads: [read(R1, "Case Was Approved")] });
    const made = await t.run((ctx) => ctx.db.query("notifications").collect());
    const raised = made.find((n) => n.message.includes("moved from"))!;
    expect(raised).toBeDefined();
    const theirOwn = await note(a, "Your PERM case moved from filed to certified.");
    const others = await note(b, raised.message);
    const waiting = await t.run((ctx) =>
      ctx.db.insert("emailRetries", { kind: "notification:status change", to: "a@example.com", payload: "{}", lastError: "x", refs: [`notification:${raised._id}`], queuedAt: 1, nextAttemptAt: 1, attempts: 0 }),
    );
    await t.mutation(api.uscisAccountReads.turnOffFromExtension, { tokenHash: hash, deleteSaved: true });
    const left = (await t.run((ctx) => ctx.db.query("notifications").collect())).map((n) => n._id);
    expect(left).not.toContain(raised._id);
    expect(left).toEqual(expect.arrayContaining([theirOwn, others]));
    expect(await t.run((ctx) => ctx.db.get(waiting))).toBeNull();
    await finishScheduledFunctions(t);
  });

  it("keeps a case note's waiting email when every list's mail is stopped", async () => {
    const t = createTestContext();
    const id = await t.run((ctx) =>
      ctx.db.insert("emailRetries", { kind: "notification:status change", to: "a@example.com", payload: "{}", refs: [notificationRef("n1")], lastError: "x", queuedAt: 1, nextAttemptAt: 1, attempts: 0 }),
    );
    await t.run((ctx) => dropQueued(ctx, "a@example.com", "all"));
    expect(await t.run((ctx) => ctx.db.get(id))).not.toBeNull();
  });

  it("stops the receipt alerts reading started, with what was waiting to go, and keeps the ones the person asked for", async () => {
    vi.stubEnv("USCIS_ACCOUNT_READING", "on");
    const t = createTestContext();
    const a = await makeUser(t, "a@example.com");
    const R3 = "WAC3512345678";
    // R2's alert the person asked for before reading ever saw it; R3 sits on a case of theirs.
    await t.run((ctx) => ctx.db.insert("uscisWatches", { email: "a@example.com", receipt: R2, createdAt: 1, source: "lookup", confirmedAt: 1 }));
    const caseId = await as(t, a).mutation(api.cases.create, { employerName: "Acme", positionTitle: "Engineer", eadReceiptNumber: R3 });
    await finishScheduledFunctions(t);
    const hash = await signIn(t, a);
    await t.mutation(api.uscisAccountReads.consentFromExtension, { tokenHash: hash, version: USCIS_READING_CONSENT_VERSION });
    await t.mutation(api.uscisAccountReads.saveFromExtension, {
      tokenHash: hash,
      reads: [read(R1, "Case Was Received"), read(R2, "Case Was Received"), read(R3, "Case Was Received", { form: "I-765" })],
    });
    const started = await t.run((ctx) => ctx.db.query("uscisWatches").collect());
    expect(started.map((w) => [w.receipt, w.source]).sort()).toEqual([[R1, "account"], [R2, "lookup"], [R3, "account"]].sort());
    // Then the person asks for R3's alert themselves, on their case: it's theirs from now on.
    await as(t, a).mutation(api.caseReceipts.watch, { caseId, field: "eadReceiptNumber" });
    // An alert about R1 waiting in the outbox.
    const r1 = started.find((w) => w.receipt === R1)!;
    const queued = await t.run((ctx) =>
      ctx.db.insert("alertOutbox", {
        email: "a@example.com",
        kind: "uscis",
        ref: `uscis:${r1._id}`,
        status: "queued",
        subject: "Your receipt changed",
        summary: { title: "Receipt", line: "Changed", url: "https://permtracker.app/" },
        createdAt: 2,
      }),
    );

    const r = await t.mutation(api.uscisAccountReads.turnOffFromExtension, { tokenHash: hash, deleteSaved: true });
    expect(r.ok).toBe(true);
    expect(r.message).toMatch(/1 email alert it started/);
    const left = await t.run((ctx) => ctx.db.query("uscisWatches").collect());
    expect(left.map((w) => w.receipt).sort()).toEqual([R2, R3]);
    expect((await t.run((ctx) => ctx.db.get(queued)))?.status).toBe("dropped");
  });
});

describe("which saved case a read receipt fills", () => {
  it("links a family case's I-130, and never fills an I-485 from Supplement J on a case still at the wage request", async () => {
    vi.stubEnv("USCIS_ACCOUNT_READING", "on");
    const t = createTestContext();
    const a = await makeUser(t, "a@example.com");
    const family = await as(t, a).mutation(api.cases.create, { employerName: "Family", positionTitle: "Relative", caseBasis: "family", i130ReceiptNumber: R2 });
    const pwd = await ownRoadAt(t, a, "pwd");
    await finishScheduledFunctions(t);
    const hash = await signIn(t, a);
    await t.mutation(api.uscisAccountReads.consentFromExtension, { tokenHash: hash, version: USCIS_READING_CONSENT_VERSION });
    await t.mutation(api.uscisAccountReads.saveFromExtension, {
      tokenHash: hash,
      reads: [read(R2, "Case Was Received", { form: "I-130" }), read(R1, "Case Was Received", { form: "I-485J" })],
    });
    const rows = await t.run((ctx) => ctx.db.query("uscisAccountReads").collect());
    expect(rows.map((r) => [r.receipt, r.form, r.caseId ?? null]).sort()).toEqual([[R1, "I-485J", null], [R2, "I-130", family]].sort());
    expect((await t.run((ctx) => ctx.db.get(pwd)))?.i485ReceiptNumber).toBeUndefined();
  });

  it("keeps an N-400's form, and never a day that isn't on the calendar", async () => {
    vi.stubEnv("USCIS_ACCOUNT_READING", "on");
    const t = createTestContext();
    const a = await makeUser(t, "a@example.com");
    const caseId = await ownRoadAt(t, a, "i140");
    await finishScheduledFunctions(t);
    const hash = await signIn(t, a);
    await t.mutation(api.uscisAccountReads.consentFromExtension, { tokenHash: hash, version: USCIS_READING_CONSENT_VERSION });
    await t.mutation(api.uscisAccountReads.saveFromExtension, { tokenHash: hash,
      reads: [read(R2, "Case Was Received", { form: "N-400" }), read(R1, "Case Was Received", { receivedOn: "2026-02-31", updates: [{ on: "2026-02-31", code: "IAF" }] })],
    });
    const rows = await t.run((ctx) => ctx.db.query("uscisAccountReads").collect());
    expect(rows.find((r) => r.receipt === R2)?.form).toBe("N-400");
    const r1 = rows.find((r) => r.receipt === R1);
    expect(r1?.receivedOn).toBeUndefined();
    expect(r1?.updates).toEqual([]);
    const c = await t.run((ctx) => ctx.db.get(caseId));
    expect([c?.i485ReceiptNumber, c?.i485ReceiptDate]).toEqual([R1, undefined]);
  });
});

describe("the same answers seen again", () => {
  it("keeps the newest timestamp, tells a silent update once, and lets a stale replay change nothing", async () => {
    vi.stubEnv("USCIS_ACCOUNT_READING", "on");
    const t = createTestContext();
    const a = await makeUser(t, "a@example.com");
    await ownRoadAt(t, a, "i140");
    await finishScheduledFunctions(t);
    await clearNotifications(t);
    const hash = await signIn(t, a);
    await t.mutation(api.uscisAccountReads.consentFromExtension, { tokenHash: hash, version: USCIS_READING_CONSENT_VERSION });
    const at5 = read(R1, "Case Was Received", { stamp: "2026-12-05T15:00:00.000Z" });
    const at6 = read(R1, "Case Was Received", { stamp: "2026-12-06T15:00:00.000Z" });
    for (const r of [at5, at6, at5, at6]) await t.mutation(api.uscisAccountReads.saveFromExtension, { tokenHash: hash, reads: [r] });
    await finishScheduledFunctions(t);
    let row = await t.run((ctx) => ctx.db.query("uscisAccountReads").first());
    expect(row?.stamp).toBe("2026-12-06T15:00:00.000Z");
    // The first read's own, already past every update, is kept with it; only the one after is told.
    expect(row?.silentAt).toEqual(["2026-12-05T15:00:00.000Z", "2026-12-06T15:00:00.000Z"]);
    const notes = await t.run((ctx) => ctx.db.query("notifications").collect());
    expect(notes.filter((n) => n.title === "USCIS updated your case without a new notice")).toHaveLength(1);

    // A newer status, then the older answer replayed: the newer one stands, and no change is raised for the replay.
    await t.mutation(api.uscisAccountReads.saveFromExtension, {
      tokenHash: hash,
      reads: [read(R1, "Interview Was Scheduled", { stamp: "2026-12-07T15:00:00.000Z", updates: [{ on: "2026-12-07", code: "FTA0" }] })],
    });
    const r = await t.mutation(api.uscisAccountReads.saveFromExtension, { tokenHash: hash, reads: [at6] });
    expect(r.message).not.toMatch(/changed/);
    row = await t.run((ctx) => ctx.db.query("uscisAccountReads").first());
    expect(row).toMatchObject({ status: "Interview Was Scheduled", previousStatus: "Case Was Received", stamp: "2026-12-07T15:00:00.000Z" });
  });
});

describe("saving a pasted account history to your own case", () => {
  it("saves only while its switch is on, only for a signed-in person, with no extension or reading consent", async () => {
    const t = createTestContext();
    const a = await makeUser(t, "paste@example.com");
    const caseId = await ownRoadAt(t, a, "i485");

    const off = await as(t, a).mutation(api.uscisAccountReads.savePaste, { reads: [read(R1, "Case Was Received")] });
    expect(off.ok).toBe(false);
    expect(await t.run((ctx) => ctx.db.query("uscisAccountReads").collect())).toHaveLength(0);

    vi.stubEnv("PASTE_SAVE_OPEN", "on");
    expect(await t.query(api.uscisAccountReads.pasteSaveIsOpen, {})).toBe(true);
    const signedOut = await t.mutation(api.uscisAccountReads.savePaste, { reads: [read(R1, "Case Was Received")] });
    expect(signedOut.ok).toBe(false);
    expect(await t.run((ctx) => ctx.db.query("uscisAccountReads").collect())).toHaveLength(0);

    // The extension's reading switch stays off: pressing Save is the consent for a paste.
    const saved = await as(t, a).mutation(api.uscisAccountReads.savePaste, { reads: [read(R1, "Case Was Received")] });
    expect(saved.ok).toBe(true);
    const c = await t.run((ctx) => ctx.db.get(caseId));
    expect(c?.i485ReceiptNumber).toBe(R1);
    const rows = await t.run((ctx) => ctx.db.query("uscisAccountReads").collect());
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ userId: a, receipt: R1, caseId });
  });

  it("finds a silent update from a paste: one already there is kept quietly, a later day is told in the app by its day", async () => {
    vi.stubEnv("PASTE_SAVE_OPEN", "on");
    const t = createTestContext();
    const a = await makeUser(t, "a@example.com");
    await ownRoadAt(t, a, "i485");
    await finishScheduledFunctions(t);
    await clearNotifications(t);
    const paste = (day: string) => as(t, a).mutation(api.uscisAccountReads.savePaste, { reads: [read(R1, "Case Was Received", { stamp: `${day}T12:00:00.000Z`, updates: [{ on: "2026-11-02", code: "FTA0" }] })] });
    const notes = async () => (await t.run((ctx) => ctx.db.query("notifications").collect())).filter((n) => n.title === "USCIS updated your case without a new notice");
    await paste("2026-11-20");
    await finishScheduledFunctions(t);
    expect((await t.run((ctx) => ctx.db.query("uscisAccountReads").first()))?.silentAt).toEqual(["2026-11-20T12:00:00.000Z"]);
    expect(await notes()).toHaveLength(0);
    for (const day of ["2026-12-08", "2026-12-08"]) await paste(day);
    await finishScheduledFunctions(t);
    expect((await t.run((ctx) => ctx.db.query("uscisAccountReads").first()))?.silentAt).toEqual(["2026-11-20T12:00:00.000Z", "2026-12-08T12:00:00.000Z"]);
    const told = await notes();
    expect(told).toHaveLength(1);
    // A paste keeps the day alone, so no time is ever printed for it.
    expect(told[0]!.message).toContain("was updated on December 8, 2026 with no new notice");
    // Which one on the receipt, and the note opens the case at its updates.
    expect(told[0]!.message).toContain("It's the 2nd silent update saved on this receipt.");
    expect(told[0]!.opensAt).toBe("updates");
  });

  it("an update typed in goes on a receipt the person's own case holds, a later read keeps it, and the firm's view never shows it as read", async () => {
    // Before the backend's first use: its clock never goes back.
    vi.setSystemTime(new Date("2026-12-30T17:00:00Z"));
    const t = createTestContext();
    const [a, b] = [await makeUser(t, "a@example.com"), await makeUser(t, "b@example.com")];
    const caseId = await ownRoadAt(t, a, "i485");
    await t.run((ctx) => ctx.db.patch(caseId, { i485ReceiptNumber: R1 }));
    const type = (who: Id<"users">, over: Record<string, unknown> = {}) => as(t, who).mutation(api.uscisAccountReads.addUpdate, { caseId, receipt: R1, on: "2026-05-02", ...over });
    const lines = async () => (await as(t, a).query(api.uscisAccountReads.updatesMine, {})).receipts[0]?.lines.map((l) => [l.on, l.code, l.typed === true]);
    expect(await type(a)).toMatchObject({ ok: false });
    vi.stubEnv("TYPED_UPDATES_OPEN", "on");
    vi.stubEnv("PASTE_SAVE_OPEN", "on");
    for (const [who, over] of [[b, {}], [a, { receipt: R2 }], [a, { on: "2026-12-31" }], [a, { on: "2026-02-30" }], [a, { code: "not a code" }]] as const) {
      expect(await type(who, over), JSON.stringify(over)).toMatchObject({ ok: false });
    }
    expect(await type(a)).toEqual({ ok: true, message: "Added." });
    expect(await type(a)).toMatchObject({ ok: false });
    expect(await type(a, { on: "2026-03-04", code: "iaf" })).toMatchObject({ ok: true });
    expect(await lines()).toEqual([["2026-05-02", null, true], ["2026-03-04", "IAF", true]]);
    const firmSees = async () => t.run(async (ctx) => accountBesideFirm((await ctx.db.get(caseId))!, await ctx.db.query("uscisAccountReads").collect()));
    expect(await firmSees()).toEqual([]);
    // The calendar marks each saved day on the case, for its owner only.
    const marked = async (who: Id<"users">) => (await as(t, who).query(api.calendar.getCalendarEvents, {})).flatMap((r) => r.updateDays ?? []).map((d) => d.date);
    expect(await marked(a)).toEqual(expect.arrayContaining(["2026-05-02", "2026-03-04"]));
    expect(await marked(b)).toEqual([]);

    // The first read of the account: what it shows too becomes the account's, the rest stays typed, and it starts the alert as a first read does.
    await as(t, a).mutation(api.uscisAccountReads.savePaste, { reads: [read(R1, "Case Was Received")] });
    await finishScheduledFunctions(t);
    expect(await lines()).toEqual([["2026-05-02", null, true], ["2026-03-04", "IAF", false]]);
    expect((await firmSees())[0]!.account.updates.map((u) => u.on)).toEqual(["2026-03-04"]);

    // Deleting what reading saved leaves what the person typed; taking the last typed one out leaves nothing.
    vi.stubEnv("USCIS_ACCOUNT_READING", "on");
    await as(t, a).mutation(api.uscisAccountReads.turnOffMine, { deleteSaved: true });
    expect(await lines()).toEqual([["2026-05-02", null, true], ["2026-03-04", "IAF", true]]);
    expect(await as(t, b).mutation(api.uscisAccountReads.removeUpdate, { receipt: R1, on: "2026-05-02" })).toMatchObject({ ok: false });
    await as(t, a).mutation(api.uscisAccountReads.removeUpdate, { receipt: R1, on: "2026-05-02" });
    await as(t, a).mutation(api.uscisAccountReads.removeUpdate, { receipt: R1, on: "2026-03-04", code: "IAF" });
    expect(await t.run((ctx) => ctx.db.query("uscisAccountReads").collect())).toEqual([]);
  });

  it("says where each receipt went, and puts one on the case the person picks when that case can take it", async () => {
    vi.stubEnv("PASTE_SAVE_OPEN", "on");
    const t = createTestContext();
    const a = await makeUser(t, "a@example.com");
    const b = await makeUser(t, "b@example.com");
    const first = await ownRoadAt(t, a, "i485");
    const second = await as(t, a).mutation(api.cases.create, { employerName: "Beta", positionTitle: "Analyst" });
    await t.run((ctx) => ctx.db.patch(second, { ownCase: true, caseStatus: "i485" }));
    const paste = (more = {}) => as(t, a).mutation(api.uscisAccountReads.savePaste, { reads: [read(R1, "Case Was Received")], ...more });
    // Two cases could take it, so it goes on neither until the person says.
    expect((await paste()).placed).toEqual([{ receipt: R1, form: "I-485", caseId: null }]);
    const theirs = await as(t, b).mutation(api.cases.create, { employerName: "Other", positionTitle: "Clerk" });
    expect((await paste({ on: [{ receipt: R1, caseId: theirs }] })).placed).toEqual([{ receipt: R1, form: "I-485", caseId: null }]);
    expect((await paste({ on: [{ receipt: R1, caseId: second }] })).placed).toEqual([{ receipt: R1, form: "I-485", caseId: second }]);
    expect(await t.run((ctx) => ctx.db.get(second))).toMatchObject({ i485ReceiptNumber: R1, i485ReceiptDate: "2026-03-01" });
    // Once a case holds it, that's its case, whatever is picked after.
    expect((await paste({ on: [{ receipt: R1, caseId: first }] })).placed).toEqual([{ receipt: R1, form: "I-485", caseId: second }]);
    // A field holding another receipt is never replaced.
    const other = await as(t, a).mutation(api.uscisAccountReads.savePaste, { reads: [read(R2, "Case Was Received")], on: [{ receipt: R2, caseId: second }] });
    expect(other.placed).toEqual([{ receipt: R2, form: "I-485", caseId: null, refused: "taken" }]);
    expect(await t.run((ctx) => ctx.db.get(second))).toMatchObject({ i485ReceiptNumber: R1 });
  });

  it("fills an empty received day on the person's own case that holds the receipt, never one they typed or a client's", async () => {
    vi.stubEnv("PASTE_SAVE_OPEN", "on");
    const t = createTestContext();
    const a = await makeUser(t, "a@example.com");
    const own = await ownRoadAt(t, a, "i485");
    const client = await as(t, a).mutation(api.cases.create, { employerName: "Beta", positionTitle: "Analyst" });
    await t.run(async (ctx) => {
      await ctx.db.patch(own, { i485ReceiptNumber: R1 });
      await ctx.db.patch(client, { i485ReceiptNumber: R2, caseStatus: "i485" });
    });
    await as(t, a).mutation(api.uscisAccountReads.savePaste, { reads: [read(R1, "Case Was Received"), read(R2, "Case Was Received")] });
    expect(await t.run((ctx) => ctx.db.get(own))).toMatchObject({ i485ReceiptDate: "2026-03-01" });
    expect((await t.run((ctx) => ctx.db.get(client)))?.i485ReceiptDate).toBeUndefined();
    await t.run((ctx) => ctx.db.patch(own, { i485ReceiptDate: "2026-02-27" }));
    await as(t, a).mutation(api.uscisAccountReads.savePaste, { reads: [read(R1, "Case Was Received", { receivedOn: "2026-03-02" })] });
    expect(await t.run((ctx) => ctx.db.get(own))).toMatchObject({ i485ReceiptDate: "2026-02-27" });
  });

  it("puts a receipt on a client's case only while its own switch is on", async () => {
    vi.stubEnv("PASTE_SAVE_OPEN", "on");
    const t = createTestContext();
    const a = await makeUser(t, "a@example.com");
    const client = await as(t, a).mutation(api.cases.create, { employerName: "Acme", positionTitle: "Engineer" });
    const paste = () => as(t, a).mutation(api.uscisAccountReads.savePaste, { reads: [read(R1, "Case Was Received")], on: [{ receipt: R1, caseId: client }] });
    expect(await t.query(api.uscisAccountReads.pasteClientIsOpen, {})).toBe(false);
    expect((await paste()).placed).toEqual([{ receipt: R1, form: "I-485", caseId: null }]);
    vi.stubEnv("PASTE_CLIENT_OPEN", "on");
    expect((await paste()).placed).toEqual([{ receipt: R1, form: "I-485", caseId: client }]);
    expect(await t.run((ctx) => ctx.db.get(client))).toMatchObject({ i485ReceiptNumber: R1, i485ReceiptDate: "2026-03-01" });
  });

  describe("a case deleted for good", () => {
    beforeEach(() => {
      vi.stubEnv("PASTE_SAVE_OPEN", "on");
      vi.stubEnv("PASTE_CLIENT_OPEN", "on");
    });
    const CASE = { employerName: "Acme", positionTitle: "Engineer", beneficiaryIdentifier: "B-1" };
    const OTHER = { employerName: "Beta", positionTitle: "Analyst", beneficiaryIdentifier: "B-2" };

    async function saved() {
      const t = createTestContext();
      const a = await makeUser(t, "firm@example.com");
      const me = as(t, a);
      const [client, other] = [await me.mutation(api.cases.create, CASE), await me.mutation(api.cases.create, OTHER)];
      await me.mutation(api.uscisAccountReads.savePaste, {
        reads: [read(R1, "Case Was Received"), read(R2, "Case Was Received", { form: "I-140" })],
        on: [{ receipt: R1, caseId: client }, { receipt: R2, caseId: other }],
      });
      // Someone else's save of the same receipt is never touched.
      const b = await makeUser(t, "other@example.com");
      await ownRoadAt(t, b, "i485");
      await as(t, b).mutation(api.uscisAccountReads.savePaste, { reads: [read(R1, "Case Was Received")] });
      const mineOf = async (table: "uscisAccountReads" | "uscisWatches") =>
        await t.run(async (ctx) =>
          table === "uscisAccountReads"
            ? (await ctx.db.query(table).withIndex("by_user", (q) => q.eq("userId", a)).collect()).map((r) => r.receipt).sort()
            : (await ctx.db.query(table).collect()).filter((w) => w.email === "firm@example.com").map((w) => w.receipt).sort(),
        );
      expect(await mineOf("uscisAccountReads")).toEqual([R1, R2].sort());
      expect(await mineOf("uscisWatches")).toEqual([R1, R2].sort());
      return { t, me, client, other, mineOf, theirs: () => t.run((ctx) => ctx.db.query("uscisAccountReads").withIndex("by_user", (q) => q.eq("userId", b)).collect()) };
    }

    it("takes what was saved to it and the check that save started, and nothing saved to another", async () => {
      const { me, client, mineOf, theirs } = await saved();
      await me.mutation(api.cases.remove, { id: client });
      expect(await mineOf("uscisAccountReads")).toEqual([R2]);
      expect(await mineOf("uscisWatches")).toEqual([R2]);
      expect(await theirs()).toHaveLength(1);
    });

    it("takes them when several go at once, one saved for no case included", async () => {
      const { t, me, client, other, mineOf } = await saved();
      await t.run(async (ctx) => {
        for (const r of await ctx.db.query("uscisAccountReads").collect()) if (r.caseId === client) await ctx.db.patch(r._id, { caseId: undefined });
      });
      await me.mutation(api.cases.bulkRemove, { ids: [client, other] });
      expect(await mineOf("uscisAccountReads")).toEqual([]);
      expect(await mineOf("uscisWatches")).toEqual([]);
    });

    it("leaves a receipt that has since moved to another case", async () => {
      const { t, me, client, other, mineOf } = await saved();
      await t.run(async (ctx) => {
        await ctx.db.patch(client, { i485ReceiptNumber: undefined });
        await ctx.db.patch(other, { i485ReceiptNumber: R1 });
      });
      await me.mutation(api.cases.remove, { id: client });
      expect(await mineOf("uscisAccountReads")).toEqual([R1, R2].sort());
    });

    it("keeps them through an import that replaces the case and still holds the receipt, and not through one that drops it", async () => {
      const { me, mineOf } = await saved();
      const row = { ...CASE, caseStatus: "i485" as const, progressStatus: "working" as const };
      const replace = (more: Record<string, string>) => me.mutation(api.cases.importCases, { cases: [{ ...row, ...more }], resolutions: { "0": "replace" as const } });
      expect((await replace({ i485ReceiptNumber: R1 })).replacedCount).toBe(1);
      expect(await mineOf("uscisAccountReads")).toEqual([R1, R2].sort());
      expect((await replace({})).replacedCount).toBe(1);
      expect(await mineOf("uscisAccountReads")).toEqual([R2]);
    });
  });

  it("keeps a pasted office only while its own switch is on, fills only the person's own case, and never keeps notices", async () => {
    vi.stubEnv("PASTE_SAVE_OPEN", "on");
    // The extension's switches don't open a paste's office or notices.
    vi.stubEnv("USCIS_ACCOUNT_READING", "on");
    vi.stubEnv("USCIS_ACCOUNT_NOTICES", "on");
    const t = createTestContext();
    const a = await makeUser(t, "paste@example.com");
    const b = await makeUser(t, "other@example.com");
    const mine = await ownRoadAt(t, a, "i485");
    // Someone else's case holding the same receipt is never written.
    const theirs = await ownRoadAt(t, b, "i485");
    await t.run((ctx) => ctx.db.patch(theirs, { i485ReceiptNumber: R1 }));
    const pasted = { receipt: R1, form: "I-485", status: null, receivedOn: null, updates: [], office: "NBC", notices: [{ on: "2026-06-19", title: "Appointment Scheduled" }] };
    const rowOf = (userId: Id<"users">) => t.run((ctx) => ctx.db.query("uscisAccountReads").withIndex("by_user", (q) => q.eq("userId", userId)).first());

    expect((await as(t, a).mutation(api.uscisAccountReads.savePaste, { reads: [pasted] })).ok).toBe(true);
    expect((await t.run((ctx) => ctx.db.get(mine)))?.i485FieldOffice).toBeUndefined();
    expect((await rowOf(a))?.office).toBeUndefined();

    vi.stubEnv("PASTE_OFFICE_OPEN", "on");
    const saved = await as(t, a).mutation(api.uscisAccountReads.savePaste, { reads: [pasted] });
    expect(saved).toMatchObject({ ok: true, message: expect.stringContaining("Filled in your I-485's field office.") });
    expect((await t.run((ctx) => ctx.db.get(mine)))?.i485FieldOffice).toBe("NBC");
    const row = await rowOf(a);
    expect(row).toMatchObject({ receipt: R1, caseId: mine, office: "NBC" });
    expect(row?.notices).toBeUndefined();
    expect((await t.run((ctx) => ctx.db.get(theirs)))?.i485FieldOffice).toBeUndefined();
    expect(await rowOf(b)).toBeNull();
  });

  it("keeps USCIS's estimate, each notice's title and day and an open request only while their own switch is on", async () => {
    vi.stubEnv("PASTE_SAVE_OPEN", "on");
    const t = createTestContext();
    const a = await makeUser(t, "paste@example.com");
    await ownRoadAt(t, a, "i485");
    const paste = (more: Record<string, unknown>) =>
      as(t, a).mutation(api.uscisAccountReads.savePaste, { reads: [{ receipt: R1, form: "I-485", status: null, receivedOn: null, updates: [], ...more }] });
    const row = () => t.run((ctx) => ctx.db.query("uscisAccountReads").first());
    const first = {
      estimate: { on: "2026-11-20", days: 90, stepDays: 6, step: "Interview scheduled" },
      notices: [{ on: "2026-06-19", title: "Appointment Scheduled", form: "I-485" }],
      evidence: { open: true, dueOn: "2027-01-05" },
    };

    await paste(first);
    expect(await row()).toMatchObject({ receipt: R1 });
    for (const k of ["estimates", "notices", "evidence"] as const) expect((await row())?.[k]).toBeUndefined();

    vi.stubEnv("PASTE_ESTIMATE_OPEN", "on");
    await paste(first);
    expect(await row()).toMatchObject({ estimates: [first.estimate], notices: [{ on: "2026-06-19", title: "Appointment Scheduled" }], evidence: { open: true, dueOn: "2027-01-05" } });
    expect((await row())?.notices?.[0]).not.toHaveProperty("form");

    // A month later USCIS gives a later day, and the request is answered.
    await paste({ estimate: { on: "2026-12-20", days: 80, stepDays: null, step: "Case decision" }, evidence: { open: false, dueOn: null } });
    expect((await row())?.estimates).toHaveLength(2);
    const { receipts } = await as(t, a).query(api.uscisAccountReads.updatesMine, {});
    expect(receipts[0]).toMatchObject({ receipt: R1, estimate: { on: "2026-12-20", days: 80, step: "Case decision", decisionOn: "2027-03-10", moved: { days: 20, since: "2026-11-20" } } });
    expect(receipts[0]).not.toHaveProperty("evidence");
    // A paste that says nothing of either changes neither.
    await paste({});
    expect((await row())?.estimates).toHaveLength(2);
    expect((await row())?.evidence).toMatchObject({ open: false });
  });

  it("keeps from the extension only the estimate, and only while that reading's own switch is on", async () => {
    vi.stubEnv("USCIS_ACCOUNT_READING", "on");
    vi.stubEnv("PASTE_SAVE_OPEN", "on");
    vi.stubEnv("PASTE_ESTIMATE_OPEN", "on");
    const t = createTestContext();
    const a = await makeUser(t, "a@example.com");
    await ownRoadAt(t, a, "i485");
    const hash = await signIn(t, a);
    await t.mutation(api.uscisAccountReads.consentFromExtension, { tokenHash: hash, version: USCIS_READING_CONSENT_VERSION });
    const more = { estimate: { on: "2026-12-20", days: 80, stepDays: null, step: null }, evidence: { open: true, dueOn: null } };
    const save = () => t.mutation(api.uscisAccountReads.saveFromExtension, { tokenHash: hash, reads: [read(R1, "Case Was Received", more)] });
    const row = () => t.run((ctx) => ctx.db.query("uscisAccountReads").first());

    await save();
    expect((await row())?.estimates).toBeUndefined();
    vi.stubEnv("USCIS_ACCOUNT_ESTIMATE", "on");
    await save();
    expect((await row())?.estimates).toEqual([{ on: "2026-12-20", days: 80 }]);
    expect((await row())?.evidence).toBeUndefined();
  });
});
