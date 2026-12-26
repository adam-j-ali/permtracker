/** The rules behind the admin's daily growth figures (convex/growth.ts); no database here. */
import { audienceOf } from "./audience";
import type { AlertKind, GrowthDay, JoinWeek, VisitFrom } from "./growthShape";
import { dayFromNumber, dayNumber, easternDay, easternHour, easternMidnight, MS_PER_DAY } from "./time";

/** The first and the last instant of an Eastern day, [from, to): 23 or 25 hours apart when the clocks change. */
export function easternDayBounds(day: string): { from: number; to: number } {
  return { from: easternMidnight(day), to: easternMidnight(dayFromNumber(dayNumber(day) + 1)) };
}

/** How many of these instants fell in each Eastern hour, 24 counts. */
export function byHour(instants: readonly number[]): number[] {
  const out = Array.from({ length: 24 }, () => 0);
  for (const at of instants) out[easternHour(at)]! += 1;
  return out;
}

export function accountsOf(rows: readonly { at: number; role: string | null | undefined }[]): GrowthDay["accounts"] {
  const out = { all: rows.length, practice: 0, waiting: 0, other: 0, unsaid: 0, byHour: byHour(rows.map((r) => r.at)) };
  for (const r of rows) {
    const side = audienceOf(r.role);
    out[side === "practice" ? "practice" : side === "own-case" ? "waiting" : side === "other" ? "other" : "unsaid"] += 1;
  }
  return out;
}

export function alertsOf(confirmed: readonly { kind: AlertKind; at: number }[], asked: number, stopped: number): GrowthDay["alerts"] {
  const byKind: Partial<Record<AlertKind, number>> = {};
  for (const c of confirmed) byKind[c.kind] = (byKind[c.kind] ?? 0) + 1;
  return { all: confirmed.length, asked, stopped, byKind, byHour: byHour(confirmed.map((c) => c.at)) };
}

export interface Joiner {
  joinedAt: number;
  lastSeenAt: number;
  role: string | null | undefined;
  hasCase: boolean;
}

/** The Monday of an Eastern day's week. */
export function mondayOf(day: string): string {
  const n = dayNumber(day);
  return dayFromNumber(n - ((new Date(n * MS_PER_DAY).getUTCDay() + 6) % 7));
}

/** Accounts by the week they joined, newest first, and how many were seen again a day, a week and a month on. */
export function joinWeeks(people: readonly Joiner[], now: number): JoinWeek[] {
  const weeks = new Map<string, Joiner[]>();
  for (const p of people) {
    const week = mondayOf(easternDay(p.joinedAt));
    weeks.set(week, [...(weeks.get(week) ?? []), p]);
  }
  return [...weeks].sort(([a], [b]) => b.localeCompare(a)).map(([week, joined]) => {
    const ends = easternDayBounds(dayFromNumber(dayNumber(week) + 6)).to;
    const back = (days: number) =>
      ends + days * MS_PER_DAY > now ? null : joined.filter((p) => p.lastSeenAt >= p.joinedAt + days * MS_PER_DAY).length;
    return {
      week,
      joined: joined.length,
      practice: joined.filter((p) => audienceOf(p.role) === "practice").length,
      back1: back(1),
      back7: back(7),
      back30: back(30),
      withCase: joined.filter((p) => p.hasCase).length,
    };
  });
}

/** Who has used the app lately, as of `now`. "Quiet" is an account at least 30 days old and not seen for 30. */
export function activeOf(people: readonly Pick<Joiner, "joinedAt" | "lastSeenAt">[], now: number): NonNullable<GrowthDay["people"]> {
  const seen = (days: number) => people.filter((p) => p.lastSeenAt >= now - days * MS_PER_DAY).length;
  return {
    active7: seen(7),
    active30: seen(30),
    quiet30: people.filter((p) => p.joinedAt < now - 30 * MS_PER_DAY && p.lastSeenAt < now - 30 * MS_PER_DAY).length,
    total: people.length,
  };
}

const AI = /(^|\.)(chatgpt\.com|openai\.com|perplexity\.ai|claude\.ai|gemini\.google\.com|copilot\.microsoft\.com|copilot\.com|grok\.com|deepseek\.com|you\.com|poe\.com)$/;

/**
 * A page view's address of origin, in PostHog's SQL. ChatGPT's links arrive with no referrer and `utm_source=chatgpt.com`
 * instead (since Oct 16 2026), so a tag that is an assistant's address stands in for the referrer it left out.
 */
export const VISIT_DOMAIN_SQL = `if(coalesce(nullIf(toString(properties.$referring_domain), ''), '$direct') = '$direct'
      AND match(lower(coalesce(toString(properties.utm_source), '')), '${AI.source.replace(/\\/g, "\\\\")}'),
      lower(toString(properties.utm_source)), coalesce(nullIf(toString(properties.$referring_domain), ''), '$direct'))`;
const SOCIAL =
  /(^|\.)(reddit\.com|facebook\.com|instagram\.com|t\.co|x\.com|twitter\.com|linkedin\.com|youtube\.com|t\.me|telegram\.org|whatsapp\.com|discord\.com|1point3acres\.com|1p3a\.com|blind\.com|teamblind\.com|threads\.net|qq\.com)$|^com\.(reddit|linkedin|facebook|instagram)\./;
const SEARCH = /(^|\.)(bing\.com|duckduckgo\.com|yahoo\.com|yandex\.(ru|com)|ecosia\.org|baidu\.com|brave\.com|startpage\.com|qwant\.com|msn\.com)$/;
/** The Google addresses that are a mailbox or a sign-in on the way back here, never a search. */
const GOOGLE_NOT_SEARCH = /^(accounts|mail|docs|drive|meet|calendar)\.google\.com$|^com\.google\.android\.gm$/;
const GOOGLE = /^(www\.)?google\.[a-z.]+$|^com\.google\.android\.googlequicksearchbox$/;

/** Where a page view came from, by its referring address. Null is our own page, or a step of our own sign-in: not a visit's start. */
export function visitFrom(domain: string | null | undefined): VisitFrom | null {
  const d = (domain ?? "").toLowerCase();
  if (d === "" || d === "$direct") return "direct";
  if (d === "permtracker.app" || d.endsWith(".permtracker.app") || d === "accounts.google.com") return null;
  if (AI.test(d)) return "ai";
  if (GOOGLE_NOT_SEARCH.test(d)) return "other";
  if (GOOGLE.test(d)) return "google";
  if (SOCIAL.test(d)) return "social";
  if (SEARCH.test(d)) return "search";
  return "other";
}
