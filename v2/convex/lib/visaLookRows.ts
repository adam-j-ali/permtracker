import type { Id } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";
import { visaStatusOpen } from "./visaLooks";
import type { VisaStatusKey } from "./visaStatus";

/** What a list of cases says about a visa status: the status, the day a look first showed it and the day of the last look. */
export interface ListedVisaStatus {
  status: VisaStatusKey;
  changedOn: string;
  checkedOn: string;
}

/** An account's visa statuses by case, for its own case list; none while keeping one isn't open. */
export async function visaStatusByCase(ctx: QueryCtx, userId: Id<"users">): Promise<ReadonlyMap<Id<"cases">, ListedVisaStatus>> {
  const out = new Map<Id<"cases">, ListedVisaStatus>();
  if (!visaStatusOpen()) return out;
  for await (const r of ctx.db.query("visaStatuses").withIndex("by_user", (q) => q.eq("userId", userId))) {
    out.set(r.caseId, { status: r.status, changedOn: r.changedOn, checkedOn: r.checkedOn });
  }
  return out;
}
