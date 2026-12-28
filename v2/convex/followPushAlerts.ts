import { v, type Infer } from "convex/values";

import { internalMutation, internalQuery, type MutationCtx, type QueryCtx } from "./_generated/server";
import type { Doc } from "./_generated/dataModel";
import { parseSubscription } from "./casePushAlerts";
import { MAX_FOLLOWS_PER_ADDRESS as MONTH_FOLLOWS, monthRefusalNow, monthUrl } from "./monthAlerts";
import { changesSince, MAX_FOLLOWS_PER_ADDRESS as POSTED_FOLLOWS, newestPosting } from "./postedAlerts";
import { PUSH_BUDGETS, PUSH_SUBSCRIBE_IP_LIMIT, pushWindowFor } from "./lib/alertBudgets";
import { SITE_URL } from "./lib/links";
import { monthTarget } from "./lib/monthAlerts";
import { cleanGroups, followsItem, policyNews } from "./lib/policyAlerts";
import { followTarget, followUrl, followWords, postedNews } from "./lib/postedAlerts";
import { checkAndRecordRateLimit } from "./lib/rateLimit";
import { ISO_MONTH_RE } from "./lib/months";
import { FOLLOW_PUSH_ON } from "../src/lib/alertChannels";

/**
 * A browser notification for the three follows that went by email only: a form's (or a consulate's) filing month being
 * reached (convex/monthAlerts.ts), a new USCIS posted processing time (convex/postedAlerts.ts) and a policy change
 * (convex/policyAlerts.ts). No email is involved: the browser's PushSubscription is the delivery address, as for a
 * DOL case (convex/casePushAlerts.ts, whose public-endpoint checklist this follows).
 *
 * One table for the three, keyed by `topic` and `target`. A month is told once and the row closes. The other two keep
 * going, told at most once a day each, through `told`: the newest posting's date, or the newest policy item's time.
 * The send is convex/alertPushSend.ts `sendForFollows`, scheduled where the email's is.
 *
 * Off until the Privacy Policy describes it (FOLLOW_PUSH_ON in src/lib/alertChannels.ts). Stop always works.
 */

const CLOSE_AFTER_FAILURES = 5;
/** Rows one send reads at a time. */
const PAGE = 200;
/** Policy items one notification reads, the email's own bound. */
const NEWS_READ = 300;

export const OFF_REPLY = "Browser notifications for this aren't available yet. Email follows work today.";

export const topicValidator = v.union(v.literal("month"), v.literal("posted"), v.literal("policy"));
export type FollowTopic = Infer<typeof topicValidator>;

/** How many follows one browser may hold of each, the email's own bounds; a policy follow is one row of kinds. */
const PER_BROWSER: Record<FollowTopic, number> = { month: MONTH_FOLLOWS, posted: POSTED_FOLLOWS, policy: 1 };
const ENDPOINT_READ = 4 * Math.max(...Object.values(PER_BROWSER));

const messageValidator = v.object({ title: v.string(), body: v.string(), tag: v.string(), url: v.string() });

const result = v.object({ ok: v.boolean(), message: v.string(), throttled: v.optional(v.boolean()) });

const openRows = (ctx: Pick<QueryCtx, "db">, endpointHash: string, topic: FollowTopic) =>
  ctx.db
    .query("followPushAlerts")
    .withIndex("by_endpoint", (q) => q.eq("endpointHash", endpointHash).eq("topic", topic))
    .take(ENDPOINT_READ);

/** What a subscribe asks to follow, checked: the row's key, where it starts, and what the browser hears. */
async function asked(
  ctx: Pick<MutationCtx, "db">,
  a: { topic: FollowTopic; form?: string; month?: string; office?: string; groups?: string },
): Promise<{ target: string; month?: string; told: string; said: string } | { refused: string }> {
  if (a.topic === "month") {
    const target = monthTarget(a.form ?? "");
    if (!target || !a.month || !ISO_MONTH_RE.test(a.month)) return { refused: "Pick what to follow and the month." };
    if (!target.open) return { refused: target.closed };
    const refused = await monthRefusalNow(ctx, a.form!, a.month);
    if (refused) return { refused };
    return { target: a.form!, month: a.month, told: "", said: `This browser will be notified once, when ${target.reaches(a.month)}.` };
  }
  if (a.topic === "posted") {
    const t = followTarget(a.form ?? "", a.office || undefined);
    if (!t) return { refused: "Pick a form, or a field office." };
    return {
      target: `${t.form}|${t.office ?? ""}`,
      told: await newestPosting(ctx),
      said: `This browser will be notified when USCIS posts a new time for ${followWords(t)}.`,
    };
  }
  const groups = cleanGroups((a.groups ?? "").split(","));
  if (!groups) return { refused: "Pick at least one kind of change." };
  const newest = await ctx.db.query("policyNews").withIndex("by_recorded").order("desc").first();
  return { target: groups.join(","), told: String(newest?.recordedAt ?? Date.now()), said: "This browser will be notified of new changes in the kinds you picked." };
}

export const subscribe = internalMutation({
  args: {
    topic: topicValidator,
    form: v.optional(v.string()),
    month: v.optional(v.string()),
    office: v.optional(v.string()),
    /** The policy kinds, comma separated. */
    groups: v.optional(v.string()),
    subscription: v.string(),
    endpointHash: v.string(),
    ipHash: v.string(),
  },
  returns: result,
  handler: async (ctx, a) => {
    if (!FOLLOW_PUSH_ON) return { ok: false, message: OFF_REPLY };
    if (!parseSubscription(a.subscription)) return { ok: false, message: "The browser didn't hand back a usable subscription." };
    if (a.endpointHash.length !== 64 || a.ipHash.length !== 64) return { ok: false, message: "Malformed request." };

    const perIp = await checkAndRecordRateLimit(ctx, a.ipHash, "follow-push-subscribe", PUSH_SUBSCRIBE_IP_LIMIT);
    if (!perIp.allowed) return { ok: false, throttled: true, message: "That's enough for one hour. Try again later." };

    const want = await asked(ctx, a);
    if ("refused" in want) return { ok: false, message: want.refused };

    const mine = await openRows(ctx, a.endpointHash, a.topic);
    // A month follow is one month a form, a policy follow one set of kinds: the new one replaces the old.
    const existing = mine.find((r) => a.topic === "policy" || r.target === want.target);
    if (existing && existing.closedAt === undefined && existing.target === want.target && existing.month === want.month) {
      return { ok: true, message: want.said };
    }
    if (!existing && mine.filter((r) => r.closedAt === undefined).length >= PER_BROWSER[a.topic]) {
      return { ok: false, message: `One browser can follow ${PER_BROWSER[a.topic]} of these. Stop one to add another.` };
    }

    // Charged last of the checks and before the write: a refusal leaves nothing behind.
    const budget = await checkAndRecordRateLimit(ctx, "all", PUSH_BUDGETS.followSubscribe.key, pushWindowFor("followSubscribe"));
    if (!budget.allowed) return { ok: false, throttled: true, message: "New browser alerts are paused for today. Try again tomorrow." };

    const fresh = {
      target: want.target,
      month: want.month,
      told: want.told,
      subscription: a.subscription,
      createdAt: Date.now(),
      failures: 0,
      lastSentDay: undefined,
      closedAt: undefined,
    };
    if (existing) await ctx.db.patch(existing._id, fresh);
    else await ctx.db.insert("followPushAlerts", { topic: a.topic, endpointHash: a.endpointHash, ...fresh });
    return { ok: true, message: want.said };
  },
});

/** Stop every follow of one topic this browser holds. */
export const stop = internalMutation({
  args: { topic: topicValidator, endpointHash: v.string() },
  returns: v.object({ ok: v.boolean(), message: v.string(), closed: v.number() }),
  handler: async (ctx, a) => {
    if (a.endpointHash.length !== 64) return { ok: false, message: "Malformed request.", closed: 0 };
    let closed = 0;
    const now = Date.now();
    for (const r of await openRows(ctx, a.endpointHash, a.topic)) {
      if (r.closedAt === undefined) {
        await ctx.db.patch(r._id, { closedAt: now });
        closed++;
      }
    }
    return { ok: true, message: closed > 0 ? "This browser won't be told about these any more." : "This browser wasn't following these.", closed };
  },
});

/** A row's news since it was last told: the place it moves to, and the notification (null: read past it). */
type News = { told: string; message: Infer<typeof messageValidator> | null };

async function newsFor(
  ctx: Pick<QueryCtx, "db">,
  row: Doc<"followPushAlerts">,
  reached: string | null,
  latest: readonly Doc<"policyNews">[],
): Promise<News | null> {
  if (row.topic === "month") {
    const target = monthTarget(row.target);
    if (!target?.open || !row.month || !reached) return null;
    return {
      told: reached,
      message: {
        title: target.subject(row.month),
        body: "This was the one notification for this follow. Tap for where it stands.",
        tag: `month-${row.target}-${row.month}`,
        url: monthUrl(row.target, row.month),
      },
    };
  }
  if (row.topic === "posted") {
    const [form = "", office = ""] = row.target.split("|");
    const t = followTarget(form, office || undefined);
    if (!t) return null;
    const changes = await changesSince(ctx, t, row.told);
    if (changes.length === 0) return null;
    return {
      told: changes.reduce((a, c) => (c.changedOn > a ? c.changedOn : a), row.told),
      message: {
        title: postedNews([{ target: t, changes, stop: "" }], "", "").subject,
        body: "Tap for the new figure and the one before it.",
        tag: `posted-${row.target}`,
        url: followUrl(t),
      },
    };
  }
  const news = latest.filter((n) => n.recordedAt > Number(row.told));
  if (news.length === 0) return null;
  const told = String(news[0]!.recordedAt);
  const groups = row.target.split(",");
  const items = news.filter((n) => followsItem(groups, n));
  if (items.length === 0) return { told, message: null };
  return {
    told,
    message: {
      title: policyNews(items, groups, { stop: "", prefs: "" }, "").subject,
      body: "Tap for the list of changes.",
      tag: "policy",
      url: `${SITE_URL}/policy-changes`,
    },
  };
}

/** One page of the browsers owed a notification; the send walks every page. A month send names its form's key. */
export const due = internalQuery({
  args: { topic: topicValidator, target: v.optional(v.string()), day: v.string(), cursor: v.union(v.string(), v.null()) },
  returns: v.object({
    owed: v.array(
      v.object({ id: v.id("followPushAlerts"), subscription: v.string(), told: v.string(), message: v.union(messageValidator, v.null()) }),
    ),
    cursor: v.string(),
    isDone: v.boolean(),
  }),
  handler: async (ctx, a) => {
    const { target } = a;
    const reached =
      a.topic === "month" && target
        ? ((await ctx.db.query("monthReached").withIndex("by_form", (q) => q.eq("form", target)).first())?.reached ?? null)
        : null;
    if (a.topic === "month" && (!target || reached === null)) return { owed: [], cursor: "", isDone: true };
    // Newest first, read once a page: every policy row is filtered from the same items.
    const latest = a.topic === "policy" ? await ctx.db.query("policyNews").withIndex("by_recorded").order("desc").take(NEWS_READ) : [];
    const page = await ctx.db
      .query("followPushAlerts")
      .withIndex("by_due", (q) => {
        const open = q.eq("closedAt", undefined).eq("topic", a.topic);
        return target && reached !== null ? open.eq("target", target).lte("month", reached) : open;
      })
      .paginate({ numItems: PAGE, cursor: a.cursor });
    const owed = [];
    for (const row of page.page) {
      // One notification a day for a follow that keeps going, as its email is.
      if (row.lastSentDay === a.day) continue;
      const news = await newsFor(ctx, row, reached, latest);
      if (news) owed.push({ id: row._id, subscription: row.subscription, ...news });
    }
    return { owed, cursor: page.continueCursor, isDone: page.isDone };
  },
});

const before = v.object({ told: v.string(), lastSentDay: v.optional(v.string()) });

/**
 * Claim a row's notification before it goes, so two runs close together send once; a month follow closes with it.
 * With no `day` nothing is sent: the row only moves past news outside its kinds. Returns what to put back.
 */
export const claim = internalMutation({
  args: { id: v.id("followPushAlerts"), told: v.string(), day: v.optional(v.string()) },
  returns: v.union(before, v.null()),
  handler: async (ctx, a) => {
    const row = await ctx.db.get(a.id);
    if (!row || row.closedAt !== undefined || a.told <= row.told) return null;
    if (a.day !== undefined && row.lastSentDay === a.day) return null;
    await ctx.db.patch(a.id, {
      told: a.told,
      ...(a.day !== undefined ? { lastSentDay: a.day } : {}),
      ...(row.topic === "month" ? { closedAt: Date.now() } : {}),
    });
    return { told: row.told, lastSentDay: row.lastSentDay };
  },
});

/** A claimed notification that didn't go: owed again, the failure counted; too many close the row. */
export const unclaim = internalMutation({
  args: { id: v.id("followPushAlerts"), ...before.fields },
  returns: v.null(),
  handler: async (ctx, a) => {
    const row = await ctx.db.get(a.id);
    if (!row) return null;
    const failures = row.failures + 1;
    await ctx.db.patch(a.id, {
      failures,
      told: a.told,
      lastSentDay: a.lastSentDay,
      // Patching undefined deletes the field: a month follow is due again.
      closedAt: failures >= CLOSE_AFTER_FAILURES ? Date.now() : undefined,
    });
    return null;
  },
});

export const delivered = internalMutation({
  args: { id: v.id("followPushAlerts") },
  returns: v.null(),
  handler: async (ctx, a) => {
    if (await ctx.db.get(a.id)) await ctx.db.patch(a.id, { failures: 0 });
    return null;
  },
});

/** The browser's push service ended the subscription: the row closes. */
export const gone = internalMutation({
  args: { id: v.id("followPushAlerts") },
  returns: v.null(),
  handler: async (ctx, a) => {
    if (await ctx.db.get(a.id)) await ctx.db.patch(a.id, { closedAt: Date.now() });
    return null;
  },
});
