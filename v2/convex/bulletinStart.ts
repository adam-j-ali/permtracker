/**
 * Opening the one-tap link in a certified PERM's email (lib/bulletinStartLink.ts): the reader picks the category and the
 * country, and the bulletin alert is on, with no second email to confirm.
 *
 * What the link proves is the inbox, so it holds four rules, all checked in the transaction that turns the alert on:
 * its own signature and 30 days; one use; the address still holds a confirmed case alert it hasn't stopped (the email
 * only ever went to one); and only the lines a PERM leads to. Reading it changes nothing, since a mail gateway opens
 * the links it carries.
 */
import { v } from "convex/values";

import type { Doc } from "./_generated/dataModel";
import { internalMutation, internalQuery, type QueryCtx } from "./_generated/server";
import { bulletinDateProblem } from "./lib/bulletinDate";
import { BULLETIN_DATE_OPEN } from "./lib/bulletinDateOpen";
import { bulletinOneTapOpen } from "./lib/bulletinStartLink";
import { turnOnLine } from "./lib/bulletinTurnOn";
import { readExpiringToken } from "./lib/expiringToken";
import { easternDay } from "./lib/time";

/** The bulletin's employment lines a certified PERM leads to. */
export const PERM_LINES = ["EB2", "EB3", "EW3"] as const;
const COUNTRIES = ["worldwide", "china", "india", "mexico", "philippines"] as const;
/** Case alerts one address's rows are read from. */
const MAX_ROWS = 200;

const lineCategory = v.union(...PERM_LINES.map((c) => v.literal(c)));
const lineCountry = v.union(...COUNTRIES.map((c) => v.literal(c)));

type Opened = { kind: "ok"; email: string; expiresAt: number; row: Doc<"caseStatusAlerts"> } | { kind: "used" } | { kind: "bad" };

async function open(ctx: QueryCtx, token: string): Promise<Opened> {
  if (!bulletinOneTapOpen()) return { kind: "bad" };
  const secret = process.env.UNSUBSCRIBE_SECRET;
  if (!secret) throw new Error("UNSUBSCRIBE_SECRET is not configured");
  const link = await readExpiringToken(token, secret, "bulletin-start", Date.now());
  if (!link) return { kind: "bad" };
  const rows = await ctx.db
    .query("caseStatusAlerts")
    .withIndex("by_email", (q) => q.eq("email", link.email))
    .take(MAX_ROWS);
  if (rows.some((r) => r.bulletinLinksUsed?.includes(link.expiresAt))) return { kind: "used" };
  const row = rows.find((r) => r.confirmedAt !== undefined && r.unsubscribedAt === undefined);
  return row ? { kind: "ok", ...link, row } : { kind: "bad" };
}

const verdict = v.union(v.literal("ok"), v.literal("used"), v.literal("bad"));

/** What the link opens: whose alert it would turn on, or why it can't. Reads only. */
export const read = internalQuery({
  args: { token: v.string() },
  returns: v.object({ kind: verdict, email: v.optional(v.string()) }),
  handler: async (ctx, { token }) => {
    const o = await open(ctx, token);
    return o.kind === "ok" ? { kind: o.kind, email: o.email } : { kind: o.kind };
  },
});

/** Turn the alert on, and spend the link. */
export const start = internalMutation({
  args: { token: v.string(), category: lineCategory, country: lineCountry, priorityDate: v.optional(v.string()) },
  returns: v.object({ kind: v.union(verdict, v.literal("date")), message: v.optional(v.string()) }),
  handler: async (ctx, { token, category, country, priorityDate }) => {
    const o = await open(ctx, token);
    if (o.kind !== "ok") return { kind: o.kind };
    const own = BULLETIN_DATE_OPEN ? priorityDate : undefined;
    const problem = own !== undefined ? bulletinDateProblem(own, easternDay()) : null;
    // A typing error doesn't spend the link.
    if (problem) return { kind: "date" as const, message: problem };
    await ctx.db.patch(o.row._id, { bulletinLinksUsed: [...(o.row.bulletinLinksUsed ?? []), o.expiresAt] });
    await turnOnLine(ctx, o.email, { category, country }, "certified-email", Date.now(), own);
    return { kind: "ok" as const };
  },
});
