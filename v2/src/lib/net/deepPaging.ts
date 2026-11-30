/**
 * How much of the case lists one address may read in an hour and a day.
 *
 * WHY. A person narrows a list (a month, a letter, an employer, a date) and reads the first pages. A script copying
 * the record walks the whole list one page after another. The server's logs for Nov 16 to 29 2026 show both: the
 * busiest browser paged past the first 2,000 rows of a list 143 times in an hour (the wage-request list, one page
 * every three seconds, with the list's own page as the referrer), while one script asked for 776 such pages of the
 * PERM live list in an hour, twice a day, every day, copying each filing month whole: 261,000 rows in its busiest day,
 * more than the whole live list.
 *
 * TWO COUNTS, per address and per list, each in an hour and a UTC day:
 * - pages that start past the 2,000th row. Nothing a person does on the first 2,000 rows of any slice counts here.
 * - rows, every page's. Without it, a script could slice a list thin (a month and a letter at a time) and never
 *   page deep.
 * Every allowance sits above the busiest browser measured, which includes a tab that reloaded the case list for
 * hours, and the test holds the numbers to the measurements. A refused reader is told to narrow the list and how
 * long until it opens again; a refused page is never charged.
 *
 * WHAT IT CAN'T DO. The count lives in each copy of the site (the server runs two, and nginx spreads a list's pages
 * over both), so one address really gets up to twice these numbers, and a restart forgets it. That's fine for its
 * job: it turns a copy of a list that took minutes into one that takes days from one address. Many addresses at
 * once are the front door's job (scripts/oracle/nginx/permtracker.conf).
 *
 * A crawler Cloudflare has verified is never counted (the header is Cloudflare's own and overwrites any client
 * value); robots.txt keeps crawlers off /api anyway. A request with no address (a local run) is never counted.
 */
import { NextResponse } from "next/server";

import { getClientIp } from "./getClientIp";

/** Pages that start before this row are never counted as deep. */
export const DEEP_FROM_ROW = 2_000;

/**
 * The case lists (live, decided, the FLAG lists), and the five lists that answered whole until Nov 29 2026 and now
 * answer a page at a time: the entity indexes, a review stage's cases, the change feed, the decided feed and the case
 * search.
 */
export type PagedList =
  | "live"
  | "decided"
  | "flag"
  | "entities"
  | "entityNames"
  | "stage"
  | "changes"
  | "decidedFeed"
  | "caseSearch";

/**
 * Pages past DEEP_FROM_ROW one address may ask for, per list. The busiest browser measured (Nov 16 to 29 2026), in
 * pages past the 2,000th row in one hour: the PERM live list 14, the decided PERM list 133, the wage-request list
 * 143, the LCA list 33. The day allowances are at least three busy hours.
 */
export const DEEP_PAGES: Record<PagedList, { hour: number; day: number }> = {
  live: { hour: 40, day: 150 },
  decided: { hour: 150, day: 500 },
  flag: { hour: 150, day: 500 },
  // The five lists below have no access-log measurement of their own yet: each used to answer whole, so a reader
  // took the whole list in one request. Each allowance lets a reader take the biggest of its list whole once an
  // hour, 100 rows a page (the "All" a table offers), and no more.
  entities: { hour: 120, day: 400 },
  // A name search has no depth: every answer starts at its first row.
  entityNames: { hour: 120, day: 400 },
  stage: { hour: 40, day: 150 },
  changes: { hour: 40, day: 150 },
  decidedFeed: { hour: 40, day: 150 },
  caseSearch: { hour: 40, day: 150 },
};

/**
 * Rows one address may read, per list. The busiest browser address measured (Nov 16 to 29 2026): 18,575 live rows in
 * an hour and in a day, 32,550 decided rows, 18,375 FLAG rows in an hour and 20,580 in a day. The live list, the one
 * record nobody else publishes, gets the smallest day.
 */
export const LIST_ROWS: Record<PagedList, { hour: number; day: number }> = {
  live: { hour: 25_000, day: 40_000 },
  decided: { hour: 50_000, day: 150_000 },
  flag: { hour: 40_000, day: 100_000 },
  // Sizes read on the live database, Nov 29 2026: 11,138 employers with five or more filings (the biggest entity
  // list), 2,489 cases at the biggest listed review stage, 5,000 changes a day at most, 1,000 decided cases a
  // program (three programs), 1,000 cases a search. A CSV (1,000 rows at most) counts here too.
  entities: { hour: 15_000, day: 40_000 },
  // The name search hands over up to 200 names an answer, so walking it letter by letter would copy every employer.
  // The busiest person in the logs made 312 data requests in an hour, each palette search asking five names a kind;
  // this is three times that, and charged by the names actually handed over.
  entityNames: { hour: 10_000, day: 25_000 },
  stage: { hour: 10_000, day: 25_000 },
  changes: { hour: 10_000, day: 25_000 },
  decidedFeed: { hour: 10_000, day: 25_000 },
  caseSearch: { hour: 10_000, day: 25_000 },
};

/** The most addresses the record holds; past it the oldest go first. */
export const MAX_TRACKED = 20_000;

const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;

type Count = { hour: number; day: number; deepHour: number; deepDay: number; rowsHour: number; rowsDay: number };
const counts = new Map<string, Count>();
let swept = -1;

/**
 * The row a list's cursor points at: a bare offset ("4200") or a table letter and an offset ("c:2500", "h:300"),
 * the spellings src/lib/db/cases.ts, liveCases.ts and flagCases.ts hand out. Anything else is the start, as the lists
 * read it.
 */
export function cursorRow(cursor: string | null | undefined): number {
  if (typeof cursor !== "string") return 0;
  const m = /^(?:[ch]:)?(\d{1,9})$/.exec(cursor);
  return m ? Number(m[1]) : 0;
}

/** The rows a page will hold: the asked size clamped the way the list clamps it. */
export function pageRows(asked: number, fallback: number, max: number): number {
  if (!Number.isFinite(asked)) return fallback;
  return Math.min(max, Math.max(1, Math.floor(asked)));
}

/** Drop every address whose day is over; then, if the record is still full, the oldest. */
function sweep(day: number): void {
  if (swept !== day) {
    for (const [key, c] of counts) if (c.day !== day) counts.delete(key);
    swept = day;
  }
  while (counts.size >= MAX_TRACKED) {
    const oldest = counts.keys().next().value;
    if (oldest === undefined) break;
    counts.delete(oldest);
  }
}

export type ListPageAnswer = { ok: true } | { ok: false; retryAfter: number };

/**
 * Charge one page of `list`, starting at `row` and holding `rows`, to the request's address, before anything is read.
 * A request with no address and a verified crawler are never counted.
 */
export function takeListPage(
  list: PagedList,
  request: Request,
  row: number,
  rows: number,
  now: number = Date.now(),
): ListPageAnswer {
  if (request.headers.get("x-pt-verified-bot") === "true") return { ok: true };
  const ip = getClientIp(request);
  if (!ip) return { ok: true };

  const hour = Math.floor(now / HOUR_MS);
  const day = Math.floor(now / DAY_MS);
  if (swept !== day) sweep(day);
  const key = `${list}:${ip}`;
  let c = counts.get(key);
  if (!c) {
    sweep(day);
    c = { hour, day, deepHour: 0, deepDay: 0, rowsHour: 0, rowsDay: 0 };
    counts.set(key, c);
  }
  if (c.day !== day) {
    c.day = day;
    c.deepDay = 0;
    c.rowsDay = 0;
  }
  if (c.hour !== hour) {
    c.hour = hour;
    c.deepHour = 0;
    c.rowsHour = 0;
  }

  const deep = row >= DEEP_FROM_ROW ? 1 : 0;
  const pages = DEEP_PAGES[list];
  const allowed = LIST_ROWS[list];
  const untilDay = Math.ceil(((day + 1) * DAY_MS - now) / 1000);
  const untilHour = Math.ceil(((hour + 1) * HOUR_MS - now) / 1000);
  if (c.deepDay + deep > pages.day || c.rowsDay + rows > allowed.day) return { ok: false, retryAfter: untilDay };
  if (c.deepHour + deep > pages.hour || c.rowsHour + rows > allowed.hour) return { ok: false, retryAfter: untilHour };
  c.deepHour += deep;
  c.deepDay += deep;
  c.rowsHour += rows;
  c.rowsDay += rows;
  return { ok: true };
}

/** The answer to a refused page: a 429 the list shows in its own words, never stored. */
export function listPagingRefusal(retryAfter: number): NextResponse {
  const minutes = Math.max(1, Math.round(retryAfter / 60));
  const wait = minutes >= 90 ? `about ${Math.round(minutes / 60)} hours` : `about ${minutes} minute${minutes === 1 ? "" : "s"}`;
  return NextResponse.json(
    {
      error: "rate_limited",
      message: `You've read a great deal of this list from your connection. Narrow it with the filters above, or try again in ${wait}.`,
      retryAfter,
    },
    { status: 429, headers: { "Retry-After": String(retryAfter), "Cache-Control": "no-store" } },
  );
}

export function resetListPagingForTests(): void {
  counts.clear();
  swept = -1;
}

export function trackedForTests(): number {
  return counts.size;
}
