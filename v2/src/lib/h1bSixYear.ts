/**
 * The H-1B six-year limit from the dates a person gives, for every surface that answers it: the calculator at
 * /tools/h1b-six-year-limit, the API and the assistants (readH1bLimit, src/lib/api/figureReads.ts) and the Telegram
 * bot's /h1b. The rule itself is `calculateH1bMaxOut` (convex/lib/perm); this reads the dates, refuses the ones that
 * aren't days, and words the doubts that go beside an answer.
 *
 * Plain module: the unit project tests it. It stores nothing.
 */
import { formatInt } from "@convex/lib/format";
import { longDate } from "@convex/lib/months";
import { calculateH1bMaxOut, PERM_ADVANCE_DAYS, type H1bMaxOutResult } from "@convex/lib/perm";
import { isValidISODate } from "@convex/lib/perm/dates";
import type { LookupFound } from "@convex/lib/telegramLookup";
import { parsePastedDate } from "@/lib/forms/pastedDate";

export const H1B_LIMIT_LINK = { label: "H-1B six-year limit", path: "/tools/h1b-six-year-limit" } as const;

/** Six years is 2,191 or 2,192 days, so more days abroad than this can't be right. */
export const DAYS_OUTSIDE_MAX = 2_200;
/** The H-1B began in 1991, and a mistyped year must never come back as a deadline. */
const YEARS = ["1990", "2100"] as const;

export interface H1bSixYearAsk {
  /** First day in H-1B status, or in L-1 status when that came first: YYYY-MM-DD. */
  start: string;
  /** Whole days spent outside the United States in that status. */
  daysOutside?: number;
  /** The day the PERM was filed, or is planned for: YYYY-MM-DD. */
  permFiled?: string;
}

export type H1bSixYear =
  | { ok: false; error: string }
  | { ok: true; r: H1bMaxOutResult; daysOutside: number; warnings: string[] };

const long = (iso: string) => longDate(iso) ?? iso;
const realDay = (d: string) => isValidISODate(d) && d.slice(0, 4) >= YEARS[0] && d.slice(0, 4) <= YEARS[1];
const badDay = (what: string) => `${what} must be a real day between ${YEARS[0]} and ${YEARS[1]}, as YYYY-MM-DD.`;

export function h1bSixYear(ask: H1bSixYearAsk, today: string): H1bSixYear {
  const daysOutside = ask.daysOutside ?? 0;
  if (!realDay(ask.start)) return { ok: false, error: badDay("The first day of H-1B status") };
  if (!Number.isInteger(daysOutside) || daysOutside < 0 || daysOutside > DAYS_OUTSIDE_MAX) {
    return { ok: false, error: `Days outside must be a whole number between 0 and ${formatInt(DAYS_OUTSIDE_MAX)}.` };
  }
  if (ask.permFiled !== undefined && !realDay(ask.permFiled)) return { ok: false, error: badDay("The PERM filing date") };
  const r = calculateH1bMaxOut({ h1bStart: ask.start, daysOutside, ...(ask.permFiled ? { permFiled: ask.permFiled } : {}) }, today);
  const warnings: string[] = [];
  if (ask.start > today) warnings.push("The H-1B start date is in the future. The dates below assume status begins then.");
  if (ask.permFiled && ask.permFiled < ask.start) warnings.push("The PERM filing date is before H-1B status began. Check both dates.");
  if (r.daysOfMargin !== null && r.daysOfMargin < 0) {
    warnings.push(
      `The last day to file a PERM under the 365-day rule was ${long(r.permFileBy)}. A one-year extension under section 106(a) now depends on a filing already made, while a three-year extension under 104(c) needs an approved I-140 with no visa number available.`,
    );
  }
  return { ok: true, r, daysOutside, warnings };
}

const days = (n: number) => `${formatInt(n)} ${n === 1 ? "day" : "days"}`;

/** The verdict on a PERM's filing day: "Meets the 365-day rule", or how many days short it is. */
export const permVerdict = (perm: NonNullable<H1bMaxOutResult["perm"]>): string =>
  perm.qualifies ? "Meets the 365-day rule" : `Short by ${days(PERM_ADVANCE_DAYS - perm.daysBeforeMaxOut)}`;

/** A date as people type one in a chat: 2021-02-01, 2/1/2021, "Feb 1, 2021" or "1 February 2021". */
const DATE_WORDS = /\d{4}-\d{1,2}-\d{1,2}|\d{1,2}\/\d{1,2}\/\d{4}|[A-Za-z]{3,9}\.? \d{1,2}(?:st|nd|rd|th)?,? \d{4}|\d{1,2}(?:st|nd|rd|th)? [A-Za-z]{3,9}\.?,? \d{4}/g;

/**
 * The words after /h1b: the first day in H-1B status, then the days abroad and the PERM's filing day if there are any.
 * Null when anything in them can't be read, since a day guessed wrong would be a wrong deadline.
 */
export function h1bAsked(words: string): H1bSixYearAsk | null {
  const dates: (string | null)[] = [];
  const rest = words.replace(DATE_WORDS, (d) => {
    dates.push(parsePastedDate(d));
    return " ";
  });
  const [start, permFiled] = dates;
  const left = rest.replace(/[\s,]+/g, " ").trim();
  const days = /^(\d{1,4}) ?(?:days|day)?$/i.exec(left)?.[1];
  if (!start || dates.length > 2 || dates.includes(null) || (left && !days)) return null;
  return { start, ...(days ? { daysOutside: Number(days) } : {}), ...(permFiled ? { permFiled } : {}) };
}

const note = (line: string): LookupFound => ({ found: true, title: H1B_LIMIT_LINK.label, lines: [line], link: H1B_LIMIT_LINK });

/** The Telegram bot's answer to /h1b. */
export function h1bAnswer(words: string, today: string): LookupFound {
  const ask = h1bAsked(words);
  if (!ask) {
    return note("Send your first day in H-1B status, then your days outside the U.S. and the day the PERM was filed if you have them, such as /h1b 2021-02-01 45 2026-01-10.");
  }
  const a = h1bSixYear(ask, today);
  if (!a.ok) return note(a.error);
  const { r } = a;
  const left = r.daysOfMargin !== null && r.daysOfMargin >= 0 ? `, ${r.daysOfMargin === 0 ? "which is today" : `${days(r.daysOfMargin)} from today`}` : null;
  return {
    found: true,
    title: H1B_LIMIT_LINK.label,
    lines: [
      `Status that began ${long(ask.start)} reaches six years on ${long(r.maxOutDate)}${a.daysOutside > 0 ? `, with ${days(a.daysOutside)} abroad added back` : ""}.`,
      ...(left === null ? [] : [`File the PERM by ${long(r.permFileBy)}${left}, to keep one-year extensions open past that.`]),
      ...(r.perm ? [`A PERM filed ${long(r.perm.filed)}: ${permVerdict(r.perm).toLowerCase()}.`] : []),
      ...a.warnings,
      "Time in L-1 status counts toward the six years too, so start from whichever came first.",
    ],
    link: H1B_LIMIT_LINK,
  };
}
