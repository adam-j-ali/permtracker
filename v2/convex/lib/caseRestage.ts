/**
 * A case's stage from its own fields: the rule every save applies (cases.update), and once more after a write that
 * didn't go through it (a number the road box placed, a receipt the check moved), so a later step is where the person
 * is even when the steps before it are empty.
 */
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { calculateAutoStatus } from "./perm/statusCalculation";

export function ruleFor(c: Doc<"cases">): { caseStatus: Doc<"cases">["caseStatus"]; progressStatus: Doc<"cases">["progressStatus"] } {
  const auto = calculateAutoStatus({ ...c, isProfessionalOccupation: c.isProfessionalOccupation ?? false });
  return { caseStatus: auto.caseStatus, progressStatus: auto.progressStatus };
}

/** The stage brought back to the rule, unless the person set it by hand. */
export async function restage(ctx: MutationCtx, caseId: Id<"cases">): Promise<void> {
  const c = await ctx.db.get(caseId);
  if (!c || c.deletedAt !== undefined || c.progressStatusOverride === true) return;
  const r = ruleFor(c);
  if (r.caseStatus !== c.caseStatus || r.progressStatus !== c.progressStatus) await ctx.db.patch(caseId, r);
}
