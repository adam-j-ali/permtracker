import type { Doc } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";
import { casePriorityDate } from "./perm/calculators/priorityDate";
import { isDerivative, withMainFacts } from "./derivative";

/**
 * The account's cases as they're read: each derivative with its main case's kind, category and priority date
 * (convex/lib/derivative.ts). The main case is taken from the list when it's there, else read once.
 */
export async function readWithMainFacts<T extends Doc<"cases">>(ctx: QueryCtx, cases: readonly T[]): Promise<T[]> {
  if (!cases.some(isDerivative)) return [...cases];
  const byId = new Map<string, Doc<"cases">>(cases.map((c) => [c._id, c]));
  const out: T[] = [];
  for (const c of cases) {
    if (!isDerivative(c)) {
      out.push(c);
      continue;
    }
    const mainId = c.householdOf!;
    const main = byId.get(mainId) ?? (await ctx.db.get(mainId));
    const live = main && main.userId === c.userId && main.deletedAt === undefined ? main : null;
    const date = live ? (casePriorityDate(live as never)?.date ?? null) : null;
    out.push(withMainFacts(c as unknown as Record<string, unknown>, live as unknown as Record<string, unknown> | null, date) as unknown as T);
  }
  return out;
}
