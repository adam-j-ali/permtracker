import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { clearNotifications, createTestContext, finishScheduledFunctions } from "../../test-utils/convex";
import { api } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { hashApiKey } from "../lib/apiKeyFormat";
import { USCIS_READING_CONSENT_VERSION } from "../lib/uscisAccountReads";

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

async function signIn(t: T, userId: Id<"users">): Promise<string> {
  const r = await as(t, userId).action(api.extensionLink.connect, { extensionId: EXT });
  if (!r.ok) throw new Error(r.message);
  return await hashApiKey(r.token);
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

  it("fills the one open case's empty receipt and date, raises its alert on a change, and gives both back on delete", async () => {
    vi.stubEnv("USCIS_ACCOUNT_READING", "on");
    const t = createTestContext();
    const a = await makeUser(t, "a@example.com");
    const caseId = await as(t, a).mutation(api.cases.create, { employerName: "Acme", positionTitle: "Engineer" });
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

    await as(t, a).mutation(api.uscisAccountReads.saveMine, {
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
    const caseId = await as(t, a).mutation(api.cases.create, { employerName: "Acme", positionTitle: "Engineer" });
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
});
