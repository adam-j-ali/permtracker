import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createTestContext, finishScheduledFunctions } from "../../test-utils/convex";
import { api } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { hashApiKey } from "../lib/apiKeyFormat";

/**
 * What the Chrome extension saved, offered to a timeline the person shares: each update's day, form and code, never the
 * receipt number, and nothing at all while the switch is off, for a pasted receipt, for a case that isn't the person's
 * own, or to anybody else. The yes given to the wording before this one goes on reading the account.
 */

type T = ReturnType<typeof createTestContext>;
const EXT = "abcdefghijklmnopabcdefghijklmnop";
const RECEIPT = "IOE0000000000";
const OLD_VERSION = "2026-11-29";

async function makeUser(t: T, email: string): Promise<Id<"users">> {
  return await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", { email });
    await ctx.db.insert("authAccounts", { userId, provider: "password", providerAccountId: email, emailVerified: email });
    return userId;
  });
}
const as = (t: T, userId: Id<"users">) => t.withIdentity({ subject: userId });

async function ownCase(t: T, userId: Id<"users">, fields: Record<string, unknown> = {}): Promise<Id<"cases">> {
  const caseId = await as(t, userId).mutation(api.cases.create, { employerName: "Acme", positionTitle: "Engineer" });
  await t.run((ctx) => ctx.db.patch(caseId, { ownRoad: true, caseStatus: "i485", i485ReceiptNumber: RECEIPT, ...fields }));
  await finishScheduledFunctions(t);
  return caseId;
}

const read = (more: Record<string, unknown> = {}) => ({
  receipt: RECEIPT,
  form: "I-485",
  status: "Case Was Received",
  receivedOn: "2026-03-01",
  updates: [
    { on: "2026-06-01", code: "FTA0" },
    { on: "2026-03-04", code: "IAF" },
  ],
  ...more,
});

/** The extension signed in, its reading on by the older wording's yes, with one account read. */
async function readByExtension(t: T, userId: Id<"users">, reads = [read()]): Promise<void> {
  const r = await as(t, userId).action(api.extensionLink.connect, { extensionId: EXT });
  if (!r.ok) throw new Error(r.message);
  const tokenHash = await hashApiKey(r.token);
  expect((await t.mutation(api.uscisAccountReads.consentFromExtension, { tokenHash, version: OLD_VERSION })).ok).toBe(true);
  expect((await t.mutation(api.uscisAccountReads.saveFromExtension, { tokenHash, reads })).ok).toBe(true);
  await finishScheduledFunctions(t);
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-07-01T16:00:00Z"));
  vi.stubEnv("EXTENSION_IDS", EXT);
  vi.stubEnv("USCIS_ACCOUNT_READING", "on");
  vi.stubEnv("ACCOUNT_TIMELINE_OPEN", "on");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

describe("what the extension saved, for a shared timeline", () => {
  it("gives each update's day, form and code, oldest first, and never the receipt number", async () => {
    const t = createTestContext();
    const a = await makeUser(t, "a@example.com");
    const caseId = await ownCase(t, a);
    await readByExtension(t, a);
    const got = await as(t, a).query(api.uscisAccountReads.forTimeline, { caseId });
    expect(got).toEqual([
      { on: "2026-03-04", form: "i485", code: "IAF" },
      { on: "2026-06-01", form: "i485", code: "FTA0" },
    ]);
    expect(JSON.stringify(got)).not.toContain(RECEIPT);
  });

  it("gives nothing while the switch is off", async () => {
    vi.stubEnv("ACCOUNT_TIMELINE_OPEN", "");
    const t = createTestContext();
    const a = await makeUser(t, "a@example.com");
    const caseId = await ownCase(t, a);
    await readByExtension(t, a);
    expect(await as(t, a).query(api.uscisAccountReads.forTimeline, { caseId })).toEqual([]);
  });

  it("gives nothing to anybody else, signed in or not", async () => {
    const t = createTestContext();
    const a = await makeUser(t, "a@example.com");
    const b = await makeUser(t, "b@example.com");
    const caseId = await ownCase(t, a);
    await readByExtension(t, a);
    expect(await as(t, b).query(api.uscisAccountReads.forTimeline, { caseId })).toEqual([]);
    expect(await t.query(api.uscisAccountReads.forTimeline, { caseId })).toEqual([]);
  });

  it("leaves out a case the person manages, a receipt the case doesn't hold, and a form a timeline doesn't record", async () => {
    const t = createTestContext();
    const a = await makeUser(t, "a@example.com");
    const caseId = await ownCase(t, a);
    await readByExtension(t, a, [read(), read({ receipt: "IOE0000000001", form: "I-130" })]);
    await t.run((ctx) => ctx.db.patch(caseId, { i485ReceiptNumber: "IOE0000000002" }));
    expect(await as(t, a).query(api.uscisAccountReads.forTimeline, { caseId })).toEqual([]);
    await t.run((ctx) => ctx.db.patch(caseId, { i485ReceiptNumber: "IOE0000000001" }));
    expect(await as(t, a).query(api.uscisAccountReads.forTimeline, { caseId })).toEqual([]);
    await t.run((ctx) => ctx.db.patch(caseId, { i485ReceiptNumber: RECEIPT, ownRoad: undefined }));
    expect(await as(t, a).query(api.uscisAccountReads.forTimeline, { caseId })).toEqual([]);
  });

  it("leaves out a receipt that only came from a paste, which the line doesn't name", async () => {
    const t = createTestContext();
    const a = await makeUser(t, "a@example.com");
    const caseId = await ownCase(t, a);
    await readByExtension(t, a);
    await t.run(async (ctx) => {
      const row = await ctx.db.query("uscisAccountReads").first();
      await ctx.db.patch(row!._id, { extensionAt: undefined });
    });
    expect(await as(t, a).query(api.uscisAccountReads.forTimeline, { caseId })).toEqual([]);
  });

  it("leaves out an update dated after the extension last read the account", async () => {
    const t = createTestContext();
    const a = await makeUser(t, "a@example.com");
    const caseId = await ownCase(t, a);
    await readByExtension(t, a);
    await t.run(async (ctx) => {
      const row = await ctx.db.query("uscisAccountReads").first();
      await ctx.db.patch(row!._id, { updates: [...row!.updates, { on: "2026-08-01", code: "IK1" }] });
    });
    expect((await as(t, a).query(api.uscisAccountReads.forTimeline, { caseId })).map((u) => u.code)).toEqual(["IAF", "FTA0"]);
  });
});
