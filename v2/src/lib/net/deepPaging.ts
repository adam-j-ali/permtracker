/**
 * How far one address may page into the case lists in an hour and a day.
 *
 * WHY. A person narrows a list (a month, a letter, an employer, a date) and reads the first pages. A script copying
 * the record walks the whole list one page after another. The server's logs for Nov 16 to 29 2026 show both: the
 * busiest browser paged past the first 2,000 rows of a list 143 times in an hour (the wage-request list, one page
 * every three seconds, with the list's own page as the referrer), while one script asked for 776 such pages of the
 * PERM live list in an hour, twice a day, every day, copying each filing month whole.
 *
 * SO THE FIRST ROWS ARE FREE and only pages past them count: nothing a person does on the first 2,000 rows of any
 * slice is ever counted, however often. Past that line each page counts against the address, per list, in an hour
 * and in a UTC day, and every allowance sits well above the busiest person measured (the test holds the numbers to
 * the measurements). A refused reader is told to narrow the list and how long until it opens again.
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

/** Rows of any list that are never counted: pages that start before this row are free. */
export const DEEP_FROM_ROW = 2_000;

export type DeepList = "live" | "decided" | "flag";

/**
 * Pages past DEEP_FROM_ROW one address may ask for, per list. The busiest browser measured (Nov 16 to 29 2026), in
 * pages past the 2,000th row in one hour: the PERM live list 14, the decided PERM list 133, the wage-request list
 * 143, the LCA list 33. The day allowances are at least three busy hours.
 */
export const DEEP_PAGES: Record<DeepList, { hour: number; day: number }> = {
  live: { hour: 40, day: 150 },
  decided: { hour: 150, day: 500 },
  flag: { hour: 150, day: 500 },
};

/** The most addresses the record holds; past it the oldest go first. */
export const MAX_TRACKED = 20_000;

const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;

type Count = { hour: number; inHour: number; day: number; inDay: number };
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

export type DeepPageAnswer = { ok: true } | { ok: false; retryAfter: number };

/**
 * Count one page of `list` that starts at `row`, for the request's address. A page before DEEP_FROM_ROW, a request
 * with no address and a verified crawler are never counted.
 */
export function takeDeepPage(list: DeepList, request: Request, row: number, now: number = Date.now()): DeepPageAnswer {
  if (!(row >= DEEP_FROM_ROW)) return { ok: true };
  if (request.headers.get("x-pt-verified-bot") === "true") return { ok: true };
  const ip = getClientIp(request);
  if (!ip) return { ok: true };

  const hour = Math.floor(now / HOUR_MS);
  const day = Math.floor(now / DAY_MS);
  const key = `${list}:${ip}`;
  let c = counts.get(key);
  if (!c) {
    sweep(day);
    c = { hour, inHour: 0, day, inDay: 0 };
    counts.set(key, c);
  } else if (swept !== day) {
    sweep(day);
    if (!counts.has(key)) counts.set(key, c);
  }
  if (c.day !== day) {
    c.day = day;
    c.inDay = 0;
  }
  if (c.hour !== hour) {
    c.hour = hour;
    c.inHour = 0;
  }

  const limits = DEEP_PAGES[list];
  if (c.inDay >= limits.day) return { ok: false, retryAfter: Math.ceil(((day + 1) * DAY_MS - now) / 1000) };
  if (c.inHour >= limits.hour) return { ok: false, retryAfter: Math.ceil(((hour + 1) * HOUR_MS - now) / 1000) };
  c.inHour += 1;
  c.inDay += 1;
  return { ok: true };
}

/** The answer to a refused page: a 429 the list shows in its own words, never stored. */
export function deepPagingRefusal(retryAfter: number): NextResponse {
  const minutes = Math.max(1, Math.round(retryAfter / 60));
  const wait = minutes >= 90 ? `about ${Math.round(minutes / 60)} hours` : `about ${minutes} minute${minutes === 1 ? "" : "s"}`;
  return NextResponse.json(
    {
      error: "rate_limited",
      message: `You've paged far into this list from your connection. Narrow it with the filters above to go further, or try again in ${wait}.`,
      retryAfter,
    },
    { status: 429, headers: { "Retry-After": String(retryAfter), "Cache-Control": "no-store" } },
  );
}

export function resetDeepPagingForTests(): void {
  counts.clear();
  swept = -1;
}

export function trackedForTests(): number {
  return counts.size;
}
