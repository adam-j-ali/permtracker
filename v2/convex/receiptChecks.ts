/**
 * USCIS's record held against the cases that save a receipt (convex/lib/receiptReconcile.ts): applied when the checker
 * posts its answer (`apply`, scheduled by uscisAlerts.recordResults), and the person's way to keep what they typed
 * (`keepMine`), which puts back a moved receipt or a corrected date and stops the check from changing it again.
 */
import { restage } from "./lib/caseRestage";
import { ConvexError, v } from "convex/values";
import { internalMutation, mutation } from "./_generated/server";
import type { Doc } from "./_generated/dataModel";
import { getCurrentUserId } from "./lib/auth";
import { CASE_RECEIPT_FIELDS, type CaseReceiptField } from "./lib/caseReceipts";
import { RECEIPT_DATE_FIELDS, type ReceiptChecks } from "./lib/receiptReconcile";
import { applyReceiptFact, storedFact } from "./lib/receiptReconcileStore";
import { I485J_RECEIPT_FIELD, i485jReceiptsOpen } from "./lib/i485jReceipts";

export const apply = internalMutation({
  args: {
    receipt: v.string(),
    form: v.union(v.string(), v.null()),
    status: v.union(v.string(), v.null()),
    receivedOn: v.union(v.string(), v.null()),
    checkedAt: v.number(),
  },
  returns: v.number(),
  handler: async (ctx, args) => {
    // A status after "received" carries its own day, not the received one: the receipt's history may still hold it.
    const receivedOn = args.receivedOn ?? (await storedFact(ctx, args.receipt))?.receivedOn ?? null;
    return await applyReceiptFact(ctx, { ...args, receivedOn });
  },
});

const fieldArg = v.union(...CASE_RECEIPT_FIELDS.map((f) => v.literal(f.field)));

export const keepMine = mutation({
  args: { caseId: v.id("cases"), field: fieldArg, what: v.union(v.literal("form"), v.literal("date")) },
  returns: v.object({ ok: v.boolean(), message: v.string() }),
  handler: async (ctx, args) => {
    const userId = await getCurrentUserId(ctx);
    const c = await ctx.db.get(args.caseId);
    if (!c || c.userId !== userId || c.deletedAt !== undefined) throw new ConvexError("That case wasn't found.");
    const checks: ReceiptChecks = { ...((c.receiptChecks ?? {}) as ReceiptChecks) };
    const check = checks[args.field];
    if (!check) return { ok: false, message: "There's nothing to keep on that receipt." };
    const patch: Record<string, unknown> = {};

    // Only this receipt's own date boxes and the road's own receipt steps are ever written back.
    const ownDates = new Set(Object.values(RECEIPT_DATE_FIELDS[args.field]));
    if (args.what === "date") {
      const changed = (check.changed ?? []).filter((c) => ownDates.has(c.field));
      if (changed.length > 0) {
        for (const c of changed) patch[c.field] = c.from;
        checks[args.field] = { ...check, keepDate: changed[0]!.from, changed: undefined };
      } else if (check.differs && check.differs.length > 0) {
        checks[args.field] = { ...check, keepDate: check.differs[0]!.typed, differs: undefined };
      } else {
        return { ok: false, message: "That date already matches what you typed." };
      }
    } else {
      // The Supplement J slot is written only while it's open, like every other way into it.
      const back = check.movedFrom
        ? CASE_RECEIPT_FIELDS.find(
            (f) => f.form === check.movedFrom && f.field !== args.field && (f.field !== I485J_RECEIPT_FIELD || i485jReceiptsOpen()),
          )
        : undefined;
      if (back) {
        const there = c[back.field as CaseReceiptField];
        if (typeof there === "string" && there.trim() !== "" && there !== check.receipt) {
          return { ok: false, message: `Your ${back.form} step already holds another receipt. Clear it first, then put this one back.` };
        }
        patch[back.field] = check.receipt;
        patch[args.field] = undefined;
        delete checks[args.field];
        checks[back.field] = { ...check, movedFrom: undefined, keepForm: true };
      } else if (check.wrongForm) {
        checks[args.field] = { ...check, keepForm: true, wrongForm: undefined };
      } else {
        return { ok: false, message: "That receipt is already where you put it." };
      }
    }
    await ctx.db.patch(c._id, { ...patch, receiptChecks: checks, updatedAt: Date.now() } as Partial<Doc<"cases">>);
    await restage(ctx, c._id);
    return { ok: true, message: args.what === "date" ? "Kept your date." : "Kept your receipt where you put it." };
  },
});
