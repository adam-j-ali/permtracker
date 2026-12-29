/**
 * The sign-ups of an address that still wait for its confirmation, for the preferences page the emailed link opens
 * (convex/emailPrefs.ts): what each asked for, a Confirm for each kind, and a Remove for each one.
 *
 * Two rules hold it. A sign-up is only ever confirmed by the kind's own confirm link, which is made here from an address
 * a preferences link has already proved, and that link confirms what was asked for through a form and nothing else: an
 * address with no request waiting has nothing here to turn on. And a Remove takes back the request alone: an alert
 * that's already on, with a change waiting, stays on as it was.
 *
 * The words are the ones the next-day reminder uses (convex/confirmReminder.ts), so the two name a request one way.
 */
import { followKind } from "./followKinds";
import { upperFirst } from "./format";
import { NOTHING_STAGED, samePicks, stagedPicks } from "./followRow";
import { filterUnread, searchWordsUnread } from "./jobsFollow";
import type { Doc } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { dropQueued } from "./alertOutboxStore";
import { blockFollowName } from "./blockUpdate";
import { seriesLabel, type WaitingKind, type WaitingSignups } from "./mailKinds";
import { longDate, monthYear } from "./months";
import { consulateOfKey, formMonthWords } from "./monthAlerts";
import { groupWords } from "./policyAlerts";
import { followWords } from "./postedAlerts";
import { isWaitTarget } from "./visaWaitFollows";
import { makeUnsubscribeToken, type TokenPurpose } from "./unsubscribeToken";
import { deleteWatch, watchesFor } from "./uscisWatchStore";

/** Each kind's confirm route and the purpose its link is signed for. News has none: an alert's own click confirms it. */
export const CONFIRM_ROUTES = {
  case: { path: "/case-alert/confirm", purpose: "case-confirm" },
  uscis: { path: "/uscis-alert/confirm", purpose: "uscis-confirm" },
  queue: { path: "/queue-alert/confirm", purpose: "queue-confirm" },
  bulletin: { path: "/bulletin-alert/confirm", purpose: "bulletin-confirm" },
  employer: { path: "/employer-alert/confirm", purpose: "employer-confirm" },
  block: { path: "/block-alert/confirm", purpose: "block-confirm" },
  month: { path: "/month-alert/confirm", purpose: "month-confirm" },
  posted: { path: "/posted-alert/confirm", purpose: "posted-confirm" },
  policy: { path: "/policy-alert/confirm", purpose: "policy-confirm" },
  newsletter: { path: "/digest/confirm", purpose: "digest-confirm" },
} as const satisfies Record<Exclude<WaitingKind, "news">, { path: string; purpose: TokenPurpose }>;

/** The kinds whose confirm click also confirms a news list ticked beside them (convex/http.ts). */
export const CONFIRMS_LISTS: ReadonlySet<WaitingKind> = new Set<WaitingKind>(["case", "uscis", "queue", "bulletin", "employer"]);

const inMonth = (month: string): string => monthYear(month) ?? month;

/** What each kind of sign-up asked for, in words. */
export const SIGNUP_WORDS = {
  case: (r: Doc<"caseStatusAlerts">) => `Changes to case ${r.pendingCaseNumber ?? r.caseNumber}`,
  queue: (r: Doc<"dolQueueAlerts">) =>
    `When DOL reaches ${(r.queue ?? "perm") === "perm" ? "PERM cases" : "wage requests"} filed in ${inMonth(r.pendingFilingMonth ?? r.filingMonth)}`,
  bulletin: (r: Doc<"bulletinAlerts">) => {
    const own = longDate(r.pendingPriorityDate);
    return `When the visa bulletin moves ${seriesLabel(r.category, r.country, r.chart)}${own ? `, read against the priority date ${own}` : ""}`;
  },
  employer: (r: Doc<"employerAlerts">) => {
    const name = r.pendingName ?? r.employerName;
    const kind = followKind(r.pendingSlug ?? r.slug);
    // The next-day reminder prints these too, and its address isn't confirmed: the typed title stays out of it.
    if (kind === "jobs") return `New jobs at ${name}${filterUnread({ titled: r.pendingJobTitle !== undefined, state: r.pendingJobState })}`;
    if (kind === "search") return upperFirst(`${searchWordsUnread({ titled: r.pendingJobTitle !== undefined, state: r.pendingJobState, says: r.pendingJobSays })} at every employer we read`);
    return kind === "firm" ? `DOL's quarterly results for ${name}` : kind === "h1b" ? `New H-1B filings by ${name}` : kind === "court" ? `The cases waiting at the ${name}` : `Case updates at ${name}`;
  },
  block: (r: Doc<"blockAlerts">) => {
    const form = r.pendingBlock !== undefined ? r.pendingForm : r.form;
    return `Moves in ${blockFollowName(r.pendingBlock ?? r.block)}${form ? `, ${form} cases` : ""}`;
  },
  month: (r: Doc<"monthAlerts">) => `When ${consulateOfKey(r.form) ? "NVC" : "USCIS"} reaches ${formMonthWords(r.form, r.pendingMonth ?? r.month)}`,
  posted: (r: Doc<"postedAlerts">) => (isWaitTarget(r) ? `A new figure for ${followWords(r)}` : `New USCIS times for ${followWords(r)}`),
  policy: (r: Doc<"policyAlerts">) => `New ${groupWords(r.pendingGroups ?? r.groups)}`,
  newsletter: "The weekly digest",
} as const;

interface Request {
  confirmedAt?: number;
  unsubscribedAt?: number;
}
const isLive = (r: Request) => r.confirmedAt !== undefined && r.unsubscribedAt === undefined;
const neverAnswered = (r: Request) => r.confirmedAt === undefined && r.unsubscribedAt === undefined;

/**
 * Whether a row holds a request its confirm link would act on: a staged value, unless the alert is on and the value is
 * the one it already has (asking twice stages it again).
 */
const waits = {
  case: (r: Doc<"caseStatusAlerts">) => r.pendingCaseNumber !== undefined && !(isLive(r) && r.pendingCaseNumber === r.caseNumber),
  queue: (r: Doc<"dolQueueAlerts">) =>
    neverAnswered(r) || (r.pendingFilingMonth !== undefined && !(isLive(r) && r.pendingFilingMonth === r.filingMonth)),
  bulletin: (r: Doc<"bulletinAlerts">) =>
    neverAnswered(r) ||
    (isLive(r) ? r.pendingPriorityDate !== undefined && r.pendingPriorityDate !== r.priorityDate : r.pendingSeries !== undefined),
  employer: (r: Doc<"employerAlerts">) =>
    r.pendingSlug !== undefined && !(isLive(r) && r.pendingSlug === r.slug && samePicks(stagedPicks(r), r)),
  block: (r: Doc<"blockAlerts">) => r.pendingBlock !== undefined && !(isLive(r) && r.pendingBlock === r.block && r.pendingForm === r.form),
  month: (r: Doc<"monthAlerts">) => r.pendingMonth !== undefined && !(isLive(r) && r.pendingMonth === r.month),
  posted: (r: Doc<"postedAlerts">) => r.pending === true && !isLive(r),
  policy: (r: Doc<"policyAlerts">) =>
    r.pendingGroups !== undefined && !(isLive(r) && [...r.pendingGroups].sort().join() === [...r.groups].sort().join()),
};

/** A list ticked and not confirmed: never answered, or ticked again after a stop (the confirm's own rule). */
const listWaits = (r: Request & { createdAt: number }) =>
  neverAnswered(r) || (r.unsubscribedAt !== undefined && r.createdAt > r.unsubscribedAt);

const of = <T extends "caseStatusAlerts" | "dolQueueAlerts" | "bulletinAlerts" | "employerAlerts" | "blockAlerts" | "monthAlerts" | "postedAlerts" | "policyAlerts" | "newsSubscribers" | "newsletterSubscribers">(
  ctx: Pick<QueryCtx, "db">, table: T, email: string,
): Promise<Doc<T>[]> =>
  // Each of these tables has the same index over the same field; the type can't see that through a union.
  ctx.db.query(table as "bulletinAlerts").withIndex("by_email", (q) => q.eq("email", email)).collect() as unknown as Promise<Doc<T>[]>;

/** Everything `email` asked for and hasn't confirmed, by kind, each kind with its confirm link's path. */
export async function waitingSignups(ctx: Pick<QueryCtx, "db">, email: string, secret: string): Promise<WaitingSignups[]> {
  const out: WaitingSignups[] = [];
  const add = async (kind: WaitingKind, items: { id?: string; detail: string }[]) => {
    if (items.length === 0) return;
    const route = kind === "news" ? null : CONFIRM_ROUTES[kind];
    const confirm = route ? `${route.path}?token=${encodeURIComponent(await makeUnsubscribeToken(email, secret, route.purpose))}` : null;
    out.push({ kind, confirm, items });
  };
  await add("case", (await of(ctx, "caseStatusAlerts", email)).filter(waits.case).map((r) => ({ id: r._id, detail: SIGNUP_WORDS.case(r) })));
  await add("uscis", (await watchesFor(ctx, email)).filter((r) => r.confirmedAt === undefined).map((r) => ({ id: r._id, detail: `Changes to receipt ${r.receipt}` })));
  await add("block", (await of(ctx, "blockAlerts", email)).filter(waits.block).map((r) => ({ id: r._id, detail: SIGNUP_WORDS.block(r) })));
  await add("month", (await of(ctx, "monthAlerts", email)).filter(waits.month).map((r) => ({ id: r._id, detail: SIGNUP_WORDS.month(r) })));
  await add("posted", (await of(ctx, "postedAlerts", email)).filter(waits.posted).map((r) => ({ id: r._id, detail: SIGNUP_WORDS.posted(r) })));
  await add("policy", (await of(ctx, "policyAlerts", email)).filter(waits.policy).map((r) => ({ id: r._id, detail: SIGNUP_WORDS.policy(r) })));
  await add("queue", (await of(ctx, "dolQueueAlerts", email)).filter(waits.queue).map((r) => ({ id: r._id, detail: SIGNUP_WORDS.queue(r) })));
  await add("bulletin", (await of(ctx, "bulletinAlerts", email)).filter(waits.bulletin).map((r) => ({ id: r._id, detail: SIGNUP_WORDS.bulletin(r) })));
  await add("employer", (await of(ctx, "employerAlerts", email)).filter(waits.employer).map((r) => ({ id: r._id, detail: SIGNUP_WORDS.employer(r) })));
  await add("newsletter", (await of(ctx, "newsletterSubscribers", email)).some(listWaits) ? [{ detail: SIGNUP_WORDS.newsletter }] : []);
  // Product news has no link of its own, so it's listed only beside an alert whose click confirms it.
  if (out.some((k) => CONFIRMS_LISTS.has(k.kind))) {
    await add("news", (await of(ctx, "newsSubscribers", email)).some(listWaits) ? [{ detail: "Occasional product news" }] : []);
  }
  return out;
}

/**
 * Take back one waiting request of `email`. The id names the row and the address wins, as in `disableForEmail`. A row
 * that's on keeps everything it had and loses only the change waiting on it.
 */
export async function removeWaiting(ctx: MutationCtx, email: string, kind: WaitingKind, id: string | undefined): Promise<void> {
  const now = Date.now();
  if (kind === "news" || kind === "newsletter") {
    for (const r of await of(ctx, kind === "news" ? "newsSubscribers" : "newsletterSubscribers", email)) {
      if (listWaits(r)) await ctx.db.patch(r._id, { unsubscribedAt: now });
    }
    return;
  }
  if (!id) return;
  if (kind === "uscis") {
    const wanted = ctx.db.normalizeId("uscisWatches", id);
    const row = wanted ? await ctx.db.get(wanted) : null;
    if (row && row.email === email && row.confirmedAt === undefined) {
      await deleteWatch(ctx, row);
      await dropQueued(ctx, email, `uscis:${row._id}`);
    }
    return;
  }
  const mine = <R extends { _id: string; email: string }>(rows: R[], waiting: (r: R) => boolean) =>
    rows.find((r) => r._id === id && waiting(r));
  const stop = (r: Request) => (isLive(r) ? {} : { unsubscribedAt: r.unsubscribedAt ?? now });
  if (kind === "case") {
    const r = mine(await of(ctx, "caseStatusAlerts", email), waits.case);
    if (r) await ctx.db.patch(r._id, { pendingCaseNumber: undefined, confirmationOwed: undefined, ...stop(r) });
  } else if (kind === "queue") {
    const r = mine(await of(ctx, "dolQueueAlerts", email), waits.queue);
    if (r) await ctx.db.patch(r._id, { pendingFilingMonth: undefined, ...stop(r) });
  } else if (kind === "bulletin") {
    const r = mine(await of(ctx, "bulletinAlerts", email), waits.bulletin);
    if (r) await ctx.db.patch(r._id, { pendingSeries: undefined, pendingPriorityDate: undefined, ...stop(r) });
  } else if (kind === "employer") {
    const r = mine(await of(ctx, "employerAlerts", email), waits.employer);
    if (r) await ctx.db.patch(r._id, { ...NOTHING_STAGED, ...(isLive(r) ? {} : { jobTitle: undefined, jobState: undefined }), ...stop(r) });
  } else if (kind === "block") {
    const r = mine(await of(ctx, "blockAlerts", email), waits.block);
    if (r) await ctx.db.patch(r._id, { pendingBlock: undefined, pendingForm: undefined, confirmationOwed: undefined, ...stop(r) });
  } else if (kind === "month") {
    const r = mine(await of(ctx, "monthAlerts", email), waits.month);
    if (r) await ctx.db.patch(r._id, { pendingMonth: undefined, confirmationOwed: undefined, ...stop(r) });
  } else if (kind === "posted") {
    const r = mine(await of(ctx, "postedAlerts", email), waits.posted);
    if (r) await ctx.db.patch(r._id, { pending: undefined, confirmationOwed: undefined, ...stop(r) });
  } else {
    const r = mine(await of(ctx, "policyAlerts", email), waits.policy);
    if (r) await ctx.db.patch(r._id, { pendingGroups: undefined, ...stop(r) });
  }
}
