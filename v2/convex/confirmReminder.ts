/**
 * The one reminder to confirm an alert, sent the day after a sign-up nobody confirmed (Privacy Policy, "Email Alerts
 * Without an Account"). A sign-up does nothing until its address is confirmed, and an unconfirmed one is deleted after
 * 30 days (convex/retention.ts), so without this a missed first email loses the alert.
 *
 * Once a day: every sign-up made the Eastern day before, still unconfirmed and never reminded, is stamped first and
 * then mailed, one email an address naming each thing it asked for with that kind's own confirm link. The stamp comes
 * before the send, so a run that dies midway never sends a second reminder; sendOrQueue keeps one a limit held back.
 *
 * @module convex/confirmReminder
 */
import { v } from "convex/values";

import { internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import { internalAction, internalMutation, type MutationCtx } from "./_generated/server";
import { BUDGETS, noteRefusal, windowFor } from "./lib/alertBudgets";
import { FROM_EMAIL, getResend, sendOrQueue } from "./lib/email";
import { renderOrTextOnly } from "./lib/emailRender";
import { recordError } from "./lib/errorRecording";
import { actionUrl } from "./lib/links";
import { checkRateLimit, recordRateLimitAttempt } from "./lib/rateLimit";
import { TEXT_LEGAL_LINE } from "./lib/textFooter";
import { easternDay, MS_PER_DAY } from "./lib/time";
import { makeUnsubscribeToken } from "./lib/unsubscribeToken";
import { CONFIRM_ROUTES, SIGNUP_WORDS } from "./lib/waitingSignups";

/** Sign-ups read a table a run. Far past a day's worth; the rest of a flood goes without a reminder. */
const PER_TABLE = 400;
/** Things one email names; the click confirms every one of a kind whether it's named or not. */
const NAMED = 6;

/** Each kind of alert: its confirm link's address and the purpose that link is signed for. */
export const REMINDER_KINDS = {
  case: CONFIRM_ROUTES.case,
  receipt: CONFIRM_ROUTES.uscis,
  queue: CONFIRM_ROUTES.queue,
  bulletin: CONFIRM_ROUTES.bulletin,
  employer: CONFIRM_ROUTES.employer,
  block: CONFIRM_ROUTES.block,
  month: CONFIRM_ROUTES.month,
  posted: CONFIRM_ROUTES.posted,
  policy: CONFIRM_ROUTES.policy,
  digest: CONFIRM_ROUTES.newsletter,
} as const;
export type ReminderKind = keyof typeof REMINDER_KINDS;

const kindValidator = v.union(
  v.literal("case"), v.literal("receipt"), v.literal("queue"), v.literal("bulletin"), v.literal("employer"),
  v.literal("block"), v.literal("month"), v.literal("posted"), v.literal("policy"), v.literal("digest"),
);
const reminderValidator = v.object({
  email: v.string(),
  asked: v.array(v.object({ kind: kindValidator, what: v.array(v.string()) })),
  /** The lists ticked beside an alert, which that alert's own click confirms too. */
  also: v.array(v.string()),
});

/** The kinds whose confirm click also confirms a news list ticked beside them (convex/http.ts). */
const CONFIRMS_LISTS: ReadonlySet<ReminderKind> = new Set<ReminderKind>(["case", "receipt", "queue", "bulletin", "employer"]);

/** The lists an address ticked and hasn't confirmed, in words: the reminder names them, as the first email did. */
async function stagedLists(ctx: MutationCtx, email: string): Promise<string[]> {
  const waiting = async (table: "newsSubscribers" | "newsletterSubscribers") => {
    const row = await ctx.db.query(table).withIndex("by_email", (q) => q.eq("email", email)).first();
    return row !== null && row.confirmedAt === undefined && row.unsubscribedAt === undefined;
  };
  return [
    ...((await waiting("newsletterSubscribers")) ? ["the weekly digest"] : []),
    ...((await waiting("newsSubscribers")) ? ["occasional product news"] : []),
  ];
}

/** Yesterday's unconfirmed sign-ups of every kind, stamped as reminded and grouped by address. */
export const claimDue = internalMutation({
  args: { now: v.optional(v.number()) },
  returns: v.array(reminderValidator),
  handler: async (ctx, args) => {
    const now = args.now ?? Date.now();
    const yesterday = easternDay(now - MS_PER_DAY);
    const byEmail = new Map<string, Map<ReminderKind, string[]>>();

    // Two days back covers yesterday whatever the clocks did; the Eastern day of each row decides.
    const since = now - 2 * MS_PER_DAY;
    const claim = async <Row extends Claimable>(kind: ReminderKind, rows: Row[], what: (r: Row) => string) => {
      for (const row of rows) {
        if (row.unsubscribedAt !== undefined || row.confirmRemindedAt !== undefined) continue;
        if (easternDay(row.createdAt) !== yesterday) continue;
        await ctx.db.patch(row._id, { confirmRemindedAt: now });
        const kinds = byEmail.get(row.email) ?? new Map<ReminderKind, string[]>();
        kinds.set(kind, [...(kinds.get(kind) ?? []), what(row)]);
        byEmail.set(row.email, kinds);
      }
    };

    // Case alerts are indexed by when they were made, confirmed or not.
    const cases = await ctx.db
      .query("caseStatusAlerts")
      .withIndex("by_created", (q) => q.gte("createdAt", since))
      .take(PER_TABLE * 4);
    await claim("case", cases.filter((r) => r.confirmedAt === undefined), SIGNUP_WORDS.case);
    // A receipt number is never written out here: the first email named it to the same address.
    await claim("receipt", await unconfirmed(ctx, "uscisWatches", since), () => "Changes to your USCIS receipt");
    await claim("queue", await unconfirmed(ctx, "dolQueueAlerts", since), SIGNUP_WORDS.queue);
    await claim("bulletin", await unconfirmed(ctx, "bulletinAlerts", since), SIGNUP_WORDS.bulletin);
    await claim("employer", await unconfirmed(ctx, "employerAlerts", since), SIGNUP_WORDS.employer);
    await claim("block", await unconfirmed(ctx, "blockAlerts", since), SIGNUP_WORDS.block);
    await claim("month", await unconfirmed(ctx, "monthAlerts", since), SIGNUP_WORDS.month);
    await claim("posted", await unconfirmed(ctx, "postedAlerts", since), SIGNUP_WORDS.posted);
    await claim("policy", await unconfirmed(ctx, "policyAlerts", since), SIGNUP_WORDS.policy);
    // A digest ticked beside another alert is confirmed by that alert's own link, which names it.
    await claim(
      "digest",
      (await unconfirmed(ctx, "newsletterSubscribers", since)).filter((r) => r.lastConfirmationSentAt !== undefined),
      () => SIGNUP_WORDS.newsletter,
    );

    const due: { email: string; asked: { kind: ReminderKind; what: string[] }[]; also: string[] }[] = [];
    for (const [email, kinds] of byEmail) {
      const asked = [...kinds].map(([kind, what]) => ({ kind, what: [...new Set(what)] }));
      due.push({ email, asked, also: asked.some((a) => CONFIRMS_LISTS.has(a.kind)) ? await stagedLists(ctx, email) : [] });
    }
    return due;
  },
});

interface Claimable {
  _id: Parameters<MutationCtx["db"]["patch"]>[0];
  email: string;
  createdAt: number;
  unsubscribedAt?: number;
  confirmRemindedAt?: number;
}

type AlertTable =
  | "uscisWatches" | "dolQueueAlerts" | "bulletinAlerts" | "employerAlerts" | "blockAlerts"
  | "monthAlerts" | "postedAlerts" | "policyAlerts" | "newsletterSubscribers";

/** A table's sign-ups since `since` that nobody has confirmed. */
async function unconfirmed<T extends AlertTable>(ctx: MutationCtx, table: T, since: number): Promise<Doc<T>[]> {
  // Every table here has the same index over the same two fields; the type can't see that through a union, so the read
  // is written once against one of them.
  const rows = await ctx.db
    .query(table as "bulletinAlerts")
    .withIndex("by_confirmed_created", (q) => q.eq("confirmedAt", undefined).gte("createdAt", since))
    .take(PER_TABLE);
  return rows as unknown as Doc<T>[];
}

/** One unit of the day's reminder pool, or none: charged before the send it pays for. */
export const claimBudget = internalMutation({
  args: {},
  returns: v.boolean(),
  handler: async (ctx) => {
    const state = await checkRateLimit(ctx, "all", BUDGETS.confirmReminder.key, windowFor("confirmReminder"));
    if (!state.allowed) {
      await noteRefusal(ctx, "confirmReminder", 1);
      return false;
    }
    await recordRateLimitAttempt(ctx, "all", BUDGETS.confirmReminder.key);
    return true;
  },
});

/** The daily run: claim, then one email an address. */
export const run = internalAction({
  args: {},
  returns: v.object({ sent: v.number(), failed: v.number() }),
  handler: async (ctx): Promise<{ sent: number; failed: number }> => {
    const due = await ctx.runMutation(internal.confirmReminder.claimDue, {});
    let sent = 0;
    let failed = 0;
    for (const { email, asked, also } of due) {
      try {
        const secret = process.env.UNSUBSCRIBE_SECRET;
        if (!secret) throw new Error("UNSUBSCRIBE_SECRET is not configured");
        const items: { what: string[]; confirmUrl: string }[] = [];
        for (const { kind, what } of asked) {
          const { path, purpose } = REMINDER_KINDS[kind];
          items.push({ what, confirmUrl: actionUrl(path, await makeUnsubscribeToken(email, secret, purpose)) });
        }
        if (!(await ctx.runMutation(internal.confirmReminder.claimBudget, {}))) break;
        const { subject, text } = reminderEmail(items, also);
        const html = await renderOrTextOnly(ctx, "confirmReminder.run.render", async () => {
          const { ConfirmReminder } = await import("../src/emails/ConfirmReminder");
          return ConfirmReminder({ items: items.map((i) => ({ ...i, what: named(i.what) })), also });
        });
        const result = await sendOrQueue(
          ctx, "confirm-reminder", getResend(), { from: FROM_EMAIL, to: email, subject, html, text }, { priority: "public" },
        );
        if (result.error) throw new Error(`Resend: ${result.error.name}: ${result.error.message}`);
        sent += 1;
      } catch (error) {
        failed += 1;
        await recordError(ctx, "action", "confirmReminder.run", error);
      }
    }
    return { sent, failed };
  },
});

/** What a reminder names of one kind: the first few, then how many more its link confirms. */
export const named = (what: readonly string[]): string[] =>
  what.length > NAMED ? [...what.slice(0, NAMED), `and ${what.length - NAMED} more`] : [...what];

/** The reminder's subject and plain text (the HTML is src/emails/ConfirmReminder.tsx): one thing, one link under it. */
export function reminderEmail(
  items: readonly { what: readonly string[]; confirmUrl: string }[],
  also: readonly string[] = [],
): { subject: string; text: string } {
  const several = items.length > 1 || (items[0]?.what.length ?? 0) > 1;
  return {
    subject: several ? "Your PERM Tracker alerts aren't on yet" : "Your PERM Tracker alert isn't on yet",
    text: [
      several
        ? "Yesterday you asked PERM Tracker for these emails. They start once you confirm this address:"
        : "Yesterday you asked PERM Tracker for this email. It starts once you confirm this address:",
      "",
      ...items.flatMap(({ what, confirmUrl }) => [
        ...named(what),
        `Confirm: ${confirmUrl}`,
        "",
      ]),
      ...(also.length > 0 ? [`You also asked for ${also.join(" and ")}. Confirming an alert above confirms that too.`, ""] : []),
      "If you didn't ask for this, ignore it. This is the only reminder, and an address nobody confirms is deleted after 30 days.",
      "",
      "PERM Tracker",
      TEXT_LEGAL_LINE,
    ].join("\n"),
  };
}
