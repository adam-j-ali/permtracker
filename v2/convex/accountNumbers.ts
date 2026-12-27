/**
 * Every number an account keeps, in one list for Settings: the DOL case numbers, USCIS receipts and visa case numbers on
 * its saved cases, then the ones its address follows by email with no case behind them. Each says where it stands as the
 * account itself knows it (the case's live status, the receipt alert's last reading, the visa status last looked up) and
 * whether it's emailed. The site's own record of the rest is added by /api/account-numbers.
 *
 * Read a page at a time: a firm keeps thousands. The numbers come from one list of a case's fields
 * (convex/lib/roadNumbers.ts), and their emails are switched by the mutations that own them.
 *
 * @module
 */

import { ConvexError, v } from "convex/values";

import { caseNumberAlert, emailsCaseUpdates, type CaseMail } from "../src/lib/greenCard/caseMail";
import { api } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { mutation, query, type QueryCtx } from "./_generated/server";
import { openCaseRow } from "./casePushAlerts";
import { accountEmail, decidedOn, ownCase, watchesByReceipt, watchValidator } from "./caseReceipts";
import { disableForEmail } from "./emailPrefs";
import { getCurrentUserId, getCurrentUserIdOrNull, isEmailVerified } from "./lib/auth";
import { caseTitle, personThenJob } from "./lib/caseLabel";
import { filterBySearch, type SearchableCase } from "./lib/caseListHelpers";
import { CASE_RECEIPT_FIELDS } from "./lib/caseReceipts";
import { caseNameOf, heldCases, isOwnRow, manyCases, rowNameParts } from "./lib/caseWhose";
import { dolNumberKey } from "./lib/dolCaseNumber";
import { roadNameOf } from "./lib/road/caseRoadView";
import { accountNumbersOf, type AccountNumber } from "./lib/roadNumbers";
import { easternDay } from "./lib/time";
import { readUserCases } from "./lib/userCases";
import { watchableReceipt } from "./lib/uscisWatch";
import { visaKindValidator, visaStatusKeyValidator, visaStatusOpen } from "./lib/visaLooks";
import { watchedNumberOf } from "./lib/watchedNumber";
import { openReceiptRow } from "./uscisPushAlerts";

/** The most numbers one page holds, and the longest search read. */
const PER_PAGE_MAX = 100;
const SEARCH_MAX = 80;
/** The most DOL follows read for one address. */
const FOLLOWS_READ = 500;
/** A SHA-256 in hexadecimal: how a browser's push address is kept. */
const HASH_LENGTH = 64;

const receiptField = v.union(...CASE_RECEIPT_FIELDS.map((f) => v.literal(f.field)));

const rowValidator = v.object({
  key: v.string(),
  kind: v.union(v.literal("case"), v.literal("receipt"), v.literal("visa")),
  /** The form or the program, as people say it: "I-485", "Wage request", "LCA". */
  form: v.string(),
  number: v.string(),
  /** The case it's on; null for a number only followed by email. */
  caseId: v.union(v.id("cases"), v.null()),
  /** The case's name where the account holds more than one. */
  caseName: v.union(v.string(), v.null()),
  /** DOL's status, as the case's watch last read it: the one number a case watches. */
  live: v.union(v.object({ status: v.string(), since: v.union(v.string(), v.null()) }), v.null()),
  /** What the receipt's email alert last read. */
  watch: v.union(watchValidator, v.null()),
  /** The decision the case itself holds for a receipt. */
  decided: v.union(v.object({ grp: v.union(v.literal("approved"), v.literal("denied")), day: v.string() }), v.null()),
  /** A visa number's status, as the person last saw it on State's page. */
  visa: v.union(v.object({ status: visaStatusKeyValidator, kind: visaKindValidator, changedOn: v.string(), checkedOn: v.string() }), v.null()),
  /** Whether a change is emailed; "none" for a number no email can follow. */
  email: v.union(v.literal("on"), v.literal("pending"), v.literal("off"), v.literal("none")),
  /** What switches its email: the case's watch, the receipt's box on the case, or its own follow. */
  watched: v.boolean(),
  receiptField: v.union(receiptField, v.null()),
  followId: v.union(v.id("caseStatusAlerts"), v.null()),
  /** Whether the browser asking is notified; null for a number no notification can follow. */
  phone: v.union(v.boolean(), v.null()),
});

const listValidator = v.object({
  rows: v.array(rowValidator),
  page: v.number(),
  /** The numbers the search found, and all the account keeps. */
  found: v.number(),
  held: v.number(),
  /** The account has more cases than one read returns. */
  truncated: v.boolean(),
  /** The account has an address alerts can go to. */
  canWatch: v.boolean(),
  /** Its saved cases' DOL updates are emailed at all. */
  caseEmails: v.boolean(),
});

/** A number with what the search reads of its case. */
interface Entry extends SearchableCase {
  n: AccountNumber;
  c: Doc<"cases"> | null;
}

/** The person's own road first, then the open cases, then the closed ones; within each, the newest first. */
const placeOf = (c: Doc<"cases">): number => (c.ownRoad === true ? 0 : c.caseStatus === "closed" ? 2 : 1);

type Follow = CaseMail["follows"][number] & { id: Id<"caseStatusAlerts"> };

/** The address's live DOL follows. */
async function followsOf(ctx: QueryCtx, email: string | null): Promise<Follow[]> {
  if (!email) return [];
  const rows = await ctx.db
    .query("caseStatusAlerts")
    .withIndex("by_email", (q) => q.eq("email", email))
    .take(FOLLOWS_READ);
  return rows
    .filter((r) => r.unsubscribedAt === undefined && r.caseClosedAt === undefined)
    .map((r) => ({ id: r._id, caseNumber: r.caseNumber, confirmed: r.confirmedAt !== undefined, active: true }));
}

/** One spelling per number, a receipt's or DOL's, however it was typed. */
const numberKey = (n: string): string => watchableReceipt(n) ?? dolNumberKey(n);
const sameNumber = (a: string, b: string): boolean => numberKey(a) === numberKey(b);

/** The person's own case by the home's name for it ("Your H-1B"); null for an office's. */
const ownName = (c: Doc<"cases">, cases: readonly Doc<"cases">[]): string | null =>
  isOwnRow(c) || c.ownVisa === true ? caseNameOf(c, cases).title : null;

const entryOf = (n: AccountNumber, c: Doc<"cases"> | null, cases: readonly Doc<"cases">[]): Entry => ({
  n,
  c,
  employerName: c?.employerName ?? "",
  beneficiaryIdentifier: c?.beneficiaryIdentifier,
  positionTitle: c?.positionTitle,
  // The kind of number is searched as a name is, so "LCA" finds every LCA.
  roadName: [c ? (ownName(c, cases) ?? roadNameOf(c, "")) : "", n.label].join(" ").trim(),
  searchNumbers: n.value,
});

/** A case's heading: an office's by its employer, then its person. */
function nameOf(c: Doc<"cases">, cases: readonly Doc<"cases">[]): string {
  const own = ownName(c, cases);
  if (own) return own;
  const parts = { employerName: c.employerName, caseType: c.caseType, ...rowNameParts(c, cases) };
  return [caseTitle(parts), personThenJob(parts)[0]].filter(Boolean).join(", ");
}

/** Whether this browser is notified about a number; null where no notification can follow it. */
async function phoneOn(ctx: QueryCtx, n: AccountNumber, browser: string | null): Promise<boolean | null> {
  const receipt = n.kind === "receipt" ? watchableReceipt(n.value) : null;
  if (n.kind === "visa" || (n.kind === "receipt" && !receipt)) return null;
  if (!browser) return false;
  return (receipt ? await openReceiptRow(ctx, browser, receipt) : await openCaseRow(ctx, browser, n.value)) !== null;
}

export const list = query({
  args: {
    search: v.optional(v.string()),
    page: v.number(),
    perPage: v.number(),
    /** The hash of this browser's own push address, when it has one: which numbers it's notified about. */
    browser: v.optional(v.string()),
  },
  returns: v.union(listValidator, v.null()),
  handler: async (ctx, args) => {
    const userId = await getCurrentUserIdOrNull(ctx);
    if (userId === null) return null;
    const read = await readUserCases(ctx, userId);
    const cases = heldCases(read.cases).reverse().sort((a, b) => placeOf(a) - placeOf(b));
    const email = await accountEmail(ctx, userId);
    // Until the address is proved, what follows it belongs to whoever owns it.
    const proved = email !== null && (await isEmailVerified(ctx, userId)) ? email : null;
    const profile = await ctx.db
      .query("userProfiles")
      .withIndex("by_user_id", (q) => q.eq("userId", userId))
      .first();
    const follows = await followsOf(ctx, proved);
    const watches = await watchesByReceipt(ctx, email);

    const entries = cases.flatMap((c) => accountNumbersOf(c).map((n) => entryOf(n, c, cases)));
    const onCases = new Set(entries.map((e) => numberKey(e.n.value)));
    const followed: AccountNumber[] = [
      ...follows.map((f) => ({ label: "DOL case", value: f.caseNumber, kind: "case" as const, fields: [] })),
      ...(proved ? [...watches.keys()].map((receipt) => ({ label: "USCIS receipt", value: receipt, kind: "receipt" as const, fields: [] })) : []),
    ];
    entries.push(...followed.filter((n) => !onCases.has(numberKey(n.value))).map((n) => entryOf(n, null, cases)));

    const found = filterBySearch(entries, (args.search ?? "").slice(0, SEARCH_MAX));
    const perPage = Math.min(PER_PAGE_MAX, Math.max(1, Math.floor(args.perPage)));
    const page = Math.min(Math.max(1, Math.floor(args.page)), Math.max(1, Math.ceil(found.length / perPage)));
    const mail: CaseMail = { follows, statusEmails: emailsCaseUpdates(profile ?? {}) };
    const named = manyCases(cases);
    const browser = args.browser?.length === HASH_LENGTH ? args.browser : null;

    const rows: (typeof rowValidator.type)[] = [];
    for (const { n, c } of found.slice((page - 1) * perPage, page * perPage)) {
      const receipt = n.kind === "receipt" ? watchableReceipt(n.value) : null;
      const watch = (receipt && watches.get(receipt)) || null;
      const field = CASE_RECEIPT_FIELDS.find((f) => n.fields.includes(f.field))?.field ?? null;
      const watched = c !== null && n.kind === "case" && watchedNumberOf(c) === dolNumberKey(n.value);
      const visa =
        c && n.kind === "visa" && visaStatusOpen()
          ? await ctx.db
              .query("visaStatuses")
              .withIndex("by_case", (q) => q.eq("caseId", c._id))
              .first()
          : null;
      rows.push({
        key: `${c?._id ?? "followed"}:${n.value}`,
        kind: n.kind,
        form: n.form ?? n.label,
        number: receipt ?? n.value,
        caseId: c?._id ?? null,
        caseName: c && named ? nameOf(c, cases) : null,
        live: watched && c.liveStatus ? { status: c.liveStatus, since: c.liveStatusSeenAt ? easternDay(c.liveStatusSeenAt) : null } : null,
        watch,
        decided: c && field ? decidedOn(c, field) : null,
        visa: visa ? { status: visa.status, kind: visa.kind, changedOn: visa.changedOn, checkedOn: visa.checkedOn } : null,
        email: n.kind === "case" ? caseNumberAlert(c ?? {}, n.value, mail) : (watch?.state ?? (receipt && field ? "off" : "none")),
        watched,
        receiptField: field,
        followId: (n.kind === "case" && follows.find((f) => sameNumber(f.caseNumber, n.value))?.id) || null,
        phone: await phoneOn(ctx, n, browser),
      });
    }
    return {
      rows,
      page,
      found: found.length,
      held: entries.length,
      truncated: read.truncated,
      canWatch: email !== null,
      caseEmails: mail.statusEmails === true,
    };
  },
});

/**
 * Take a number out of the account: off its case, whichever boxes hold it, and off the emails its address follows,
 * unless another of the account's cases still holds it. The case and its dates stay.
 */
export const remove = mutation({
  args: { caseId: v.union(v.id("cases"), v.null()), number: v.string() },
  returns: v.null(),
  handler: async (ctx, args): Promise<null> => {
    const userId = await getCurrentUserId(ctx);
    const { cases } = await readUserCases(ctx, userId);
    const holds = (c: Doc<"cases">) => accountNumbersOf(c).find((n) => sameNumber(n.value, args.number));
    if (args.caseId) {
      const c = await ownCase(ctx, userId, args.caseId);
      const held = c ? holds(c) : undefined;
      if (!c || !held) throw new ConvexError("That number isn't on the case any more.");
      await ctx.runMutation(api.cases.update, { id: c._id, ...Object.fromEntries(held.fields.map((f) => [f, null])) });
    }
    if (cases.some((c) => c._id !== args.caseId && holds(c))) return null;

    const email = (await isEmailVerified(ctx, userId)) ? await accountEmail(ctx, userId) : null;
    if (!email) return null;
    for (const f of await followsOf(ctx, email)) {
      if (sameNumber(f.caseNumber, args.number)) await disableForEmail(ctx, email, "case", f.id);
    }
    const receipt = watchableReceipt(args.number);
    if (receipt && (await watchesByReceipt(ctx, email)).has(receipt)) await ctx.runMutation(api.caseReceipts.stop, { receipt });
    return null;
  },
});
