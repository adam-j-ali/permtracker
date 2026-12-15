/**
 * Finding a case without its number, from what a person knows about it: the employer's name, the job title, the
 * law firm, and the day or the days it was filed. Plain module, so every place that asks matches what was typed
 * the same way: the site's finder, the API, the MCP tool and the chat. The read itself is the server's
 * (src/lib/findCase.ts); these are its rules.
 */
import { programKey } from "@/lib/entitySlug";
import type { DayCase } from "@/lib/filingDay";
import { PROGRAM_NAMES, type FilingProgram } from "@/lib/filingsByDay";
import { rankFuzzy } from "@/lib/fuzzy";
import { daysBetween } from "@/lib/time";

/**
 * Every DOL program the finder reads: the four kinds the day lists count (PERM, wage requests, H-1B LCAs, and the three
 * seasonal programs together), and each seasonal program on its own (Dec 14 2026). USCIS receipts and consulate
 * reports carry no employer, job, firm, worksite or wage, so nothing here could find one.
 */
export const FINDER_PROGRAMS = ["perm", "pwd", "lca", "seasonal", "h2a", "h2b", "cw1"] as const;
export type FinderProgram = (typeof FINDER_PROGRAMS)[number];

export const isFinderProgram = (v: string): v is FinderProgram => (FINDER_PROGRAMS as readonly string[]).includes(v);

/** What each program is called: the day lists' names, and each seasonal program's own. */
export const FINDER_NAMES: Record<FinderProgram, { name: string; plural: string; one: string }> = {
  ...PROGRAM_NAMES,
  h2a: { name: "H-2A", plural: "H-2A filings", one: "H-2A filing" },
  h2b: { name: "H-2B", plural: "H-2B filings", one: "H-2B filing" },
  cw1: { name: "CW-1", plural: "CW-1 filings", one: "CW-1 filing" },
};

/** The day lists' kind a program is counted under: each seasonal program under the three together. */
export const dayListOf = (p: FinderProgram): FilingProgram => (p === "h2a" || p === "h2b" || p === "cw1" ? "seasonal" : p);

/** Whether a program is one of the day lists' own kinds, so its window can be read whole and its days counted. */
export const isDayList = (p: FinderProgram): p is FilingProgram => dayListOf(p) === p;

/** Letters or digits a name needs before it's matched: one letter matches half the day. */
export const FINDER_MIN_LETTERS = 2;
/** Cases the finder lists before "Show all". */
export const FINDER_SHOWN = 6;
/** Close names offered when nothing on the day matches. */
const CLOSE_NAMES = 5;
/** Days either side of the filing day the nearby search covers. */
export const NEARBY_DAYS = 7;

export interface CloseName {
  employer: string;
  /** Cases that employer filed in the days read. */
  cases: number;
}

/** Whether enough was typed to match on. */
export function enoughTyped(typed: string): boolean {
  return (typed.match(/[a-z0-9]/gi) ?? []).length >= FINDER_MIN_LETTERS;
}

/**
 * Whether a typed name fits an employer's printed one. Both go through the site's employer key
 * first, so "Inc", "LLC", punctuation and a trade name after "d/b/a" never decide it. Every typed
 * word must begin a word of the name ("micro" fits Microsoft), or the typed words run together must
 * begin the name run together from one of its words ("wal mart" fits Walmart, "jpmorgan" fits JP
 * Morgan Chase). The middle of a word never fits: "soft" isn't Microsoft.
 */
export function nameFits(typed: string, employer: string): boolean {
  const want = programKey(typed).split(" ").filter(Boolean);
  if (want.length === 0) return false;
  const have = programKey(employer).split(" ").filter(Boolean);
  if (want.every((w) => have.some((h) => h.startsWith(w)))) return true;
  const glued = want.join("");
  return glued.length >= 3 && have.some((_, i) => have.slice(i).join("").startsWith(glued));
}

/**
 * Printed employer names, each company once however DOL printed it ("Amazon Web Services, Inc." and
 * "AMAZON WEB SERVICES, INC." are one), under its commonest spelling with its cases together,
 * busiest first: the ranker keeps that order among names it scores the same. Between spellings
 * equally common, the one with fewer capitals reads better than the one typed in all caps.
 */
function groupEmployers(names: Iterable<CloseName>): CloseName[] {
  const groups = new Map<string, Map<string, number>>();
  for (const n of names) {
    if (!n.employer) continue;
    const key = programKey(n.employer);
    const spellings = groups.get(key) ?? new Map<string, number>();
    spellings.set(n.employer, (spellings.get(n.employer) ?? 0) + n.cases);
    groups.set(key, spellings);
  }
  return [...groups.values()]
    .map((spellings) => {
      const capitals = (name: string) => (name.match(/[A-Z]/g) ?? []).length;
      const byCount = [...spellings].sort((a, b) => b[1] - a[1] || capitals(a[0]) - capitals(b[0]) || (a[0] < b[0] ? -1 : 1));
      return { employer: byCount[0]![0], cases: byCount.reduce((sum, [, n]) => sum + n, 0) };
    })
    .sort((a, b) => b.cases - a.cases || (a.employer < b.employer ? -1 : 1));
}

const fold = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** Whether a typed city is a worksite's city, whatever the case and punctuation: the whole name, never a part. */
export function cityFits(typed: string, city: string | null | undefined): boolean {
  const want = fold(typed);
  return want !== "" && fold(city ?? "") === want;
}

/** Whether a job title holds every typed word, whatever the case and punctuation. No words fit every job. */
export function jobFits(typed: string, jobTitle: string): boolean {
  const have = fold(jobTitle);
  return fold(typed).split(" ").filter(Boolean).every((w) => have.includes(w));
}

export interface NearbyDay {
  day: string;
  cases: number;
}

/**
 * The days a name was filed on near the asked day, from the search's count of filings by day (`/api/search`,
 * `view=series&grain=day`): nearest the asked day first, that day and empty days left out.
 */
export function nearbyDaysFromCounts(days: readonly { day: string; n: number }[], asked: string): NearbyDay[] {
  const gap = (d: string) => Math.abs(daysBetween(asked, d));
  return days
    .filter((d) => d.day !== asked && d.n > 0)
    .map((d) => ({ day: d.day, cases: d.n }))
    .sort((a, b) => gap(a.day) - gap(b.day) || a.day.localeCompare(b.day));
}

/* ------------------------------------------------------------------ */
/* A window of filing days, and any of three things known about a case  */
/* ------------------------------------------------------------------ */

/**
 * The longest filing window read whole, a quarter. Set from measurements on the server (Nov 10 2026): a job-title
 * search over 92 days of the busiest program, 129,000 H-1B LCAs, answered in 0.36 s cold and 0.15 s warm. A year
 * of it took up to 1.7 s, and a run of such scans slowed the site's own reads, so a longer window isn't read whole:
 * with an employer or a law firm typed, the site's index for that name answers over any dates instead.
 */
export const WINDOW_MAX_DAYS = 92;
/** Cases one answer carries. */
export const FOUND_MAX = 200;
/** A window this short also gets the close spellings when no employer's name fits. */
export const CLOSE_NAMES_MAX_DAYS = 31;

/** What a person may know about a case with no number: each part optional, at least one given. */
export interface FinderAsk {
  employer: string;
  /** Words of the job title. */
  title: string;
  /** Words of the law firm's or agent's name. DOL names it only once a case is decided. */
  firm: string;
  /** `YYYY-MM-DD` or empty. One date alone is that one day. */
  from: string;
  to: string;
  /** The worksite's state, two letters, or empty. */
  state?: string;
  /** The worksite's city, or empty. It narrows what another box finds, so it's never read alone. */
  city?: string;
  /** The days DOL decided it between, `YYYY-MM-DD` or empty. One alone is that one day. */
  decidedFrom?: string;
  decidedTo?: string;
  /** The yearly wage between these, whole dollars, or null. */
  wageMin?: number | null;
  wageMax?: number | null;
  /** The order of the list (src/lib/finderQuery.ts FINDER_SORTS). Left out, the newest filing first. */
  sort?: string;
}

/** Whether an ask names a worksite state, a decision day or a wage: each finds cases alone. */
export const filtersAsked = (ask: FinderAsk): boolean =>
  (ask.state ?? "").trim() !== "" ||
  (ask.decidedFrom ?? "").trim() !== "" ||
  (ask.decidedTo ?? "").trim() !== "" ||
  (ask.wageMin ?? null) !== null ||
  (ask.wageMax ?? null) !== null;

/** A case in a window's answer: the day's row, the day it was filed, and the firm where DOL's file names one. */
export interface FoundCase extends DayCase {
  filedOn: string;
  firm?: string | null;
}

export type FinderWindow =
  | { ok: true; from: string; to: string; /** No date was given, so the newest quarter is read. */ assumed: boolean }
  | { ok: false; why: "bad-date" | "too-early" | "not-yet" }
  /** Real days, further apart than one read covers. */
  | { ok: false; why: "too-long"; from: string; to: string };

const DAY = /^\d{4}-\d{2}-\d{2}$/;
/** Whether a string is a real day, `YYYY-MM-DD`. */
export const realDay = (d: string) => DAY.test(d) && new Date(Date.parse(`${d}T12:00:00Z`)).toISOString().slice(0, 10) === d;
const moved = (d: string, days: number) => new Date(Date.parse(`${d}T12:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
/** Days from `from` to `to`, both counted. */
export const windowDays = (from: string, to: string) => daysBetween(from, to) + 1;

/**
 * The filing days an ask names. Two dates are a window, in either order; one date is that one day. With no date
 * the newest quarter is assumed, for a search that has only a job title to go on. A window is cut to the days the
 * lists hold (`earliest` to today). One longer than WINDOW_MAX_DAYS is "too-long": the caller reads it through an
 * index when a name was typed, and asks for closer dates when none was.
 */
export function finderWindow(ask: Pick<FinderAsk, "from" | "to">, today: string, earliest: string): FinderWindow {
  const a = ask.from.trim();
  const b = ask.to.trim();
  if ((a && !realDay(a)) || (b && !realDay(b))) return { ok: false, why: "bad-date" };
  if (!a && !b) {
    const start = moved(today, -(WINDOW_MAX_DAYS - 1));
    return { ok: true, from: start < earliest ? earliest : start, to: today, assumed: true };
  }
  let from = a || b;
  let to = b || a;
  if (from > to) [from, to] = [to, from];
  if (to < earliest) return { ok: false, why: "too-early" };
  if (from > today) return { ok: false, why: "not-yet" };
  if (from < earliest) from = earliest;
  if (to > today) to = today;
  if (windowDays(from, to) > WINDOW_MAX_DAYS) return { ok: false, why: "too-long", from, to };
  return { ok: true, from, to, assumed: false };
}

/** The words of a typed job title or firm name: letters and digits, lower case. */
export function typedWords(typed: string): string[] {
  return fold(typed).split(" ").filter(Boolean);
}

/** Whether a typed box counts as filled: two letters or digits, as for an employer's name. */
export const boxFilled = enoughTyped;

/** Whether an ask names anything at all: a filled box, a date, a state, a decision day or a wage. A city alone isn't one. */
export function askedAnything(ask: FinderAsk): boolean {
  return (
    boxFilled(ask.employer) || boxFilled(ask.title) || boxFilled(ask.firm) || ask.from.trim() !== "" || ask.to.trim() !== "" || filtersAsked(ask)
  );
}

/** Whether a firm's printed name holds every typed word, whatever the case and punctuation. */
export function firmFits(typed: string, firm: string | null | undefined): boolean {
  const have = fold(firm ?? "");
  return typedWords(typed).every((w) => have.includes(w));
}

/**
 * The letters a typed employer name must share with a printed one for `nameFits` to hold: the start of its first
 * key word, three letters at most. The database narrows a window by it before the exact match runs here, so a
 * year of filings is never carried whole. Empty when nothing usable was typed.
 */
export function employerStem(typed: string): string {
  const first = programKey(typed).split(" ").filter(Boolean)[0] ?? "";
  return first.replace(/[^a-z0-9]/g, "").slice(0, 3);
}

/** The rows of a window that fit every filled box, one company's spellings together, the newest filing first. */
export function matchFound(rows: readonly FoundCase[], ask: Pick<FinderAsk, "employer" | "title" | "firm">): FoundCase[] {
  const byName = boxFilled(ask.employer);
  const byFirm = boxFilled(ask.firm);
  const kept = rows.filter(
    (c) => (!byName || nameFits(ask.employer, c.employer)) && jobFits(ask.title, c.jobTitle) && (!byFirm || firmFits(ask.firm, c.firm)),
  );
  const newest = (a: FoundCase, b: FoundCase) => b.filedOn.localeCompare(a.filedOn) || a.caseNumber.localeCompare(b.caseNumber);
  return byName
    ? kept.sort((a, b) => programKey(a.employer).localeCompare(programKey(b.employer)) || newest(a, b))
    : kept.sort((a, b) => newest(a, b) || a.employer.localeCompare(b.employer));
}

/** Of the employers that filed in a window, the ones spelled closest to a typed name that fits none of them. */
export function closeNamesAmong(names: readonly CloseName[], typed: string): CloseName[] {
  return rankFuzzy(typed, groupEmployers(names), (n) => n.employer, { limit: CLOSE_NAMES }).map((r) => r.item);
}

/** What a finder answer can say about why it found nothing, for its event: never a name, a day or a case. */
export interface FinderFacts {
  /** Read from the asked days, or from the name index when no day was given. */
  by: "window" | "index";
  /** How long ago the asked days ended, Eastern. */
  age: "none" | "future" | "0-30" | "31-90" | "91-365" | "over-365";
  span: "none" | "one-day" | "up-to-31" | "longer";
  /** How many filings DOL lists on the asked days. */
  filedThere: "unknown" | "0" | "1-99" | "100+";
  /** The days were the finder's own guess, since none were given. */
  assumed: boolean;
}

export function finderFacts(
  answer: { by: "window" | "index"; window?: { from: string; to: string; assumed: boolean }; period?: { filed: number } },
  today: string,
): FinderFacts {
  const w = answer.window;
  const filed = answer.period?.filed;
  const filedThere = filed === undefined ? "unknown" : filed === 0 ? "0" : filed < 100 ? "1-99" : "100+";
  if (!w) return { by: answer.by, age: "none", span: "none", filedThere, assumed: false };
  const ago = daysBetween(w.to, today);
  const age = ago < 0 ? "future" : ago <= 30 ? "0-30" : ago <= 90 ? "31-90" : ago <= 365 ? "91-365" : "over-365";
  const days = windowDays(w.from, w.to);
  const span = days <= 1 ? "one-day" : days <= 31 ? "up-to-31" : "longer";
  return { by: answer.by, age, span, filedThere, assumed: w.assumed };
}
