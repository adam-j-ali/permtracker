/**
 * The 3 and 10-year bars for unlawful presence, counted for the plain case only: one stay that ran past the day on an
 * I-94, or began without being inspected, with nothing that stops, moves or excuses the count. Anything else ends in
 * "ask an attorney" with no date. Pure, so the calculator and its test share it.
 *
 * Read on Dec 26 2026, each from its own page:
 * - INA 212(a)(9)(B) and (C) (8 U.S.C. 1182): "more than 180 days but less than 1 year", left before removal
 *   proceedings, "again seeks admission within 3 years"; "one year or more", "within 10 years"; and (C), "an aggregate
 *   period of more than 1 year" followed by entering or trying to enter "without being admitted".
 * - USCIS Policy Manual, volume 8, part O, chapters 5 and 6: one stay at a time, on or after April 1, 1997; the 3 or 10
 *   years start the day the person leaves, run wherever they are, and end when more than 3 or 10 years have passed;
 *   leaving on advance parole or TPS travel papers counts from August 14, 2026 (Matter of Delcarmen-Lara).
 * - Adjudicator's Field Manual 40.9.2 (May 6 2009), which the manual still points to: the count starts the day after the
 *   I-94's end date, or a parole's; an application, a protection or a finding can stop or move it.
 * - D/S: that chapter starts the count the day after a USCIS denial or a judge's order that finds the violation, while
 *   USCIS's page on unlawful presence says "generally ... the day after their status ends". The two differ, so there's
 *   no date. DHS's rule to end D/S (91 FR 44976) was vacated on Nov 16 2026 (D. Mass.), subject to appeal.
 *
 * No source says whether the last day counts or how long "1 year" is in days, and the agency's own examples differ by a
 * day or two (399 days for March 2, 2025 to April 6, 2026). So a count within CLOSE_DAYS of a line gets no answer.
 */
import { longDate, weekdayName } from "@convex/lib/months";
import { dayFromNumber, dayNumber, daysBetween, sameDayYearsOn } from "@convex/lib/time";

import { countWords } from "@convex/lib/format";

export const PRESENCE_READ = "2026-12-26";
/** Unlawful presence before this day doesn't count. */
export const PRESENCE_FROM = "1997-04-01";
export const CLOSE_DAYS = 2;
const SHORT_BAR_DAYS = 180;

/** What takes a case out of the plain count: what the reader ticks, and why there's no date. */
export const PRESENCE_STOPS = [
  {
    key: "pending",
    label: "I had an application pending: a green card, an extension or change of status, asylum or TPS",
    why: "Time with some applications pending doesn't count, and it depends on when you filed, whether you worked and how it ended.",
  },
  {
    key: "protected",
    label: "I had TPS, DACA, a later parole, withholding of removal or voluntary departure for part of it",
    why: "Time under a protection like these usually doesn't count, and the days before and after it do.",
  },
  {
    key: "minor",
    label: "I was under 18 for part of it",
    why: "Days before you turned 18 don't count toward the 3 and 10-year bars. They can count toward the permanent bar.",
  },
  {
    key: "harm",
    label: "Abuse by a spouse or parent, or human trafficking, was part of why I stayed",
    why: "The law has exceptions for this, and they rest on your evidence.",
  },
  {
    key: "finding",
    label: "USCIS or a judge found that I broke my status before my I-94 ended",
    why: "A finding like that can start the count earlier than your I-94's end date.",
  },
  {
    key: "court",
    label: "I was in removal proceedings, or was ordered removed",
    why: "Court changes which bar applies, and a removal order can bar you on its own.",
  },
  {
    key: "earlier",
    label: "I was in the US unlawfully on an earlier stay too",
    why: "Each stay can carry its own bar, and all of them together can count toward the permanent bar.",
  },
  {
    key: "returned",
    label: "After leaving, I came back or tried to without being inspected",
    why: "With more than a year of unlawful presence in all, this can bar you permanently.",
  },
  {
    key: "parole",
    label: "I left on advance parole or TPS travel papers before August 14, 2026",
    why: "USCIS doesn't count a trip like that before August 14, 2026 as leaving. One since then counts.",
  },
  { key: "unsure", label: "I'm not sure about one of these", why: "One of them could change the count or end it." },
] as const;

export type PresenceStop = (typeof PRESENCE_STOPS)[number]["key"];

const DS_WHY =
  "An I-94 marked D/S has no end date to count from. USCIS's own pages give two different days for when the count starts, so it takes an attorney to say.";

export interface PresenceInput {
  /** An I-94 (or a parole) with an end date; one marked D/S, or none given; or in without being inspected. */
  cameIn: "dated" | "ds" | "uninspected";
  /** The I-94's end date, or the day of coming in without being inspected. */
  from: string;
  /** The day they left, or null while still in the US. */
  left: string | null;
  stops: readonly PresenceStop[];
  today: string;
}

export type PresenceResult =
  | { kind: "attorney"; why: string[] }
  | { kind: "error"; message: string }
  /** Too near a line to call. */
  | { kind: "close"; days: number; line: "180 days" | "one year" }
  /** No more than 180 days. `passes180` is the day the count goes past them. */
  | { kind: "none"; days: number; passes180: string }
  /** A bar of `years`, through `through` once they've left. `oneYear` is the day a 3-year count becomes 10. */
  | { kind: "bar"; days: number; years: 3 | 10; through: string | null; over: boolean; oneYear: string };

/** The last day of the 3 or 10 years: someone who left on a February 29 gets the later reading, March 1. */
function barThrough(left: string, years: number): string {
  const day = sameDayYearsOn(left, years);
  return left.endsWith("-02-29") ? dayFromNumber(dayNumber(day) + 1) : day;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** The answer from the reader's own dates, or null until they're all in. */
export function unlawfulPresence({ cameIn, from, left, stops, today }: PresenceInput): PresenceResult | null {
  const why = PRESENCE_STOPS.filter((s) => stops.includes(s.key)).map((s) => s.why as string);
  if (cameIn === "ds") why.unshift(DS_WHY);
  if (why.length > 0) return { kind: "attorney", why };
  if (!DAY.test(from) || (left !== null && !DAY.test(left))) return null;
  if (cameIn === "uninspected" && from > today) return { kind: "error", message: "The day you came in is in the future." };
  if (left !== null && left > today) return { kind: "error", message: "The day you left is in the future. Pick \"No\" to see the days ahead." };
  if (cameIn === "uninspected" && left !== null && left < from) return { kind: "error", message: "The day you left is before the day you came in." };

  const began = cameIn === "dated" ? dayFromNumber(dayNumber(from) + 1) : from;
  const first = began < PRESENCE_FROM ? PRESENCE_FROM : began;
  const last = left ?? today;
  // Both ends counted, as in the Field Manual's April 2 to May 1 example of 30 days.
  const days = Math.max(0, daysBetween(first, last) + 1);
  const passes180 = dayFromNumber(dayNumber(first) + SHORT_BAR_DAYS);
  const oneYear = sameDayYearsOn(first, 1);
  if (Math.abs(daysBetween(passes180, last)) <= CLOSE_DAYS) return { kind: "close", days, line: "180 days" };
  if (Math.abs(daysBetween(oneYear, last)) <= CLOSE_DAYS) return { kind: "close", days, line: "one year" };
  if (last < passes180) return { kind: "none", days, passes180 };
  const years = last < oneYear ? 3 : 10;
  const through = left === null ? null : barThrough(left, years);
  return { kind: "bar", days, years, through, over: through !== null && through < today, oneYear };
}

/** The verdict in one line, then what it means: what the calculator and the API both say. */
export function presenceAnswer(r: PresenceResult, left: string | null): { verdict: string; more: string[] } | null {
  if (r.kind === "error") return null;
  if (r.kind === "attorney") return { verdict: "Ask an immigration attorney. We can't give you a date.", more: r.why };
  if (r.kind === "close")
    return {
      verdict: `Too close to ${r.line} to call. Ask an immigration attorney.`,
      more: [`We count ${countWords(r.days, "day")}. The rules don't say whether your last day counts, and USCIS's own examples differ by a day or two.`],
    };
  if (r.kind === "none")
    return left
      ? { verdict: "From these dates, neither bar applies.", more: [`We count ${countWords(r.days, "day")} of unlawful presence. The 3-year bar takes more than 180.`] }
      : {
          verdict: r.days === 0 ? "You have no unlawful presence yet, from these dates." : `You have ${countWords(r.days, "day")} of unlawful presence so far.`,
          more: [
            `It passes 180 days on ${`${weekdayName(r.passes180)}, ${longDate(r.passes180)}`}. Leaving after that brings the 3-year bar.`,
            "Don't plan to the last day: USCIS's own examples count a day or two differently.",
          ],
        };
  if (r.through === null)
    return {
      verdict: `Leaving the US now would bring the ${r.years}-year bar.`,
      more: [
        `We count ${countWords(r.days, "day")} of unlawful presence so far. The ${r.years} years start the day you leave, even on advance parole.`,
        ...(r.years === 3 ? [`From about ${longDate(r.oneYear)}, it would be 10 years.`] : []),
        "Talk to an immigration attorney before you leave. Some people can ask for a waiver first, on Form I-601A.",
      ],
    };
  return r.over
    ? {
        verdict: `The ${r.years}-year bar ended on ${longDate(r.through)}.`,
        more: [`We count ${countWords(r.days, "day")} of unlawful presence. This stay no longer bars you, unless you applied before that day.`],
      }
    : {
        verdict: `The ${r.years}-year bar applies through ${longDate(r.through)}.`,
        more: [
          `We count ${countWords(r.days, "day")} of unlawful presence. Until then, you'd need a waiver for a visa, for entry or for a green card.`,
          "The years keep running wherever you are. An application you file before they end stays barred, even if it's decided later.",
        ],
      };
}

export const PRESENCE_NOTES = [
  "INA 212(a)(9)(B)(i)(I): more than 180 days but less than 1 year of unlawful presence, then leaving, bars a person for 3 years from the day they left.",
  "INA 212(a)(9)(B)(i)(II): one year or more bars a person for 10 years from the day they left.",
  "INA 212(a)(9)(C): more than 1 year in all, over any number of stays, then coming back or trying to without being admitted, is a permanent bar. After 10 years outside the US, a person can ask permission to apply again.",
  "USCIS Policy Manual, volume 8, part O, chapter 5: the 3 and 10-year bars count one stay at a time, from April 1, 1997 on.",
  "USCIS Policy Manual, volume 8, part O, chapter 6: the 3 or 10 years start the day a person leaves and run without a break, in or out of the US.",
  "Adjudicator's Field Manual, chapter 40.9.2(b)(1)(E): after an I-94 with an end date, the count starts the next day.",
] as const;
