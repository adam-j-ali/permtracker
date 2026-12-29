/**
 * The admin's Google part: Google's searches split into our name and the rest, the weekly AI answers check and the
 * count of sites linking here. Each is worked out by its own job (scripts/gsc_pull.py holds the one rule for our name,
 * scripts/check_ai_answers.py, scripts/keep_link_count.py) and stored; this reads the three into one shape. Pure.
 */
import type { Compared } from "./growth";

export interface SearchDay {
  day: string;
  clicks: number;
  shown: number;
}

export interface SearchMove {
  query: string;
  from: number;
  to: number;
  shown: number;
}

export interface GoogleSearch {
  /** Null until the nightly pull has written it. */
  week: {
    end: string;
    ours: { clicks: Compared; shown: Compared };
    rest: { clicks: Compared; shown: Compared };
    topThree: Compared;
    restOfPageOne: Compared;
    up: SearchMove[];
    down: SearchMove[];
    oursByDay: SearchDay[];
    restByDay: SearchDay[];
    /** What Google's own AI answers (AI Overviews, AI Mode) showed and sent; null for a week stored before it was read. */
    answers: {
      clicks: Compared;
      shown: Compared;
      /** Every click from Google in the week, theirs included. */
      allClicks: number;
      byDay: SearchDay[];
      pages: Array<{ path: string; clicks: Compared }>;
    } | null;
  } | null;
  /** The newest check of the fixed questions; `named` is null for a week checked before names were counted. */
  ai: { day: string; asked: number; linked: Compared; named: { now: number; before: number | null } | null } | null;
  links: { day: string; sites: number; before: { day: string; sites: number } | null } | null;
}

type Pair = [number, number];
interface SearchDoc {
  week: [string, string];
  daysRead: Pair;
  ours: { clicks: Pair; impressions: Pair };
  rest: { clicks: Pair; impressions: Pair };
  topThree: Pair;
  restOfPageOne: Pair;
  up: Array<{ query: string; from: number; to: number; impressions: number }>;
  down: Array<{ query: string; from: number; to: number; impressions: number }>;
  days: Array<[string, number, number, number, number]>;
  /** Each day's every click and impression, then the AI answers' own. */
  ai?: { days: Array<[string, number, number, number, number]>; pages: Array<{ page: string; clicks: number; before: number }> };
}
interface AiWeek {
  day: string;
  asked: number;
  cited: number;
  named?: number;
}
interface AiDoc extends AiWeek {
  weeks?: AiWeek[];
}
interface LinksDoc {
  reads: Array<{ day: string; sites: number }>;
}

/** The stored documents by name, as JSON text; one that was never written is missing. */
export function googleSearchOf(docs: { search?: string; ai?: string; links?: string }): GoogleSearch {
  return {
    week: docs.search ? weekOf(JSON.parse(docs.search) as SearchDoc) : null,
    ai: docs.ai ? aiOf(JSON.parse(docs.ai) as AiDoc) : null,
    links: docs.links ? linksOf(JSON.parse(docs.links) as LinksDoc) : null,
  };
}

function weekOf(doc: SearchDoc): GoogleSearch["week"] {
  // Two weeks compare only when every day of both was read: a missing day would read as a fall.
  const whole = doc.daysRead[0] === 7 && doc.daysRead[1] === 7;
  const beside = ([before, now]: Pair): Compared => ({ now, before: whole ? before : null });
  const moves = (rows: SearchDoc["up"]) => rows.map((m) => ({ query: m.query, from: m.from, to: m.to, shown: m.impressions }));
  return {
    end: doc.week[1],
    ours: { clicks: beside(doc.ours.clicks), shown: beside(doc.ours.impressions) },
    rest: { clicks: beside(doc.rest.clicks), shown: beside(doc.rest.impressions) },
    topThree: beside(doc.topThree),
    restOfPageOne: beside(doc.restOfPageOne),
    up: moves(doc.up),
    down: moves(doc.down),
    oursByDay: doc.days.map(([day, clicks, shown]) => ({ day, clicks, shown })),
    restByDay: doc.days.map(([day, , , clicks, shown]) => ({ day, clicks, shown })),
    answers: doc.ai ? answersOf(doc.ai) : null,
  };
}

function answersOf({ days, pages }: NonNullable<SearchDoc["ai"]>): NonNullable<GoogleSearch["week"]>["answers"] {
  const now = days.slice(-7);
  const before = days.slice(-14, -7);
  const total = (rows: typeof days, i: 1 | 3 | 4) => rows.reduce((n, d) => n + d[i], 0);
  const beside = (i: 3 | 4): Compared => ({ now: total(now, i), before: before.length === 7 ? total(before, i) : null });
  return {
    clicks: beside(3),
    shown: beside(4),
    allClicks: total(now, 1),
    byDay: days.map(([day, , , clicks, shown]) => ({ day, clicks, shown })),
    pages: pages.map((p) => ({ path: new URL(p.page).pathname, clicks: { now: p.clicks, before: p.before } })),
  };
}

function aiOf(doc: AiDoc): GoogleSearch["ai"] {
  const prior = (doc.weeks ?? []).filter((w) => w.day < doc.day).at(-1);
  // A week where some questions got no answer isn't set beside one that asked them all.
  const before = prior && prior.asked === doc.asked ? prior : undefined;
  return {
    day: doc.day,
    asked: doc.asked,
    linked: { now: doc.cited, before: before?.cited ?? null },
    named: doc.named === undefined ? null : { now: doc.named, before: before?.named ?? null },
  };
}

function linksOf(doc: LinksDoc): GoogleSearch["links"] {
  const now = doc.reads.at(-1);
  const before = doc.reads.at(-2);
  return now ? { day: now.day, sites: now.sites, before: before ? { day: before.day, sites: before.sites } : null } : null;
}
