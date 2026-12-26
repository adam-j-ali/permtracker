import { v, type Infer } from "convex/values";

import { internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import { internalAction, internalMutation, internalQuery, mutation, query } from "./_generated/server";
import { getSecurityAlertEmail, requireAdmin } from "./lib/admin";
import {
  EXTRA_FIELD_KEYS,
  PETITION_FIELD_KEYS,
  petitionRefused,
  POST_SLUG,
  extrasRefused,
  ownerDigest,
  postName,
  postSlug,
  REPORT_FIELD_KEYS,
  validateReport,
} from "./lib/consularReport";
import { getResend } from "./lib/email";
import { recordError } from "./lib/errorRecording";
import { SITE_URL } from "./lib/links";
import { createLogger } from "./lib/logging";
import { sendOwnerMail } from "./lib/ownerMail";
import { query as mirrorQuery } from "./lib/publicMirror";
import { checkRateLimit, recordRateLimitAttempt } from "./lib/rateLimit";
import { MS_PER_DAY, MS_PER_HOUR } from "./lib/time";

/**
 * Consulate reports: what happened at a consulate's visa interview or drop box, from the people who went.
 * Rules and field lists: `convex/lib/consularReport.ts`. Modelled on the community timelines
 * (convex/communityTimelines.ts) and held to the same public-endpoint checklist (the routes are in
 * convex/http.ts):
 *
 * - every write is an internal mutation behind an HTTP action that narrows the body, caps its length and
 *   hashes the address and the edit key;
 * - cheap shape checks run before anything is read or charged;
 * - every limit is READ before any is charged, and charged only once all have passed, so a refused request
 *   leaves no trace on the address's count or the day's budget (CLAUDE.md, "A refusal must not leave the
 *   trace of a success");
 * - the per-address limit raises the cost of naive abuse, and the global daily budget bounds the table
 *   whatever addresses rotate, charged before the insert;
 * - GET never mutates. Every figure is the server's summary (scripts/lib_reported_summary.py report_view, from
 *   the internal export), held to the three-report floor there; nothing here counts.
 *
 * No field is free text, and there's no name or case number, so nothing a stranger types reaches a page
 * except a date, a month or a choice from a fixed list.
 */

/** Twenty saves an hour from one address, edits included (the timelines' figure). */
export const PER_IP = { limit: 20, windowMs: MS_PER_HOUR };
/** Five hundred new reports a day across everyone: the cap on the table's growth, well inside SCAN_CAP. */
export const GLOBAL_BUDGET = { limit: 500, windowMs: MS_PER_DAY };
/** At most three reports for one consulate from one connection while its hash is kept (a household, not a flood). */
export const PER_POST_PER_IP = 3;
/** How long a report keeps its address hash; `clearIpHashes` removes it after this. */
export const IP_HASH_KEEP_MS = MS_PER_DAY;
/** Reports the export to the server reads, newest first: the figures cover the newest this many. */
const SCAN_CAP = 5_000;
/** Address hashes one clearing run removes; a longer backlog reschedules itself. */
const CLEAR_BATCH = 500;
/** Reports the admin list shows, newest first. */
const ADMIN_ROWS = 100;
/**
 * Rows each of the two post-name reads takes. State lists about 230 posts, and older spellings add a few more
 * over the years, so this is far above the real count: it only keeps a malformed table from turning every
 * report into a long read.
 */
const POST_NAMES_READ = 5_000;

/**
 * Whether a report's consulate is one the site lists: a post State's scheduling tool or either issuance table names,
 * slugged as its page is (`postName`, `postSlug`). Looser than the pages' own list, which counts only the newest
 * update and the last year's issuances: it refuses an invented slug and never a real page. Null when a read hit
 * its cap without finding the slug, so the list may be cut. A failed read throws: the route lets the report
 * through and records it, because reports post at once and are moderated after.
 */
export async function consulateListed(slug: string): Promise<boolean | null> {
  const [scheduling = [], issuances = [], work = []] = await mirrorQuery([
    { sql: `SELECT DISTINCT post_key, post FROM iv_scheduling LIMIT ${POST_NAMES_READ}` },
    { sql: `SELECT DISTINCT group_key, key FROM visa_issuances WHERE dim = 'post' LIMIT ${POST_NAMES_READ}` },
    // The consulates with work, student and visitor visas alone (Hyderabad): the newest 12 months, as their pages read it.
    {
      sql: `SELECT DISTINCT post_key, post FROM niv_issuances WHERE month >= strftime('%Y-%m', (SELECT max(month) FROM niv_issuances) || '-01', '-11 months') LIMIT ${POST_NAMES_READ}`,
    },
  ]);
  const text = (x: unknown) => (typeof x === "string" && x.length > 0 ? x : null);
  const slugs = new Set<string>();
  for (const r of scheduling) slugs.add(postSlug(postName(String(r.post_key), null, text(r.post))));
  for (const r of issuances) slugs.add(postSlug(postName(String(r.group_key), text(r.key), null)));
  for (const r of work) slugs.add(postSlug(postName(String(r.post_key), text(r.post), null)));
  if (slugs.has(slug)) return true;
  return [scheduling, issuances, work].some((list) => list.length >= POST_NAMES_READ) ? null : false;
}

const HEX64 = /^[0-9a-f]{64}$/;

/**
 * Whether reports may carry the extras yet (an open slot seen, an expedite request: EXTRA_FIELD_KEYS in
 * lib/consularReport.ts). Closed until the Privacy Policy names them: the switch is the Convex env var
 * CONSULAR_REPORT_EXTRAS_OPEN, set with `npx convex env set CONSULAR_REPORT_EXTRAS_OPEN on`; anything but "on" is off.
 * While off, a save that carries one is refused, a person's own report comes back without them, and the export to the
 * figures leaves them out.
 */
export function consularExtrasOpen(): boolean {
  return process.env.CONSULAR_REPORT_EXTRAS_OPEN === "on";
}

/** Whether a K-1 report may carry its I-129F's days (PETITION_FIELD_KEYS): K1_PETITION_DATES_OPEN, off but for "on". */
export function k1PetitionOpen(): boolean {
  return process.env.K1_PETITION_DATES_OPEN === "on";
}

/** For the consulate pages: whether the form offers a K-1 its I-129F's days. False until the switch is on. */
export const petitionOpen = query({
  args: {},
  returns: v.boolean(),
  handler: async () => k1PetitionOpen(),
});

/** For the consulate pages: whether the form offers the extras. False until the switch is on. */
export const extrasOpen = query({
  args: {},
  returns: v.boolean(),
  handler: async () => consularExtrasOpen(),
});

const optionalText = v.optional(v.union(v.string(), v.null()));
const reportInput = v.object({
  category: optionalText,
  mode: optionalText,
  nvcCompleteMonth: optionalText,
  scheduledOn: optionalText,
  interviewOn: optionalText,
  outcome: optionalText,
  refusalGround: optionalText,
  approvedOn: optionalText,
  resolvedOn: optionalText,
  slipColor: optionalText,
  askedToEmailDocs: optionalText,
  line: optionalText,
  holdReason: optionalText,
  cancelledBy: optionalText,
  slotSeenOn: optionalText,
  expediteAskedOn: optionalText,
  expediteAnswer: optionalText,
  petitionFiledOn: optionalText,
  petitionApprovedOn: optionalText,
});

/** The wire shape of a submission, for the HTTP layer that builds one. */
export type ReportWire = Infer<typeof reportInput>;

const saveResult = v.object({
  ok: v.boolean(),
  message: v.string(),
  throttled: v.optional(v.boolean()),
});

export const save = internalMutation({
  args: {
    post: v.string(),
    editKeyHash: v.string(),
    ipHash: v.string(),
    input: reportInput,
    unchecked: v.optional(v.boolean()),
  },
  returns: saveResult,
  handler: async (ctx, a) => {
    // Cheap shape checks first, before anything is read, charged or written.
    if (!HEX64.test(a.editKeyHash) || !HEX64.test(a.ipHash)) return { ok: false, message: "Malformed request." };
    const closed = extrasRefused(a.input, consularExtrasOpen()) ?? petitionRefused(a.input, k1PetitionOpen());
    if (closed) return { ok: false, message: closed };
    const checked = validateReport({ ...a.input, post: a.post });
    if (!checked.ok) return { ok: false, message: checked.message };
    const fields = checked.value;

    const now = Date.now();
    const existing = await ctx.db
      .query("consularReports")
      .withIndex("by_post_key", (q) => q.eq("post", fields.post).eq("editKeyHash", a.editKeyHash))
      .first();

    // Every limit is read before any is charged.
    if (!existing) {
      const mine = await ctx.db
        .query("consularReports")
        .withIndex("by_post_ip", (q) => q.eq("post", fields.post).eq("ipHash", a.ipHash))
        .take(PER_POST_PER_IP);
      if (mine.length >= PER_POST_PER_IP) {
        return {
          ok: false,
          throttled: true,
          message: `This connection has added ${PER_POST_PER_IP} reports for this consulate today, which is the most it can add. Try again tomorrow.`,
        };
      }
    }
    const perIp = await checkRateLimit(ctx, a.ipHash, "consular-report-save", PER_IP);
    if (!perIp.allowed) {
      return { ok: false, throttled: true, message: "That's enough saves for one hour. Try again later." };
    }
    if (!existing) {
      const budget = await checkRateLimit(ctx, "all", "consular-report-global", GLOBAL_BUDGET);
      if (!budget.allowed) {
        return { ok: false, throttled: true, message: "New reports are paused for today. Try again tomorrow." };
      }
    }

    // Every check passed: charge, then write.
    await recordRateLimitAttempt(ctx, a.ipHash, "consular-report-save");

    // Every field is written, the cleared ones too, so an edit that removes a date really removes it.
    // Patching a field to undefined deletes it, which is exactly what a cleared field means.
    const patch: Record<string, unknown> = { updatedAt: now };
    for (const k of REPORT_FIELD_KEYS) patch[k] = fields[k];

    if (existing) {
      await ctx.db.patch(existing._id, patch as Partial<Doc<"consularReports">>);
      return { ok: true, message: "Your report was updated." };
    }

    await recordRateLimitAttempt(ctx, "all", "consular-report-global");
    const present = Object.fromEntries(Object.entries(patch).filter(([, x]) => x !== undefined));
    await ctx.db.insert("consularReports", {
      ...(present as Partial<Doc<"consularReports">>),
      post: fields.post,
      category: fields.category,
      outcome: fields.outcome,
      editKeyHash: a.editKeyHash,
      ipHash: a.ipHash,
      ipHashUntil: now + IP_HASH_KEEP_MS,
      createdAt: now,
      updatedAt: now,
      ...(a.unchecked ? { unchecked: true } : {}),
    });
    return { ok: true, message: "Your report is saved. Thanks for adding it." };
  },
});

export const remove = internalMutation({
  args: { post: v.string(), editKeyHash: v.string() },
  returns: saveResult,
  handler: async (ctx, a) => {
    if (!POST_SLUG.test(a.post) || !HEX64.test(a.editKeyHash)) return { ok: false, message: "Malformed request." };
    const row = await ctx.db
      .query("consularReports")
      .withIndex("by_post_key", (q) => q.eq("post", a.post).eq("editKeyHash", a.editKeyHash))
      .first();
    if (!row) return { ok: false, message: "There's no report from this browser for this consulate." };
    await ctx.db.delete(row._id);
    return { ok: true, message: "Your report was removed." };
  },
});

/** The caller's own report, found by the edit key its browser holds: the fields only, never a hash. */
export const mine = internalQuery({
  args: { post: v.string(), editKeyHash: v.string() },
  returns: v.union(v.null(), reportInput),
  handler: async (ctx, a) => {
    if (!POST_SLUG.test(a.post) || !HEX64.test(a.editKeyHash)) return null;
    const row = await ctx.db
      .query("consularReports")
      .withIndex("by_post_key", (q) => q.eq("post", a.post).eq("editKeyHash", a.editKeyHash))
      .first();
    if (!row) return null;
    // While a switch is off, a report comes back without its fields, so the form never sends one back.
    const shut: ReadonlySet<string> = new Set([...(consularExtrasOpen() ? [] : EXTRA_FIELD_KEYS), ...(k1PetitionOpen() ? [] : PETITION_FIELD_KEYS)]);
    const out: Record<string, string> = {};
    for (const k of REPORT_FIELD_KEYS) if (row[k] !== undefined && !shut.has(k)) out[k] = row[k] as string;
    return out as Infer<typeof reportInput>;
  },
});

/** Clear the address hash from reports saved more than a day ago. Hourly (convex/crons.ts). */
export const clearIpHashes = internalMutation({
  args: {},
  returns: v.number(),
  handler: async (ctx) => {
    const now = Date.now();
    // gt(0) leaves out rows with no ipHashUntil, which sort first in the index.
    const due = await ctx.db
      .query("consularReports")
      .withIndex("by_ip_until", (q) => q.gt("ipHashUntil", 0).lt("ipHashUntil", now))
      .take(CLEAR_BATCH);
    for (const r of due) await ctx.db.patch(r._id, { ipHash: undefined, ipHashUntil: undefined });
    if (due.length === CLEAR_BATCH) await ctx.scheduler.runAfter(0, internal.consularReports.clearIpHashes, {});
    return due.length;
  },
});

/** Admin: take a report off every figure, from the CLI (`npx convex run`), as the timelines' hide does. */
/** The employment-based immigrant visa lines: the ones the merged list of reported cases follows. */
const EMPLOYMENT_LINES = new Set(["eb1", "eb2", "eb3", "ew", "eb4", "eb5"]);

/**
 * The shown employment-based reports' dates, for scripts/build_reported_cases.py (GET /reported-export, the server's
 * secret). Internal: post, line, dates and outcome only.
 */
export const exportForMerge = internalQuery({
  args: {},
  returns: v.array(
    v.object({
      id: v.string(),
      updatedAt: v.number(),
      post: v.string(),
      line: v.optional(v.string()),
      nvcCompleteMonth: v.optional(v.string()),
      scheduledOn: v.optional(v.string()),
      interviewOn: v.optional(v.string()),
      outcome: v.string(),
      approvedOn: v.optional(v.string()),
      resolvedOn: v.optional(v.string()),
    }),
  ),
  handler: async (ctx) => {
    const rows = await ctx.db.query("consularReports").order("desc").take(SCAN_CAP);
    return rows
      .filter((r) => !r.hidden && r.category === "employment" && (r.line === undefined || EMPLOYMENT_LINES.has(r.line)))
      .map((r) => ({
        id: r._id,
        updatedAt: r.updatedAt,
        post: r.post,
        line: r.line,
        nvcCompleteMonth: r.nvcCompleteMonth,
        scheduledOn: r.scheduledOn,
        interviewOn: r.interviewOn,
        outcome: r.outcome,
        approvedOn: r.approvedOn,
        resolvedOn: r.resolvedOn,
      }));
  },
});

/**
 * Every shown report, any kind of visa, for the reports' own figures on each consulate's page, which the server's
 * summary works out (scripts/lib_reported_summary.py report_view; GET /reported-export, the server's secret).
 * Internal: the post, the kind of visa, its choices and dates, and when it was last saved. Never a key or a hash.
 */
export const exportReports = internalQuery({
  args: {},
  returns: v.array(
    v.object({
      updatedAt: v.number(),
      post: v.string(),
      category: v.string(),
      outcome: v.string(),
      mode: v.optional(v.string()),
      line: v.optional(v.string()),
      nvcCompleteMonth: v.optional(v.string()),
      scheduledOn: v.optional(v.string()),
      interviewOn: v.optional(v.string()),
      approvedOn: v.optional(v.string()),
      resolvedOn: v.optional(v.string()),
      holdReason: v.optional(v.string()),
      cancelledBy: v.optional(v.string()),
      refusalGround: v.optional(v.string()),
      slipColor: v.optional(v.string()),
      askedToEmailDocs: v.optional(v.string()),
      slotSeenOn: v.optional(v.string()),
      expediteAskedOn: v.optional(v.string()),
      expediteAnswer: v.optional(v.string()),
      petitionFiledOn: v.optional(v.string()),
      petitionApprovedOn: v.optional(v.string()),
    }),
  ),
  handler: async (ctx) => {
    // NEWEST first, so past the cap the figures cover the newest SCAN_CAP reports, never the oldest.
    const rows = await ctx.db.query("consularReports").order("desc").take(SCAN_CAP);
    // The extras and the petition's days reach the figures only while their switches are on.
    const extras = consularExtrasOpen();
    const petition = k1PetitionOpen();
    return rows
      .filter((r) => !r.hidden)
      .map((r) => ({
        ...(extras ? { slotSeenOn: r.slotSeenOn, expediteAskedOn: r.expediteAskedOn, expediteAnswer: r.expediteAnswer } : {}),
        ...(petition ? { petitionFiledOn: r.petitionFiledOn, petitionApprovedOn: r.petitionApprovedOn } : {}),
        updatedAt: r.updatedAt,
        post: r.post,
        category: r.category,
        outcome: r.outcome,
        mode: r.mode,
        line: r.line,
        nvcCompleteMonth: r.nvcCompleteMonth,
        scheduledOn: r.scheduledOn,
        interviewOn: r.interviewOn,
        approvedOn: r.approvedOn,
        resolvedOn: r.resolvedOn,
        holdReason: r.holdReason,
        cancelledBy: r.cancelledBy,
        refusalGround: r.refusalGround,
        slipColor: r.slipColor,
        askedToEmailDocs: r.askedToEmailDocs,
      }));
  },
});

export const hide = internalMutation({
  args: { id: v.id("consularReports"), hidden: v.boolean() },
  returns: v.null(),
  handler: async (ctx, a) => {
    await ctx.db.patch(a.id, { hidden: a.hidden ? true : undefined });
    return null;
  },
});

/** Admin: delete a report outright, for a removal asked for by email (support@permtracker.app). */
export const deleteById = internalMutation({
  args: { id: v.id("consularReports") },
  returns: v.boolean(),
  handler: async (ctx, a) => {
    const row = await ctx.db.get(a.id);
    if (!row) return false;
    await ctx.db.delete(a.id);
    return true;
  },
});

/** The admin page's list: the newest reports with what they say, never a hash. */
export const listForAdmin = query({
  args: {},
  returns: v.array(
    v.object({
      id: v.id("consularReports"),
      post: v.string(),
      category: v.string(),
      outcome: v.string(),
      mode: v.union(v.string(), v.null()),
      nvcCompleteMonth: v.union(v.string(), v.null()),
      scheduledOn: v.union(v.string(), v.null()),
      interviewOn: v.union(v.string(), v.null()),
      refusalGround: v.union(v.string(), v.null()),
      approvedOn: v.union(v.string(), v.null()),
      resolvedOn: v.union(v.string(), v.null()),
      slipColor: v.union(v.string(), v.null()),
      askedToEmailDocs: v.union(v.string(), v.null()),
      line: v.union(v.string(), v.null()),
      holdReason: v.union(v.string(), v.null()),
      cancelledBy: v.union(v.string(), v.null()),
      slotSeenOn: v.union(v.string(), v.null()),
      expediteAskedOn: v.union(v.string(), v.null()),
      expediteAnswer: v.union(v.string(), v.null()),
      petitionFiledOn: v.union(v.string(), v.null()),
      petitionApprovedOn: v.union(v.string(), v.null()),
      createdAt: v.number(),
      updatedAt: v.number(),
      hidden: v.boolean(),
      unchecked: v.boolean(),
    }),
  ),
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const got = await ctx.db.query("consularReports").order("desc").take(ADMIN_ROWS);
    return got.map((r) => ({
      id: r._id,
      post: r.post,
      category: r.category,
      outcome: r.outcome,
      mode: r.mode ?? null,
      nvcCompleteMonth: r.nvcCompleteMonth ?? null,
      scheduledOn: r.scheduledOn ?? null,
      interviewOn: r.interviewOn ?? null,
      refusalGround: r.refusalGround ?? null,
      approvedOn: r.approvedOn ?? null,
      resolvedOn: r.resolvedOn ?? null,
      slipColor: r.slipColor ?? null,
      askedToEmailDocs: r.askedToEmailDocs ?? null,
      line: r.line ?? null,
      holdReason: r.holdReason ?? null,
      cancelledBy: r.cancelledBy ?? null,
      slotSeenOn: r.slotSeenOn ?? null,
      expediteAskedOn: r.expediteAskedOn ?? null,
      expediteAnswer: r.expediteAnswer ?? null,
      petitionFiledOn: r.petitionFiledOn ?? null,
      petitionApprovedOn: r.petitionApprovedOn ?? null,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
      hidden: r.hidden === true,
      unchecked: r.unchecked === true,
    }));
  },
});

/** The admin page's Delete button: the report is gone for good, from every figure and from this list. */
export const deleteForAdmin = mutation({
  args: { id: v.id("consularReports") },
  returns: v.boolean(),
  handler: async (ctx, a) => {
    await requireAdmin(ctx);
    const row = await ctx.db.get(a.id);
    if (!row) return false;
    await ctx.db.delete(a.id);
    return true;
  },
});

/** The admin page's Hide and Show buttons. */
export const setHiddenForAdmin = mutation({
  args: { id: v.id("consularReports"), hidden: v.boolean() },
  returns: v.null(),
  handler: async (ctx, a) => {
    await requireAdmin(ctx);
    await ctx.db.patch(a.id, { hidden: a.hidden ? true : undefined });
    return null;
  },
});

// ============================================================================
// The owner's daily email
// ============================================================================

const log = createLogger("consularReports");

/** Read past the day's new-report budget and the edits on top, so the email's count is right. */
const CHANGED_READ = 1_000;

/** Every report saved or edited after `since`, newest change first. */
export const changedSince = internalQuery({
  args: { since: v.number() },
  returns: v.object({
    rows: v.array(
      v.object({
        post: v.string(),
        category: v.string(),
        outcome: v.string(),
        refusalGround: v.union(v.string(), v.null()),
        interviewOn: v.union(v.string(), v.null()),
        line: v.union(v.string(), v.null()),
        holdReason: v.union(v.string(), v.null()),
        cancelledBy: v.union(v.string(), v.null()),
        createdAt: v.number(),
        updatedAt: v.number(),
        hidden: v.boolean(),
      }),
    ),
    more: v.boolean(),
  }),
  handler: async (ctx, a) => {
    const got = await ctx.db
      .query("consularReports")
      .withIndex("by_updated", (q) => q.gt("updatedAt", a.since))
      .order("desc")
      .take(CHANGED_READ + 1);
    return {
      rows: got.slice(0, CHANGED_READ).map((r) => ({
        post: r.post,
        category: r.category,
        outcome: r.outcome,
        refusalGround: r.refusalGround ?? null,
        interviewOn: r.interviewOn ?? null,
        line: r.line ?? null,
        holdReason: r.holdReason ?? null,
        cancelledBy: r.cancelledBy ?? null,
        createdAt: r.createdAt,
        updatedAt: r.updatedAt,
        hidden: r.hidden === true,
      })),
      more: got.length > CHANGED_READ,
    };
  },
});

/**
 * Once a day (crons.ts), the owner hears about the reports saved or edited in the last 24 hours, with a
 * link to hide or delete each one; nothing is sent on a day with none. Reports post at once and are
 * taken down after, never held for approval (owner, Nov 5 2026). `sendOwnerMail` carries it through the
 * Cloudflare mail Worker, so it spends none of Resend's 100 a day unless the Worker fails.
 */
export const emailOwnerDaily = internalAction({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const to = getSecurityAlertEmail();
    if (!to) {
      log.warn("no owner address configured; the consulate reports email wasn't sent", {});
      return null;
    }
    try {
      const since = Date.now() - MS_PER_DAY;
      const changed = await ctx.runQuery(internal.consularReports.changedSince, { since });
      const digest = ownerDigest(changed.rows, since, SITE_URL, changed.more);
      if (!digest) return null;
      const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
      const html = digest.text
        .split("\n")
        .map((l) => (l ? `<p>${esc(l)}</p>` : ""))
        .join("");
      const result = await sendOwnerMail(ctx, "consular-reports", getResend(), { to, subject: digest.subject, html, text: digest.text });
      if (result.error) {
        await recordError(ctx, "action", "consularReports.emailOwnerDaily", new Error(`owner email failed: ${JSON.stringify(result.error)}`));
      }
    } catch (error) {
      await recordError(ctx, "action", "consularReports.emailOwnerDaily", error);
    }
    return null;
  },
});
