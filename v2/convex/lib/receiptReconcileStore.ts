/**
 * Applies what USCIS's record says about a receipt (convex/lib/receiptReconcile.ts) to the cases that hold it: when the
 * checker posts its answer for a watched receipt (uscisAlerts.recordResults), and the moment a receipt the checker
 * already read is saved on a case. Each change is told in the app, never by email.
 */
import { restage } from "./caseRestage";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { noticeOwnChange } from "./caseActivityNotice";
import { receiptsOfCase } from "./caseReceipts";
import { reconcileCase, type ReceiptChecks, type ReceiptFact } from "./receiptReconcile";
import { watchableReceipt } from "./uscisWatch";
import { addsRefusals } from "./fillGuard";
import { easternDay } from "./time";
import { accountEmail } from "../caseReceipts";

/** USCIS's "received" statuses, whose day is the day USCIS received the case. */
export const RECEIVED_STATUS = /^Case Was Received\b/i;

/** The accounts whose watches hold a receipt, most a receipt can have in practice. */
const WATCHERS_READ = 50;

/** What the checker last read for a receipt, with the day USCIS received it when a "received" status gave one. */
export async function storedFact(ctx: MutationCtx, receipt: string): Promise<ReceiptFact | null> {
  const row = await ctx.db.query("uscisReceipts").withIndex("by_receipt", (q) => q.eq("receipt", receipt)).first();
  if (!row || row.status === undefined) return null;
  let receivedOn: string | null = null;
  for await (const step of ctx.db.query("uscisReceiptSteps").withIndex("by_receipt_and_seenAt", (q) => q.eq("receipt", receipt))) {
    if (RECEIVED_STATUS.test(step.status) && step.uscisOn) {
      receivedOn = step.uscisOn;
      break;
    }
  }
  return { receipt, form: row.form ?? null, status: row.status, receivedOn, checkedAt: row.checkedAt ?? Date.now() };
}

/**
 * What the checker read for a receipt, for an account that watches it with a confirmed alert: saving a number never
 * hands back what we hold for a receipt the account doesn't watch (the checker's own read reaches it once it does).
 */
export async function storedFactFor(ctx: MutationCtx, userId: Id<"users">, receipt: string): Promise<ReceiptFact | null> {
  const email = await accountEmail(ctx, userId);
  if (!email) return null;
  const watch = await ctx.db.query("uscisWatches").withIndex("by_email_receipt", (q) => q.eq("email", email).eq("receipt", receipt)).first();
  if (watch?.confirmedAt === undefined) return null;
  return await storedFact(ctx, receipt);
}

/** Hold the fact against one case and write what changes; returns whether anything did. */
export async function applyToCase(ctx: MutationCtx, c: Doc<"cases">, fact: ReceiptFact): Promise<boolean> {
  const held = c as unknown as Record<string, unknown> & { receiptChecks?: ReceiptChecks };
  let r = reconcileCase(held, fact, { correct: c.ownRoad === true });
  // A received day that contradicts the person's own dates would leave their case refusing their next save
  // (lib/fillGuard.ts): it's held as if not yet known, so only the form's place is reconciled.
  if (Object.keys(r.patch).some((k) => k.endsWith("Date")) && addsRefusals(c, r.patch, easternDay())) {
    r = reconcileCase(held, { ...fact, receivedOn: null }, { correct: c.ownRoad === true });
  }
  if (Object.keys(r.patch).length === 0) return false;
  await ctx.db.patch(c._id, { ...r.patch, updatedAt: Date.now() } as Partial<Doc<"cases">>);
  // A receipt moved to its step, or a step dated, can change where the person is.
  await restage(ctx, c._id);
  for (const n of r.notices) {
    await noticeOwnChange(ctx, { userId: c.userId, caseId: c._id, self: false, type: "status_change", title: n.title, message: n.message, priority: "normal" });
  }
  return true;
}

/** Hold the fact against every live case of every account watching the receipt. */
export async function applyReceiptFact(ctx: MutationCtx, fact: ReceiptFact): Promise<number> {
  const receipt = watchableReceipt(fact.receipt);
  if (!receipt) return 0;
  const emails = new Set<string>();
  for (const w of await ctx.db.query("uscisWatches").withIndex("by_receipt", (q) => q.eq("receipt", receipt)).take(WATCHERS_READ)) {
    if (w.confirmedAt !== undefined) emails.add(w.email);
  }
  let changed = 0;
  for (const email of emails) {
    const user = await ctx.db.query("users").withIndex("email", (q) => q.eq("email", email)).first();
    if (!user) continue;
    for await (const c of ctx.db.query("cases").withIndex("by_user_id", (q) => q.eq("userId", user._id as Id<"users">))) {
      if (c.deletedAt !== undefined || c.isSample === true) continue;
      if (!receiptsOfCase(c).some((r) => r.receipt === receipt)) continue;
      if (await applyToCase(ctx, c, { ...fact, receipt })) changed++;
    }
  }
  return changed;
}

/** A case just saved: each receipt on it that wasn't before, held against what the checker already read for it. */
export async function checkNewReceipts(ctx: MutationCtx, before: Doc<"cases"> | null, after: Doc<"cases">): Promise<string[]> {
  const had = new Set(before ? receiptsOfCase(before).map((r) => r.receipt) : []);
  const fresh = receiptsOfCase(after).map((r) => r.receipt).filter((r) => !had.has(r));
  let current = after;
  for (const receipt of fresh) {
    const fact = await storedFactFor(ctx, after.userId, receipt);
    if (!fact) continue;
    if (await applyToCase(ctx, current, fact)) current = (await ctx.db.get(after._id)) ?? current;
  }
  return fresh;
}
