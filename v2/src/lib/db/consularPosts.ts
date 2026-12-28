import "server-only";

import { cache } from "react";

import { embassyForPost, noticeRange, type Embassy } from "@/lib/consular/embassies";
import { caughtUpByReading, IV_CATEGORIES, postName, postSlug, schedulingMoves, type IvCategory, type IvCell, type SchedulingMoves, type SchedulingRow } from "@/lib/consular/scheduling";
import { DEPARTMENT_KEY } from "@/lib/consular/waitPosts";
import { shiftMonth } from "@convex/lib/months";

import { rows } from "./client";
import { nivSummary } from "./nivIssuances";
import { EMPLOYMENT_CATEGORIES, issuanceSummary } from "./visaIssuances";

/**
 * Every consulate that issues immigrant visas: State's IV Scheduling Status Tool
 * (`iv_scheduling`, scripts/ingest_iv_scheduling.py) beside the visas the post issued
 * (`visa_issuances`, dim "post"). Both key a post the same way (the issuance tables' group_key).
 *
 * A failed read throws, so a page keeps its last good render; only a missing table reads as empty.
 */

const missing = (e: unknown) => /no such table/i.test(String(e));

export interface PostSummary {
  key: string;
  slug: string;
  name: string;
  /** The post's name as State's scheduling tool prints it, which its rows in the search carry; absent off the tool. */
  listed?: string;
  /** The newest reading's three months; null for a post the tool doesn't list. */
  now: Record<IvCategory, IvCell> | null;
  /**
   * Immigrant visas the post issued in the newest 12 published months, all classes and employment. Null when State's
   * monthly tables couldn't be read: a failed read is never "none issued" (Nov 25 2026).
   */
  issued: number | null;
  employment: number | null;
}

export interface ConsularIndex {
  /** State's newest update day, ISO. */
  asOf: string | null;
  /** Every update held, oldest first. */
  readings: string[];
  posts: PostSummary[];
  /** The newest 12 published months of issuances, YYYY-MM. */
  issuedFrom: string | null;
  issuedTo: string | null;
}

/** How many State updates the history holds, oldest first. */
async function readingDays(): Promise<string[]> {
  try {
    const got = await rows<{ as_of: string }>("SELECT DISTINCT as_of FROM iv_scheduling ORDER BY as_of");
    return got.map((r) => r.as_of);
  } catch (e) {
    if (missing(e)) return [];
    throw e;
  }
}

function cellsOf(list: { category: string; printed: string; month: string | null }[]): Record<IvCategory, IvCell> {
  const out = {} as Record<IvCategory, IvCell>;
  for (const c of IV_CATEGORIES) {
    const r = list.find((x) => x.category === c);
    out[c] = { printed: r?.printed ?? "", month: r?.month ?? null };
  }
  return out;
}

/** At each State update, the posts listed and those caught up on employment cases (caughtUpByReading), oldest first. */
export async function getCaughtUpHistory(): Promise<{ asOf: string; caughtUp: number; listed: number }[]> {
  try {
    return caughtUpByReading(
      await rows<SchedulingRow>("SELECT as_of, post_key, category, month FROM iv_scheduling ORDER BY as_of"),
    );
  } catch (e) {
    if (missing(e)) return [];
    throw e;
  }
}

/** How many posts moved between State's two newest updates (`schedulingMoves`); null before two are held. */
export async function getSchedulingMoves(): Promise<SchedulingMoves | null> {
  try {
    return schedulingMoves(
      await rows<SchedulingRow>(
        "SELECT as_of, post_key, category, month FROM iv_scheduling WHERE as_of IN (SELECT DISTINCT as_of FROM iv_scheduling ORDER BY as_of DESC LIMIT 2)",
      ),
    );
  } catch (e) {
    if (missing(e)) return null;
    throw e;
  }
}

/** The newest 12 months, oldest first, and by post key each month's employment then all immigrant visas, flat. */
export interface PostIssuedMonths {
  months: string[];
  posts: Record<string, number[]>;
}

export const getConsularIndex = cache(async (): Promise<ConsularIndex> => {
  const [readings, summary] = await Promise.all([readingDays(), issuanceSummary()]);
  const asOf = readings[readings.length - 1] ?? null;
  const issuedTo = summary?.newest ?? null;
  const issuedFrom = issuedTo ? shiftMonth(issuedTo, -11) : null;

  const [tool, issued] = await Promise.all([
    asOf
      ? rows<{ post_key: string; post: string; category: string; printed: string; month: string | null }>(
          "SELECT post_key, post, category, printed, month FROM iv_scheduling WHERE as_of = ?",
          [asOf],
        )
      : Promise.resolve([]),
    issuedTo && issuedFrom
      ? rows<{ group_key: string; label: string; newest: string; n: unknown; eb: unknown }>(
          // SQLite's bare-column rule: with one max() the label comes from the newest month's row.
          `SELECT group_key, key AS label, max(month) AS newest, sum(n) AS n,
             sum(CASE WHEN category IN (${EMPLOYMENT_CATEGORIES.map(() => "?").join(",")}) THEN n ELSE 0 END) AS eb
           FROM visa_issuances WHERE dim = 'post' AND month >= ? AND month <= ? GROUP BY group_key`,
          [...EMPLOYMENT_CATEGORIES, issuedFrom, issuedTo],
        )
      : Promise.resolve([]),
  ]);

  const byKey = new Map<string, { tool: typeof tool; toolName: string | null; label: string | null; issued: number; eb: number }>();
  const entry = (k: string) => {
    let e = byKey.get(k);
    if (!e) {
      e = { tool: [], toolName: null, label: null, issued: 0, eb: 0 };
      byKey.set(k, e);
    }
    return e;
  };
  for (const r of tool) {
    const e = entry(r.post_key);
    e.tool.push(r);
    e.toolName = r.post;
  }
  for (const r of issued) {
    const e = entry(r.group_key);
    e.label = r.label;
    e.issued = Number(r.n);
    e.eb = Number(r.eb);
  }
  const posts: PostSummary[] = [...byKey.entries()]
    // A post the tool doesn't list and that issued nothing in the year has nothing to show.
    .filter(([, e]) => e.tool.length || e.issued > 0)
    .map(([key, e]) => {
      const name = postName(key, e.label, e.toolName);
      const known = summary !== null;
      return {
        key,
        slug: postSlug(name),
        name,
        ...(e.toolName ? { listed: e.toolName } : {}),
        now: e.tool.length ? cellsOf(e.tool) : null,
        issued: known ? e.issued : null,
        employment: known ? e.eb : null,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
  return { asOf, readings, posts, issuedFrom, issuedTo };
});

/** A consulate that issues work, student and visitor visas and no immigrant ones, so State's tool never lists it. */
export interface WorkPost {
  key: string;
  slug: string;
  name: string;
}

/**
 * The consulates State's nonimmigrant tables list in the newest 12 months that the immigrant visa list
 * (getConsularIndex) doesn't have: Hyderabad, Chennai, Toronto. Each has a page of its own under the same address.
 */
export const getWorkPosts = cache(async (): Promise<WorkPost[]> => {
  const [index, niv] = await Promise.all([getConsularIndex(), nivSummary()]);
  if (!niv?.newest) return [];
  const got = await rows<{ post_key: string; post: string }>(
    "SELECT post_key, max(post) AS post FROM niv_issuances WHERE month >= ? AND month <= ? GROUP BY post_key",
    [shiftMonth(niv.newest, -11), niv.newest],
  );
  const slugs = new Set(index.posts.map((p) => p.slug));
  return got
    .filter((r) => r.post_key !== DEPARTMENT_KEY)
    .map((r) => {
      const name = postName(r.post_key, r.post, null);
      return { key: r.post_key, slug: postSlug(name), name };
    })
    .filter((p) => !slugs.has(p.slug))
    .sort((a, b) => a.name.localeCompare(b.name));
});

export interface PostReading {
  asOf: string;
  cells: Record<IvCategory, IvCell>;
}

export interface PostDetail extends PostSummary {
  /** Every State update held for the post, oldest first. */
  history: PostReading[];
  /** Visas issued at the post each month by category, oldest first. */
  months: { month: string; byCategory: Record<string, number> }[];
  /** The same months by State's visa class (IR1, F11...), with the category State's legend files the class in. */
  classes: { visaClass: string; category: string; byMonth: Record<string, number> }[];
}

/** Each post's employment and all immigrant visas in each of the newest 12 months, for the table's time frame. */
export const getPostIssuedMonths = cache(async (): Promise<PostIssuedMonths | null> => {
  const newest = (await issuanceSummary())?.newest;
  if (!newest) return null;
  const months = Array.from({ length: 12 }, (_, i) => shiftMonth(newest, i - 11));
  const got = await rows<{ group_key: string; month: string; n: unknown; eb: unknown }>(
    `SELECT group_key, month, sum(n) AS n,
       sum(CASE WHEN category IN (${EMPLOYMENT_CATEGORIES.map(() => "?").join(",")}) THEN n ELSE 0 END) AS eb
     FROM visa_issuances WHERE dim = 'post' AND month >= ? AND month <= ? GROUP BY group_key, month`,
    [...EMPLOYMENT_CATEGORIES, months[0]!, newest],
  );
  const posts: PostIssuedMonths["posts"] = {};
  for (const r of got) {
    const at = months.indexOf(r.month);
    if (at < 0) continue;
    // Flat, two numbers a month, and only for a post that issued any: it travels in the page (144 posts).
    const own = (posts[r.group_key] ??= new Array<number>(months.length * 2).fill(0));
    own[at * 2] = Number(r.eb);
    own[at * 2 + 1] = Number(r.n);
  }
  return { months, posts };
});

/** How many published months a post page draws. */
const POST_MONTHS = 36;

export async function getPostDetail(slug: string): Promise<PostDetail | null> {
  const index = await getConsularIndex();
  const post = index.posts.find((p) => p.slug === slug);
  if (!post) return null;
  const from = index.issuedTo ? shiftMonth(index.issuedTo, -(POST_MONTHS - 1)) : null;
  const [hist, issued] = await Promise.all([
    rows<{ as_of: string; category: string; printed: string; month: string | null }>(
      "SELECT as_of, category, printed, month FROM iv_scheduling WHERE post_key = ? ORDER BY as_of",
      [post.key],
    ).catch((e) => {
      if (missing(e)) return [];
      throw e;
    }),
    from
      ? rows<{ month: string; category: string; visa_class: string; n: unknown }>(
          "SELECT month, category, visa_class, sum(n) AS n FROM visa_issuances WHERE dim = 'post' AND group_key = ? AND month >= ? GROUP BY month, category, visa_class ORDER BY month",
          [post.key, from],
        )
      : Promise.resolve([]),
  ]);
  const byDay = new Map<string, typeof hist>();
  for (const r of hist) byDay.set(r.as_of, [...(byDay.get(r.as_of) ?? []), r]);
  const history = [...byDay.entries()].map(([asOf, list]) => ({ asOf, cells: cellsOf(list) }));
  const byMonth = new Map<string, Record<string, number>>();
  const byClass = new Map<string, PostDetail["classes"][number]>();
  for (const r of issued) {
    const m = byMonth.get(r.month) ?? {};
    m[r.category] = (m[r.category] ?? 0) + Number(r.n);
    byMonth.set(r.month, m);
    const c = byClass.get(r.visa_class) ?? { visaClass: r.visa_class, category: r.category, byMonth: {} };
    c.byMonth[r.month] = (c.byMonth[r.month] ?? 0) + Number(r.n);
    byClass.set(r.visa_class, c);
  }
  const months = [...byMonth.entries()].map(([month, byCategory]) => ({ month, byCategory }));
  const classes = [...byClass.values()].sort((a, b) => a.category.localeCompare(b.category) || a.visaClass.localeCompare(b.visaClass));
  return { ...post, history, months, classes };
}

export interface EmbassyNotice {
  title: string;
  url: string;
  /** The embassy's own day for the post (its time zone). */
  day: string;
  excerpt: string | null;
}

export interface EmbassyNotices {
  embassy: Embassy;
  /** The newest notices kept from the embassy's Visas feed, newest first. */
  notices: EmbassyNotice[];
}

/** How many of an embassy's notices a consulate page lists. */
const NOTICES_SHOWN = 5;

/**
 * The newest visa notices from the embassy that speaks for a consulate (`scripts/ingest_embassy_notices.py`, type
 * "Embassy notice"), read by the primary key's range. Null for a post with no embassy feed read; an empty list
 * before the first load or when the embassy posted nothing kept in the year.
 */
export async function getEmbassyNotices(postKey: string): Promise<EmbassyNotices | null> {
  const embassy = embassyForPost(postKey);
  if (!embassy) return null;
  const [lo, hi] = noticeRange(embassy);
  const list = await rows<{ title: string; html_url: string; publication_date: string; abstract: string | null }>(
    "SELECT title, html_url, publication_date, abstract FROM policy_notices " +
      "WHERE document_number >= ? AND document_number < ? AND type = 'Embassy notice' " +
      "ORDER BY publication_date DESC, document_number DESC LIMIT ?",
    [lo, hi, NOTICES_SHOWN],
  ).catch((e) => {
    if (missing(e)) return [];
    throw e;
  });
  return {
    embassy,
    notices: list.map((r) => ({ title: r.title, url: r.html_url, day: r.publication_date, excerpt: r.abstract?.trim() || null })),
  };
}
