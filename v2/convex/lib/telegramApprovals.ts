/**
 * What a chat asks about USCIS's approvals: "/approvals I-485 in October", or the question typed out, "which I-485s
 * are being approved this month?". One reader for both sides: the webhook uses it to know the question
 * (`approvalQuestion`) and to check a command names a form before any lookup is charged, and the site uses it to
 * read the form, the time and the filing month asked about (src/lib/telegramApprovals.ts words the answer).
 *
 * The time is the site's own pick (src/lib/timeFrame.ts): "3", "2026-10", "2026-10-01..2026-10-15" or "all". A month
 * named with no year is the newest one that has begun. Pure: no reads, and nothing is kept.
 */
import { boundEnd, MONTH_NAMES, shiftMonth } from "./months";
import { readsAsQuestion } from "./questions";
import { dayFromNumber, dayNumber } from "./time";

/** The longest message read here: the bot reads no text past this (`readUpdate`). */
export const APPROVALS_WORDS_MAX = 200;
export const ALL_FORMS = "all";

export interface ApprovalsAsk {
  /** "I-485", or "all" for every form together. */
  form: string;
  /** The time frame's key, or null for the month now. */
  time: string | null;
  /** The filing months asked about, first and last. */
  filed: { from: string; to: string } | null;
  /** The words ask which filing months, so a time the split doesn't cover has to say so. */
  byFiling: boolean;
}

const FORM = /\b([in])[\s-]?(\d{2,3})([a-rt-z]?)(?:s|'s)?\b/gi;
/** The numbers people write with no letter in front. */
const BARE_FORM = /\b(485|140|765)(?:s|'s)?\b/g;
// eslint-disable-next-line security/detect-unsafe-regex -- each optional word is whole and anchored at a boundary, and a line is 200 characters at most.
const EVERY = /\b(?:all|every)\s+(?:the\s+)?(?:uscis\s+)?(?:forms?|cases?)\b|^\s*(?:all|everything)\b/i;

/** The forms a line names, each once, and the line without them, so a form's number is never read as a day. */
function formsIn(line: string): { forms: string[]; rest: string } {
  const forms = new Set<string>();
  let rest = line.replace(FORM, (_, letter: string, n: string, suffix: string) => {
    forms.add(`${letter.toUpperCase()}-${n}${suffix.toUpperCase()}`);
    return " ";
  });
  if (forms.size === 0) {
    rest = rest.replace(BARE_FORM, (_, n: string) => {
      forms.add(`I-${n}`);
      return " ";
    });
  }
  if (forms.size === 0 && EVERY.test(rest)) {
    forms.add(ALL_FORMS);
    rest = rest.replace(EVERY, " ");
  }
  return { forms: [...forms], rest };
}

const NAMED = "jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?";
/** A day or a month as people write one: 2026-10, 2026-10-15, October, Oct 2026, October 15, 2026. */
const WHEN = new RegExp(`\\b(20\\d\\d)-(\\d\\d)(?:-(\\d\\d))?\\b|\\b(${NAMED})\\b\\.?(?: (\\d{1,2})(?:st|nd|rd|th)?\\b)?(?:,? (20\\d\\d)\\b)?`, "gi");
/** "may" is a month only where a month would be said, so "which may be approved" names none. */
const MAY_BEFORE = /(?:^|\b(?:in|of|from|since|to|through|until|and|during|filed|last|early|mid|late)|-)\s*$/i;

interface Said {
  year: number | null;
  month: number;
  day: number | null;
  /** Where it sits in the line. */
  at: number;
  end: number;
}

function datesIn(line: string): Said[] {
  return [...line.matchAll(WHEN)].flatMap((m) => {
    const at = m.index;
    const end = at + m[0].length;
    if (m[1]) return Number(m[2]) >= 1 && Number(m[2]) <= 12 ? [{ year: Number(m[1]), month: Number(m[2]), day: m[3] ? Number(m[3]) : null, at, end }] : [];
    const name = m[4]!.toLowerCase();
    if (name === "may" && !m[5] && !m[6] && !MAY_BEFORE.test(line.slice(0, at))) return [];
    const month = MONTH_NAMES.findIndex((n) => n.toLowerCase().startsWith(name.slice(0, 3))) + 1;
    return [{ year: m[6] ? Number(m[6]) : null, month, day: m[5] ? Number(m[5]) : null, at, end }];
  });
}

const monthOf = (year: number, month: number) => `${year}-${String(month).padStart(2, "0")}`;

/** A month said with no year: this year's, or last year's when this year's hasn't begun. */
function yearFor(s: Said, today: string): number {
  const year = Number(today.slice(0, 4));
  return s.year ?? (monthOf(year, s.month) > today.slice(0, 7) ? year - 1 : year);
}

/** A pair's months, in order: "October to December 2026" is one year, "November to January 2027" crosses one. */
function pairOf(a: Said, b: Said, today: string): [string, string] | null {
  const end = yearFor(b, today);
  const start = a.year ?? (a.month > b.month ? end - 1 : end);
  const [from, to] = [monthOf(start, a.month), monthOf(end, b.month)];
  return from <= to ? [from, to] : null;
}

const lastDay = (month: string) => dayFromNumber(dayNumber(boundEnd(month)) - 1);
const dayIn = (month: string, day: number | null, otherwise: string) => (day === null ? otherwise : `${month}-${String(day).padStart(2, "0")}`);

/** Two dates are one stretch when only "to", "and" or a dash stands between them. */
const JOINS = /^\s*(?:to|through|thru|until|till|and|-|\u2013)\s*$/i;
// eslint-disable-next-line security/detect-unsafe-regex -- each optional word is whole and anchored at a boundary, and a line is 200 characters at most.
const FILED_BEFORE = /\b(?:filed|submitted|received|receipts?)\s+(?:online\s+)?(?:(?:in|on|during|from|between|of)\s+)?$/i;
const FILED_AFTER = /^\s*(?:filers?|filings?|filed|batch|receipts?|applicants?)\b/i;

const SPAN = /\b(?:last|past|previous)\s+(\d{1,2})\s+(day|week|month|year)s?\b/i;
/** The months the site offers as "the last so many" (src/lib/timeFrame.ts); any other count is its own days. */
const OFFERED = new Set([1, 2, 3, 6, 12]);

/** The time asked for in words with no date in them, or null for the month now. */
function spokenTime(line: string, today: string): string | null {
  const back = (days: number) => `${dayFromNumber(dayNumber(today) - days + 1)}..${today}`;
  const span = SPAN.exec(line);
  if (span) {
    const n = Number(span[1]);
    const unit = span[2]!.toLowerCase();
    const months = unit === "year" ? n * 12 : n;
    if (n === 0) return null;
    if (unit === "day") return back(n);
    if (unit === "week") return back(n * 7);
    return OFFERED.has(months) ? String(months) : back(Math.round((months * 365) / 12));
  }
  const yesterday = dayFromNumber(dayNumber(today) - 1);
  if (/\byesterday\b/i.test(line)) return `${yesterday}..${yesterday}`;
  if (/\btoday\b/i.test(line)) return `${today}..${today}`;
  if (/\bweek\b/i.test(line)) return back(7);
  if (/\b(?:last|previous) month\b/i.test(line)) return shiftMonth(today.slice(0, 7), -1);
  if (/\b(?:last|past) year\b/i.test(line)) return "12";
  if (/\bthis year\b/i.test(line)) return `${today.slice(0, 4)}-01-01..${today}`;
  const year = /\b(20\d\d)\b/.exec(line)?.[1];
  if (year && year <= today.slice(0, 4)) return `${year}-01-01..${year === today.slice(0, 4) ? today : `${year}-12-31`}`;
  return /\b(?:all time|any time|ever|in total|overall|all)\b/i.test(line) ? "all" : null;
}

/** What the words ask, or null when they name no form or more than one. `today` is the Eastern day. */
export function readApprovalsAsk(words: string, today: string): ApprovalsAsk | null {
  const { forms, rest } = formsIn(words.replace(/\s+/g, " "));
  if (forms.length !== 1) return null;
  const dates = datesIn(rest);
  let filed: ApprovalsAsk["filed"] = null;
  const left: Said[] = [];
  for (let i = 0; i < dates.length; i++) {
    const d = dates[i]!;
    const next = dates[i + 1];
    const joined = next !== undefined && JOINS.test(rest.slice(d.end, next.at));
    const isFiled = FILED_BEFORE.test(rest.slice(0, d.at)) || FILED_AFTER.test(rest.slice(joined ? next.end : d.end));
    if (filed || !isFiled) {
      left.push(d);
      continue;
    }
    const pair = joined ? pairOf(d, next, today) : null;
    const month = monthOf(yearFor(d, today), d.month);
    filed = pair ? { from: pair[0], to: pair[1] } : { from: month, to: month };
    if (joined) i++;
  }

  let time: string | null;
  const [a, b] = left;
  if (a && b) {
    const pair = pairOf(a, b, today);
    time = pair ? `${dayIn(pair[0], a.day, `${pair[0]}-01`)}..${dayIn(pair[1], b.day, lastDay(pair[1]))}` : null;
  } else if (a) {
    const month = monthOf(yearFor(a, today), a.month);
    const day = dayIn(month, a.day, `${month}-01`);
    time = /\bsince\s*$/i.test(rest.slice(0, a.at)) ? `${day}..${today}` : a.day === null ? month : `${day}..${day}`;
  } else {
    // With the filing months taken, their own year isn't the time asked about.
    time = filed ? null : spokenTime(rest, today);
  }
  if (time === today.slice(0, 7)) time = null;
  return { form: forms[0]!, time, filed, byFiling: filed !== null || /\b(?:filed|filings?|filers?|which|whose)\b/i.test(rest) };
}

/** The one month a line names ("October 2025", "2025-10", "last month"), or null when it names none or more than one. */
export function monthSaid(line: string, today: string): string | null {
  const dates = datesIn(line);
  if (dates.length === 1) return monthOf(yearFor(dates[0]!, today), dates[0]!.month);
  if (dates.length > 1) return null;
  if (/\bthis month\b/i.test(line)) return today.slice(0, 7);
  return /\b(?:last|previous) month\b/i.test(line) ? shiftMonth(today.slice(0, 7), -1) : null;
}

const APPROVALS = /\bapprov(?:als?|ed|ing)\b/i;
const COUNTED = /\b(?:which|what|how many|whose|being approved|approving)\b/i;
/** A month, a stretch of them, or the present. */
const TIMED = /\b(?:months?|filing|filed|filers?|now|currently|being|approving|so far|year|20\d\d)\b/i;
/** The asker's own case, or another question that only mentions an approval: the page that answers it says it better. */
const ANOTHER =
  /\b(?:i|i'?m|my|mine|me|we|our|us|you|your|wife|husband|spouse|friend|premium|interview|rfe|noid|after|before|once|until|how (?:long|soon|fast)|mean|means|weeks?|today|yesterday|office|center|rate|percent|chances?)\b/i;

/**
 * Whether a line with no command asks how many of one form USCIS is approving, or from which filing months: that is
 * answered with the figures. Everything else keeps its own way: a page for a question, a follow for a number.
 */
export function approvalQuestion(line: string, today: string): boolean {
  if (line.length > APPROVALS_WORDS_MAX || /\d{5}/.test(line) || !APPROVALS.test(line) || !readsAsQuestion(line)) return false;
  const { rest } = formsIn(line);
  return COUNTED.test(rest) && (TIMED.test(rest) || datesIn(rest).length > 0) && !ANOTHER.test(rest) && readApprovalsAsk(line, today) !== null;
}
