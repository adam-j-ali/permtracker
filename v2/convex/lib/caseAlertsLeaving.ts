/**
 * A number's alert lives as long as a case holds it. When a receipt or a DOL case number leaves a case (the case is
 * deleted, or its box is cleared or changed, as when a typo is fixed), the alert that case started stops, unless
 * another live case of the account still holds the number. Only alerts a case started end this way (`CASE_SOURCES`):
 * one started on the lookup page or in the extension is their own act and stays.
 *
 * What the account saved from USCIS, pasted or read by the extension, goes with a deleted case too, and the check that
 * save started stops with it (`deleteReadsLeavingCase`): the Privacy Policy says it's deleted with the case.
 */
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { normaliseFlagCaseNumber } from "../../src/lib/flagCaseNumber";
import { accountEmail } from "../caseReceipts";
import { disableForEmail } from "../emailPrefs";
import { alertedReceiptsOf, receiptsOfCase } from "./caseReceipts";
import { heldNumbersOf } from "./roadNumbers";
import { stopReadingWatch } from "./uscisWatchStore";

/** Where an alert a case started says it came from: the receipt card, the road's number box, setup's number box. */
export const CASE_SOURCES: ReadonlySet<string> = new Set(["case", "road", "onboarding"]);

type CaseNumbers = { receipts: Set<string>; dol: Set<string> };

function numbersOf(c: Doc<"cases"> | null): CaseNumbers {
  const out: CaseNumbers = { receipts: new Set(), dol: new Set() };
  if (!c) return out;
  for (const r of alertedReceiptsOf(c)) out.receipts.add(r.receipt);
  for (const n of heldNumbersOf(c)) {
    const ref = n.kind === "case" ? normaliseFlagCaseNumber(n.value) : null;
    if (ref) out.dol.add(ref.caseNumber);
  }
  return out;
}

/**
 * Stop the alerts `before` started for numbers `after` no longer holds (`after` null: the case is gone). Call it once
 * the change is decided, before or after the write: it reads the account's other cases, never this one.
 */
export async function stopAlertsLeavingCase(
  ctx: MutationCtx,
  userId: Id<"users">,
  before: Doc<"cases">,
  after: Doc<"cases"> | null,
): Promise<{ receipts: number; dol: number }> {
  const was = numbersOf(before);
  const still = numbersOf(after);
  const goneReceipts = [...was.receipts].filter((r) => !still.receipts.has(r));
  const goneDol = [...was.dol].filter((n) => !still.dol.has(n));
  if (goneReceipts.length === 0 && goneDol.length === 0) return { receipts: 0, dol: 0 };

  // Numbers the account's other live cases hold keep their alerts.
  const held: CaseNumbers = { receipts: new Set(), dol: new Set() };
  for await (const c of ctx.db.query("cases").withIndex("by_user_id", (q) => q.eq("userId", userId))) {
    if (c._id === before._id || c.deletedAt !== undefined) continue;
    const n = numbersOf(c);
    n.receipts.forEach((r) => held.receipts.add(r));
    n.dol.forEach((d) => held.dol.add(d));
  }

  const email = await accountEmail(ctx, userId);
  if (!email) return { receipts: 0, dol: 0 };
  let receipts = 0;
  let dol = 0;
  for (const receipt of goneReceipts) {
    if (held.receipts.has(receipt)) continue;
    const row = await ctx.db
      .query("uscisWatches")
      .withIndex("by_email_receipt", (q) => q.eq("email", email).eq("receipt", receipt))
      .first();
    if (!row || !CASE_SOURCES.has(row.source ?? "")) continue;
    await disableForEmail(ctx, email, "uscis", row._id);
    receipts++;
  }
  for (const caseNumber of goneDol) {
    if (held.dol.has(caseNumber)) continue;
    const row = await ctx.db
      .query("caseStatusAlerts")
      .withIndex("by_email_case", (q) => q.eq("email", email).eq("caseNumber", caseNumber))
      .first();
    if (!row || row.unsubscribedAt !== undefined || !CASE_SOURCES.has(row.source ?? "")) continue;
    await disableForEmail(ctx, email, "case", row._id);
    dol++;
  }
  return { receipts, dol };
}

/**
 * Delete what the account saved from USCIS for a case that's being deleted, and stop the check each save started unless
 * the person asked for that one themselves. A saved receipt belongs to the live case holding its number now, and to the
 * case it was saved to only when none holds it (as `readingFor` in convex/uscisAccountReads.ts reads it), so one that
 * has since moved to another case stays. `after`: the case an import puts in its place, whose receipts keep theirs.
 * Call it while the case still exists.
 */
export async function deleteReadsLeavingCase(
  ctx: MutationCtx,
  userId: Id<"users">,
  before: Doc<"cases">,
  after: Record<string, unknown> | null = null,
): Promise<number> {
  const reads: Doc<"uscisAccountReads">[] = [];
  for await (const r of ctx.db.query("uscisAccountReads").withIndex("by_user", (q) => q.eq("userId", userId))) reads.push(r);
  if (reads.length === 0) return 0;

  const receipts = (c: Record<string, unknown>) => receiptsOfCase(c as Record<string, string | undefined>).map((r) => r.receipt);
  const mine = new Set(receipts(before));
  const elsewhere = new Set(after ? receipts(after) : []);
  for await (const c of ctx.db.query("cases").withIndex("by_user_id", (q) => q.eq("userId", userId))) {
    if (c._id !== before._id && c.deletedAt === undefined) for (const r of receipts(c)) elsewhere.add(r);
  }

  const email = await accountEmail(ctx, userId);
  let n = 0;
  for (const r of reads) {
    if (elsewhere.has(r.receipt) || !(mine.has(r.receipt) || r.caseId === before._id)) continue;
    if (email) await stopReadingWatch(ctx, email, r.receipt);
    await ctx.db.delete(r._id);
    n++;
  }
  return n;
}
