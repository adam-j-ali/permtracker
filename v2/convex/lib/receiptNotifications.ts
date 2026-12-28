/**
 * The signed-in app's notifications list hears what the receipt alerts and block follows email: a watched receipt's
 * new status (convex/uscisAlerts.ts recordResults) and a followed block's news (convex/blockAlerts.ts recordTold).
 * The email stays the alert's own (`emailSent` is false here); this adds the same news to the bell for the account
 * whose address it went to.
 *
 * Only an account that proved the address gets it, the rule emailPrefs.mine keeps: an account whose code was never
 * entered may hold someone else's address, and what's watched there is theirs. A receipt's notice goes only for a
 * receipt saved on one of the account's cases, names the form and the case and never the number, and links the case:
 * a stop deletes the watched number (the Privacy Policy), and a notice must not keep it. A block's notice links the
 * case with a receipt in the block when there is one.
 *
 * On only while the Privacy Policy names it (ALERT_NEWS_IN_APP): its receipt alerts part's "Why:" line and its email
 * alerts list say so (since Nov 29 2026; held by src/lib/__tests__/policy-covers-switches.test.ts).
 */
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { getUserByEmail, isEmailVerified } from "./auth";
import { RECEIPT_NEWS_VERSION, needsConsent } from "./policyConsent";
import { caseInSentence, givenNameOf } from "./caseLabel";
import { titleForCase } from "./caseNameInTitles";
import { receiptsOfCase } from "./caseReceipts";
import { readUserCases } from "./userCases";
import { isFinalStatus, isIntentNotice } from "./uscisWatch";

/** The cases one notice looks through for the receipt it's about: a firm's caseload, bounded. */
const CASES_SCANNED = 200;

/**
 * Whether receipt and block news reach the app's notifications. Read where a notice is scheduled and where it's made
 * (convex/uscisAlerts.ts, convex/blockAlerts.ts, convex/caseReceipts.ts). It and the policy's lines change together.
 */
export const ALERT_NEWS_IN_APP = true;

async function provedAccount(ctx: MutationCtx, email: string): Promise<Doc<"users"> | null> {
  const user = await getUserByEmail(ctx, email);
  if (!user || user.deletedAt) return null;
  // A new use of what the alert already holds applies to an account only once it has accepted the policy that names
  // it (the Privacy Policy, section 19): an account opened since then holds that version from sign-up.
  if (needsConsent(user.policyAcceptedVersion, RECEIPT_NEWS_VERSION)) return null;
  return (await isEmailVerified(ctx, user._id)) ? user : null;
}

/** The account's first live case holding a receipt that `match` accepts, with that receipt's form. */
async function caseHolding(
  ctx: MutationCtx,
  userId: Id<"users">,
  match: (receipt: string) => boolean,
): Promise<{ c: Doc<"cases">; form: string } | undefined> {
  const { cases } = await readUserCases(ctx, userId, CASES_SCANNED);
  for (const c of cases) {
    const hit = receiptsOfCase(c).find((r) => match(r.receipt));
    if (hit) return { c, form: hit.form };
  }
  return undefined;
}

async function insert(
  ctx: MutationCtx,
  n: { userId: Id<"users">; caseId?: Id<"cases">; type: "status_change" | "system"; title: string; message: string; high: boolean },
): Promise<Id<"notifications">> {
  const now = Date.now();
  return await ctx.db.insert("notifications", {
    userId: n.userId,
    ...(n.caseId ? { caseId: n.caseId } : {}),
    type: n.type,
    title: n.title,
    message: n.message,
    priority: n.high ? "high" : "normal",
    isRead: false,
    emailSent: false,
    createdAt: now,
    updatedAt: now,
  });
}

/**
 * A watched receipt's new status, in the bell of the account behind `email`, for a receipt on one of its cases. Null
 * when no proved account holds it on a case.
 */
export async function notifyReceiptChange(
  ctx: MutationCtx,
  args: { email: string; receipt: string; status: string; group: string; form?: string | null },
): Promise<Id<"notifications"> | null> {
  const user = await provedAccount(ctx, args.email);
  if (!user) return null;
  const held = await caseHolding(ctx, user._id, (r) => r === args.receipt);
  if (!held) return null;
  const form = args.form || held.form;
  return await insert(ctx, {
    userId: user._id,
    caseId: held.c._id,
    type: "status_change",
    title: titleForCase(`USCIS updated the ${form}`, held.c),
    message: `USCIS now shows “${args.status}” for the ${form} on ${givenNameOf(held.c).roadName ?? `the case for ${caseInSentence(held.c, "your case")}`}.`,
    high: isFinalStatus(args.group, args.status) || args.group === "rfe" || isIntentNotice(args.status),
  });
}

/** A followed block's news, in the bell of the account behind `email`. Null when no proved account holds it. */
export async function notifyBlockNews(
  ctx: MutationCtx,
  args: { email: string; block: string; title: string; message: string },
): Promise<Id<"notifications"> | null> {
  const user = await provedAccount(ctx, args.email);
  if (!user) return null;
  const caseId = (await caseHolding(ctx, user._id, (r) => r.startsWith(args.block)))?.c._id;
  return await insert(ctx, { userId: user._id, caseId, type: "system", title: args.title, message: args.message, high: false });
}
