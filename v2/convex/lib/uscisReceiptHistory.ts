/**
 * Each watched receipt's statuses, kept while someone watches it (plan N27 E): the road the change emails and the
 * signed-in app show ("Received Nov 3, biometrics 24 days later, waiting 41 days since").
 *
 * Off until the Convex setting USCIS_RECEIPT_HISTORY is "on": the Privacy Policy's receipt-alerts section names what a
 * watch keeps, and the history joins it only with its own line (the owner's wording first). Off, nothing is written
 * and nothing is read; the deletes run either way, so turning it off and on never strands a row. One status a row in
 * `uscisReceiptSteps`, written when the checker first finds a status and when it changes, never on a check that finds
 * the same one; the rows go with the receipt's last watch.
 */
import { USCIS_STATUS_GROUPS } from "../../src/lib/uscis/statusGroups";
import type { Doc } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { easternDay } from "./time";
import { receiptRoad, roadLine, type RoadVisit } from "./uscisRoad";
import type { HistoryEntry } from "./uscisWatch";

/** The most statuses one receipt keeps; a case rarely passes ten. */
export const MAX_RECEIPT_STEPS = 60;

export function receiptHistoryOn(raw: string | undefined = process.env.USCIS_RECEIPT_HISTORY): boolean {
  return (raw ?? "").trim().toLowerCase() === "on";
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

type Reader = Pick<QueryCtx, "db">;

export async function receiptSteps(ctx: Reader, receipt: string): Promise<Doc<"uscisReceiptSteps">[]> {
  return await ctx.db
    .query("uscisReceiptSteps")
    .withIndex("by_receipt_and_seenAt", (q) => q.eq("receipt", receipt))
    .take(MAX_RECEIPT_STEPS);
}

/**
 * Record a status the checker found for a watched receipt, `held` being the receipt's row BEFORE this result was
 * written: the first status found starts the history, a changed one closes the last row (last seen at the previous
 * check) and opens a new one. The same status again writes nothing.
 */
export async function recordStep(
  ctx: MutationCtx,
  held: Doc<"uscisReceipts">,
  r: { status: string; group: string; form: string | null; checkedAt: number; uscisOn?: string },
): Promise<void> {
  if (held.status === r.status) return;
  const steps = await receiptSteps(ctx, held.receipt);
  const last = steps[steps.length - 1];
  if (last && last.status === r.status) return;
  if (last && last.lastSeenAt === undefined && held.checkedAt !== undefined) {
    await ctx.db.patch(last._id, { lastSeenAt: held.checkedAt });
  }
  if (steps.length >= MAX_RECEIPT_STEPS && steps[0]) await ctx.db.delete(steps[0]._id);
  await ctx.db.insert("uscisReceiptSteps", {
    receipt: held.receipt,
    status: r.status,
    group: r.group,
    ...(r.form ? { form: r.form } : {}),
    seenAt: r.checkedAt,
    ...(r.uscisOn && DAY.test(r.uscisOn) ? { uscisOn: r.uscisOn } : {}),
  });
}

/**
 * A later day under the status the receipt is already in: a row of its own, so the road shows both days. A row that had no
 * day takes it, and a day no later than one already kept (USCIS's own history can bring it first) writes nothing.
 */
export async function recordNewDay(
  ctx: MutationCtx,
  held: Doc<"uscisReceipts">,
  r: { status: string; group: string; form: string | null; checkedAt: number; uscisOn: string },
): Promise<void> {
  const steps = await receiptSteps(ctx, held.receipt);
  const last = steps[steps.length - 1];
  if (steps.some((s) => s.status === r.status && s.uscisOn !== undefined && s.uscisOn >= r.uscisOn)) return;
  if (last && last.status === r.status && last.uscisOn === undefined) {
    await ctx.db.patch(last._id, { uscisOn: r.uscisOn });
    return;
  }
  if (last && last.lastSeenAt === undefined && held.checkedAt !== undefined) await ctx.db.patch(last._id, { lastSeenAt: held.checkedAt });
  if (steps.length >= MAX_RECEIPT_STEPS && steps[0]) await ctx.db.delete(steps[0]._id);
  await ctx.db.insert("uscisReceiptSteps", {
    receipt: held.receipt,
    status: r.status,
    group: r.group,
    ...(r.form ? { form: r.form } : {}),
    seenAt: r.checkedAt,
    uscisOn: r.uscisOn,
  });
}

/** Every status a receipt kept, gone: its last watch went. */
export async function deleteSteps(ctx: MutationCtx, receipt: string): Promise<void> {
  for (const s of await receiptSteps(ctx, receipt)) await ctx.db.delete(s._id);
}

/** The kept statuses as the road reads them, each day an Eastern day. The newest is last seen at `checkedAt`. */
export function visitsOf(steps: readonly Doc<"uscisReceiptSteps">[], checkedAt: number | undefined): RoadVisit[] {
  return steps.map((s, i) => ({
    status: s.status,
    grp: s.group,
    firstSeen: easternDay(s.seenAt),
    lastSeen:
      s.lastSeenAt !== undefined ? easternDay(s.lastSeenAt) : i === steps.length - 1 && checkedAt !== undefined ? easternDay(checkedAt) : null,
    uscOn: s.uscisOn ?? null,
  }));
}

// A title's group, from the status groups the site lists (src/lib/uscis/statusGroups.ts): the road's colour for it.
const GROUP_OF = new Map(
  USCIS_STATUS_GROUPS.flatMap((g) => g.titles.map((t) => [t.toLowerCase(), g.key === "no-reading" ? "other" : g.key] as const)),
);
export const groupOfTitle = (title: string): string => GROUP_OF.get(title.trim().toLowerCase()) ?? "other";

/**
 * Merge the dated history USCIS's case status API gave for a watched receipt into its kept statuses (plan N27, "E and
 * L, from USCIS's official API": consented numbers only, never the sample). A status already kept without USCIS's day
 * takes the API's; one not kept is added at its day (`seenAt` its day's noon, Eastern, so the order holds). Off, or
 * for a receipt nobody watches, nothing is written. Returns how many rows it wrote.
 */
export async function fillFromApi(ctx: MutationCtx, receipt: string, entries: readonly HistoryEntry[]): Promise<number> {
  if (!receiptHistoryOn()) return 0;
  const held = await ctx.db
    .query("uscisReceipts")
    .withIndex("by_receipt", (q) => q.eq("receipt", receipt))
    .first();
  if (!held || held.watchers <= 0) return 0;
  const kept = await receiptSteps(ctx, receipt);
  let wrote = 0;
  for (const e of [...entries].sort((a, b) => a.date.localeCompare(b.date))) {
    const same = kept.filter((s) => s.status.toLowerCase() === e.text.toLowerCase());
    if (same.some((s) => s.uscisOn === e.date)) continue;
    const undated = same.find((s) => s.uscisOn === undefined);
    if (undated) {
      await ctx.db.patch(undated._id, { uscisOn: e.date });
      kept[kept.indexOf(undated)] = { ...undated, uscisOn: e.date };
      wrote += 1;
      continue;
    }
    if (kept.length >= MAX_RECEIPT_STEPS) break;
    const row = { receipt, status: e.text, group: groupOfTitle(e.text), seenAt: Date.parse(`${e.date}T17:00:00Z`), uscisOn: e.date };
    const id = await ctx.db.insert("uscisReceiptSteps", row);
    kept.push({ _id: id, _creationTime: Date.now(), ...row });
    wrote += 1;
  }
  return wrote;
}

/** A receipt's road in one line for its change email, or null when it's off or nothing is dated. */
export async function roadLineFor(ctx: Reader, held: Doc<"uscisReceipts">, now: number): Promise<string | null> {
  if (!receiptHistoryOn()) return null;
  const steps = await receiptSteps(ctx, held.receipt);
  if (steps.length < 2) return null;
  return roadLine(receiptRoad(visitsOf(steps, held.checkedAt)), easternDay(now));
}
