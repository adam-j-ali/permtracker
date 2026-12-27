/**
 * Tell each follower of an employer's open jobs about the new ones, and nothing on a day there are none.
 *
 * The follow itself is a row of `employerAlerts` like the rest of its family (convex/lib/jobsFollow.ts): staged, confirmed
 * and stopped in convex/employerAlerts.ts. Its run is apart from that module's for two reasons. The shared sweep takes
 * 300 follows at a time, least recently checked first, morning and evening, so a job follow could spend its turn in the
 * morning, before the day's lists are read. And job news goes last when the day's alerts run short, so it starts after
 * every other run of the evening and leaves half the day's pool to a case's own change.
 *
 * WHAT IS NEWS (each rule has a test in convex/__tests__/jobFollows.test.ts):
 * - a job that first reached us after the follow was last told, and after its list's first whole read;
 * - posted in the 14 days before it reached us, so an old posting a list shows again isn't;
 * - open on the newest read, which is at most three days old, and not abroad;
 * - matching the title and the state picked, by the same rule as the site's own search (convex/lib/jobMatch.ts).
 * One posting in several places is one job there and here (ONE_JOB).
 *
 * A LIST WE CAN'T READ gets its followers one email and ends the follow, because silence would read as "no jobs". The
 * measure is the newest read of any list, so a day none of them was read ends nobody's.
 *
 * AN EMPLOYER WITHHELD AT ITS OWN REQUEST ends its follows with no email. `job_lists` is read on its own for that: a
 * statement that also names `employer_page_map` leaves a withheld employer's row out without a word.
 *
 * @module convex/jobFollows
 */
import { v, type Infer } from "convex/values";

import { followScope } from "../src/lib/employerCaseMoves";
import { internal } from "./_generated/api";
import { internalAction, internalMutation, internalQuery } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { alertBatchLimit, employerUrl } from "./employerAlerts";
import { SWEEP_RESUME_DELAY_MS, windowFor } from "./lib/alertBudgets";
import { deliverAlert } from "./lib/alertDelivery";
import { dropQueued } from "./lib/alertOutboxStore";
import { renderOrTextOnly } from "./lib/emailRender";
import { recordError } from "./lib/errorRecording";
import { followStopped } from "./lib/followRow";
import { JOB_PLACES, ONE_JOB, OPEN_FOR_DAYS, jobPlaces, placeMatches, titleMatches } from "./lib/jobMatch";
import {
  JOBS_KEYS,
  JOBS_NAMED,
  NEWS_FOR_MS,
  POSTED_WITHIN_DAYS,
  jobsDue,
  jobsFollowOpen,
  jobsOfFollow,
  listsRead,
  newsAfter,
  type JobFilter,
  type JobList,
  type NewJob,
} from "./lib/jobsFollow";
import { listLostMail, newJobsMail, type JobsMail } from "./lib/jobsMail";
import { createLogger } from "./lib/logging";
import { oneClickUnsubscribeUrl, prefsLink } from "./lib/prefsLink";
import { placeholders, query, type Row, type Statement } from "./lib/publicMirror";
import { dayFromNumber, dayNumber, easternDay } from "./lib/time";
import { makeUnsubscribeToken } from "./lib/unsubscribeToken";
import { maskerForEnv } from "./lib/withheldNames";

const log = createLogger("JobFollows");

/** Live follows one run reads: far above what there are, so reaching it is recorded. */
const FOLLOWS_READ = 4000;
/** Follows whose jobs one round trip asks about. */
const READS_AT_ONCE = 40;
/** Rows one mutation stamps. */
const STAMPS_AT_ONCE = 500;
/** A careers link not seen working for this long isn't sent (SHOWN_FOR_DAYS in src/lib/db/careersLink.ts). */
const CAREERS_SEEN_WITHIN_DAYS = 14;

const withheldEmployer = (slug: string): boolean => maskerForEnv(process.env).withheldBySlug("employer", slug) !== null;

const num = (x: Row[string] | undefined): number | null => (typeof x === "number" ? x : null);
const text = (x: Row[string] | undefined): string | null => (typeof x === "string" && x !== "" ? x : null);

interface JobLists {
  /** The lists of the employer on a page, by its slug, without any list a withheld employer shares. */
  of: (page: string) => JobList[];
  /** The newest read of any list, or null before the first. */
  newestRead: number | null;
}

/** Every employer's job lists: a small table (one row a list and employer), read whole. */
async function readJobLists(): Promise<JobLists> {
  const [held = [], paged = []] = await query([
    { sql: "SELECT employer_slug, system, board, listed, first_read_at, read_at FROM job_lists" },
    { sql: "SELECT l.employer_slug AS source, m.page_slug AS page FROM job_lists l JOIN employer_page_map m ON m.source_slug = l.employer_slug" },
  ]);
  const key = (r: Row) => `${r.system}/${r.board}`;
  const hidden = new Set(held.filter((r) => withheldEmployer(String(r.employer_slug))).map(key));
  const pageOf = new Map(paged.map((r) => [String(r.source), String(r.page)]));
  const byPage = new Map<string, Map<string, JobList>>();
  let newestRead: number | null = null;
  for (const r of held) {
    const readAt = num(r.read_at);
    if (readAt !== null && (newestRead === null || readAt > newestRead)) newestRead = readAt;
    if (hidden.has(key(r))) continue;
    const slug = String(r.employer_slug);
    const list: JobList = { system: String(r.system), board: String(r.board), listed: Number(r.listed) === 1, firstReadAt: num(r.first_read_at), readAt };
    // Two spellings of one page can share a list, which is then one list.
    for (const page of new Set([pageOf.get(slug) ?? slug, slug])) {
      const lists = byPage.get(page) ?? new Map<string, JobList>();
      if (!lists.get(key(r))?.listed) lists.set(key(r), list);
      byPage.set(page, lists);
    }
  }
  return { of: (page) => [...(byPage.get(page)?.values() ?? [])], newestRead };
}

/** Whether an employer's open jobs can be followed: the switch is on, and we read a job list of its. Asked by the form's route. */
export async function jobsCanBeFollowed(slug: string): Promise<boolean> {
  if (!jobsFollowOpen() || withheldEmployer(slug)) return false;
  const all = await readJobLists();
  return all.newestRead !== null && listsRead(all.of(slug), all.newestRead).length > 0;
}

/** The new jobs on one employer's lists: how many, the newest one's time, and the first few in the email's order. */
function newJobsSql(lists: readonly (JobList & { after: number })[], filter: JobFilter, today: string): Statement {
  const title = filter.title ? titleMatches(filter.title) : null;
  const place = filter.state ? placeMatches(filter.state) : null;
  const kept = [title, place].filter((p) => p !== null);
  return {
    sql: `SELECT o.title, o.posted, o.sponsor, ${JOB_PLACES}, COUNT(*) OVER () AS total, MAX(MAX(o.first_at)) OVER () AS newest
            FROM (${lists.map(() => "SELECT ? AS system, ? AS board, ? AS after").join(" UNION ALL ")}) l
            CROSS JOIN job_openings o ON o.system = l.system AND o.board = l.board
           WHERE o.open = 1 AND o.us IS NOT 0 AND o.read_day >= ? AND o.first_at > l.after
             AND o.posted >= date(o.first_day, '-${POSTED_WITHIN_DAYS} days')${kept.map((p) => ` AND ${p.sql}`).join("")}
           GROUP BY ${ONE_JOB}
           ORDER BY CASE o.sponsor WHEN 'yes' THEN 0 WHEN 'no' THEN 2 ELSE 1 END, o.posted DESC, o.title LIMIT ${JOBS_NAMED}`,
    args: [
      ...lists.flatMap((l) => [l.system, l.board, l.after]),
      dayFromNumber(dayNumber(today) - OPEN_FOR_DAYS),
      ...kept.flatMap((p) => p.args),
    ],
  };
}

const jobOf = (r: Row): NewJob => ({
  title: String(r.title),
  places: jobPlaces(r.places),
  posted: text(r.posted),
  sponsor: r.sponsor === "yes" || r.sponsor === "no" ? r.sponsor : null,
});

const liveFollow = v.object({
  _id: v.id("employerAlerts"),
  email: v.string(),
  page: v.string(),
  employerName: v.string(),
  scope: v.union(v.literal("group"), v.literal("each")),
  jobTitle: v.optional(v.string()),
  jobState: v.optional(v.string()),
  toldThrough: v.number(),
  lastSent: v.optional(v.number()),
});

export const live = internalQuery({
  args: {},
  returns: v.array(liveFollow),
  handler: async (ctx) => {
    const rows = await ctx.db
      .query("employerAlerts")
      .withIndex("by_live_slug", (q) => q.eq("unsubscribedAt", undefined).gte("slug", JOBS_KEYS.from).lt("slug", JOBS_KEYS.to))
      .take(FOLLOWS_READ);
    return rows.flatMap((r) =>
      r.confirmedAt === undefined
        ? []
        : [{
            _id: r._id,
            email: r.email,
            page: jobsOfFollow(r.slug)!,
            employerName: r.employerName,
            scope: followScope(r.scope),
            jobTitle: r.jobTitle,
            jobState: r.jobState,
            // The confirm click set it; a row without one starts at that click.
            toldThrough: r.caseToldThrough ?? r.confirmedAt,
            lastSent: r.lastAlertSentAt,
          }],
    );
  },
});

/** End follows from here. With `quietly`, whatever still waits to go out about them is dropped too. */
export const end = internalMutation({
  args: { ids: v.array(v.id("employerAlerts")), quietly: v.boolean() },
  returns: v.null(),
  handler: async (ctx, args) => {
    for (const id of args.ids) {
      const row = await ctx.db.get(id);
      if (!row || row.unsubscribedAt !== undefined) continue;
      await ctx.db.patch(id, followStopped(Date.now()));
      if (args.quietly) await dropQueued(ctx, row.email, `employer:${id}`);
    }
    return null;
  },
});

type Follow = Infer<typeof liveFollow>;

/** What an email needs beside the news: the employers' PERM counts and the careers links, read for the ones being told. */
async function aboutEmployers(counted: readonly string[], lost: readonly string[], today: string) {
  const ask = async (sql: (marks: string) => string, slugs: readonly string[], more: string[] = []): Promise<Row[]> => {
    const unique = [...new Set(slugs)];
    const marks = placeholders(unique.length);
    return marks ? ((await query([{ sql: sql(marks), args: [...more, ...unique] }]))[0] ?? []) : [];
  };
  const [counts, links] = await Promise.all([
    ask((m) => `SELECT slug, perm_recent FROM sponsor_index WHERE slug IN (${m})`, counted),
    ask(
      (m) => `SELECT COALESCE(m.page_slug, c.employer_slug) AS page, c.url
                FROM careers_links c LEFT JOIN employer_page_map m ON m.source_slug = c.employer_slug
               WHERE c.gone_day IS NULL AND c.seen_day >= ? AND COALESCE(m.page_slug, c.employer_slug) IN (${m})`,
      lost,
      [dayFromNumber(dayNumber(today) - CAREERS_SEEN_WITHIN_DAYS)],
    ),
  ]);
  return {
    permRecent: new Map(counts.map((r) => [String(r.slug), num(r.perm_recent) ?? 0])),
    careers: new Map(links.filter((r) => String(r.url).startsWith("https://")).map((r) => [String(r.page), String(r.url)])),
  };
}

type Notice =
  | { follow: Follow; lost: { lastRead: number | null } }
  | { follow: Follow; lost?: undefined; jobs: NewJob[]; total: number; newest: number };

export const sweep = internalAction({
  args: {},
  returns: v.object({ checked: v.number(), sent: v.number(), queued: v.number(), failed: v.number(), ended: v.number() }),
  handler: async (ctx): Promise<{ checked: number; sent: number; queued: number; failed: number; ended: number }> => {
    const out = { checked: 0, sent: 0, queued: 0, failed: 0, ended: 0 };
    if (!jobsFollowOpen()) return out;
    const follows = await ctx.runQuery(internal.jobFollows.live, {});
    if (follows.length === 0) return out;
    if (follows.length >= FOLLOWS_READ) await recordError(ctx, "action", "jobFollows.sweep", new Error(`the live follows reached the ${FOLLOWS_READ} one run reads`));
    out.checked = follows.length;
    const now = Date.now();
    const today = easternDay(now);

    const withheld = follows.filter((f) => withheldEmployer(f.page));
    if (withheld.length > 0) {
      await ctx.runMutation(internal.jobFollows.end, { ids: withheld.map((f) => f._id), quietly: true });
      out.ended = withheld.length;
    }

    // The address's last weekly email, over every weekly follow it has.
    const lastWeekly = new Map<string, number>();
    for (const f of follows) if (f.scope === "group" && f.lastSent !== undefined) lastWeekly.set(f.email, Math.max(lastWeekly.get(f.email) ?? 0, f.lastSent));

    const notices: Notice[] = [];
    let remaining = false;
    try {
      const lists = await readJobLists();
      // Before the first read there is nothing to compare with, so nobody's list is lost and nothing is new.
      if (lists.newestRead === null) return out;
      const asked: { follow: Follow; lists: (JobList & { after: number })[] }[] = [];
      for (const follow of follows) {
        if (withheld.includes(follow)) continue;
        const its = lists.of(follow.page);
        const readable = listsRead(its, lists.newestRead);
        if (readable.length === 0) {
          const reads = its.flatMap((l) => l.readAt ?? []);
          notices.push({ follow, lost: { lastRead: reads.length ? Math.max(...reads) : null } });
          continue;
        }
        if (!jobsDue(follow, lastWeekly.get(follow.email), now)) continue;
        const from = readable.flatMap((l) => {
          const after = newsAfter(l, follow.toldThrough, now);
          return after === null ? [] : [{ ...l, after }];
        });
        if (from.length > 0) asked.push({ follow, lists: from });
      }
      // The one told longest ago first, so a short day's pool doesn't pass the same follows over each time.
      asked.sort((a, b) => (a.follow.lastSent ?? 0) - (b.follow.lastSent ?? 0));
      for (let i = 0; i < asked.length; i += READS_AT_ONCE) {
        if (notices.length >= alertBatchLimit()) {
          remaining = true;
          break;
        }
        const some = asked.slice(i, i + READS_AT_ONCE);
        const found = await query(some.map((a) => newJobsSql(a.lists, { title: a.follow.jobTitle, state: a.follow.jobState }, today)));
        found.forEach((rows, n) => {
          if (rows.length > 0) notices.push({ follow: some[n]!.follow, jobs: rows.map(jobOf), total: Number(rows[0]!.total), newest: Number(rows[0]!.newest) });
        });
      }
    } catch (error) {
      // Nobody is told and no mark moves, so the next run asks for the same jobs again.
      await recordError(ctx, "action", "jobFollows.sweep.read", error);
      return out;
    }

    const ids = follows.map((f) => f._id);
    for (let i = 0; i < ids.length; i += STAMPS_AT_ONCE) await ctx.runMutation(internal.employerAlerts.markChecked, { ids: ids.slice(i, i + STAMPS_AT_ONCE) });
    if (notices.length === 0) return out;

    const granted = await ctx.runMutation(internal.employerAlerts.claimAlertBudget, {
      want: Math.min(notices.length, alertBatchLimit()),
      leave: Math.floor(windowFor("caseAlert").limit / 2),
    });
    if (granted === 0) {
      log.warn("the day's alert pool is short; job news waits for tomorrow's run", { due: notices.length });
      return out;
    }
    if (granted < notices.length) remaining = true;

    const telling = notices.slice(0, granted);
    const about = await aboutEmployers(
      telling.filter((n) => !n.lost).map((n) => n.follow.page),
      telling.filter((n) => n.lost).map((n) => n.follow.page),
      today,
    ).catch(async (error: unknown) => {
      // The count and the careers link only add to an email, so it goes without them.
      await recordError(ctx, "action", "jobFollows.sweep.about", error);
      return { permRecent: new Map<string, number>(), careers: new Map<string, string>() };
    });

    for (const notice of telling) {
      const { follow } = notice;
      try {
        const mail = await mailFor(notice, about, now);
        const html = await renderOrTextOnly(ctx, "jobFollows.sweep.render", async () => {
          const { FollowNews } = await import("../src/emails/FollowNews");
          return FollowNews(mail.mail);
        });
        const result = await deliverAlert(ctx, {
          email: follow.email,
          kind: "employer",
          // A new job always waits for the address's one email of the day.
          waits: true,
          ref: `employer:${follow._id}`,
          subject: mail.subject,
          html,
          text: mail.text,
          listUnsubscribe: mail.stopUrl,
          summary: mail.summary,
        });
        if (result.status === "failed") {
          out.failed += 1;
          await recordError(ctx, "action", "jobFollows.sweep", new Error(`Resend: ${result.error}`));
          continue;
        }
        out[result.status] += 1;
        await ctx.runMutation(internal.employerAlerts.recordTold, {
          id: follow._id,
          keys: [],
          sent: true,
          ...(notice.lost ? {} : { caseToldThrough: notice.newest }),
        });
        if (notice.lost) {
          await ctx.runMutation(internal.jobFollows.end, { ids: [follow._id], quietly: false });
          out.ended += 1;
        }
      } catch (error) {
        out.failed += 1;
        await recordError(ctx, "action", "jobFollows.sweep", error);
      }
    }

    if (remaining && out.sent + out.queued > 0) await ctx.scheduler.runAfter(SWEEP_RESUME_DELAY_MS, internal.jobFollows.sweep, {});
    return out;
  },
});

async function mailFor(
  notice: Notice,
  about: { permRecent: Map<string, number>; careers: Map<string, string> },
  now: number,
): Promise<JobsMail & { stopUrl: string }> {
  const { follow } = notice;
  const secret = process.env.UNSUBSCRIBE_SECRET;
  if (!secret) throw new Error("UNSUBSCRIBE_SECRET is not configured");
  const prefsUrl = await prefsLink(follow.email, secret, `employer:${follow._id satisfies Id<"employerAlerts">}`);
  const stopUrl = oneClickUnsubscribeUrl(await makeUnsubscribeToken(follow.email, secret, "prefs"), "employer", follow._id);
  const shared = { name: follow.employerName, pageUrl: employerUrl(follow.page), stopUrl, prefsUrl };
  const mail = notice.lost
    ? listLostMail({ ...shared, careersUrl: about.careers.get(follow.page) ?? null, lastRead: notice.lost.lastRead === null ? null : easternDay(notice.lost.lastRead) })
    : newJobsMail({
        ...shared,
        jobs: notice.jobs,
        total: notice.total,
        since: easternDay(Math.max(follow.toldThrough, now - NEWS_FOR_MS)),
        scope: follow.scope,
        filter: { title: follow.jobTitle, state: follow.jobState },
        permRecent: about.permRecent.get(follow.page) ?? 0,
      });
  return { ...mail, stopUrl };
}
